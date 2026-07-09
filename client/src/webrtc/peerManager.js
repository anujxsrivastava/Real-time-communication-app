import { emitSignal } from './signaling.js';
import { createICEQueue } from './ICEQueue.js';
import { createPerfectNegotiation } from './PerfectNegotiation.js';

function defaultIceServers() {
  return [{ urls: 'stun:stun.l.google.com:19302' }];
}

function makePoliteness(localUserId, remoteUserId) {
  // Deterministic: compare user ids so each side agrees on who is polite.
  return String(localUserId) > String(remoteUserId);
}

function addTracksToPeer(peer, stream) {
  if (!stream) return;
  stream.getTracks().forEach((track) => {
    peer.addTrack(track, stream);
  });
}

function updatePeerStreamOnTrack({ setPeerStreams, userId, event }) {
  const stream = event.streams?.[0];
  if (!stream) return;

  const streamKey = `${userId}-${stream.id}`;
  setPeerStreams((prev) => [
    ...prev.filter((p) => p.id !== streamKey),
    { id: streamKey, userId, stream },
  ]);
}

function removePeerStream({ setPeerStreams, userId }) {
  setPeerStreams((prev) => prev.filter((p) => !p.id.startsWith(`${userId}-`)));
}

export function createPeerManager({
  socket,
  roomId,
  localUserId,
  localStreamRef,
  peersRef,
  setPeerStreams,
  iceServers = defaultIceServers(),
  logger = console,
} = {}) {
  if (!socket) throw new Error('createPeerManager: socket required');
  if (!roomId) throw new Error('createPeerManager: roomId required');
  if (!localUserId) throw new Error('createPeerManager: localUserId required');

  const iceQueue = createICEQueue();

  function createPeerConnection(userId) {
    const pc = new RTCPeerConnection({ iceServers });

    // Perfect negotiation state / behavior
    const polite = makePoliteness(localUserId, userId);

    const negotiation = createPerfectNegotiation({
      peer: pc,
      polite,
      socket,
      roomId,
      targetUserId: userId,
      emitSignal,
      logger,
    });

    pc.onicecandidate = (event) => {
      if (!event.candidate) return;
      emitSignal({ socket, roomId, target: userId, signal: { candidate: event.candidate } });
    };

    pc.ontrack = (event) => {
      updatePeerStreamOnTrack({ setPeerStreams, userId, event });
    };

    // onnegotiationneeded: delegated to PerfectNegotiation helper
    pc.onnegotiationneeded = () => {
      negotiation.maybeMakeOffer();
    };

    return { pc, polite, negotiation };
  }

  async function ensurePeer(userId) {
    if (peersRef.current[userId]) return peersRef.current[userId];

    const { pc, polite, negotiation } = createPeerConnection(userId);

    peersRef.current[userId] = pc;
    peersRef.current[userId]._pn = { polite, negotiation };

    // Add existing local tracks (if any)
    if (localStreamRef.current) {
      addTracksToPeer(pc, localStreamRef.current);
    }

    return pc;
  }

  function closePeer(userId) {
    const pc = peersRef.current[userId];
    if (!pc) return;

    try {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onnegotiationneeded = null;
      pc.close();
    } catch {
      // ignore
    }

    delete peersRef.current[userId];
    iceQueue.clear(userId);
    removePeerStream({ setPeerStreams, userId });
  }

  async function handleSignal(userId, signal) {
    if (!signal) return;

    const pc = await ensurePeer(userId);
    const meta = pc._pn;
    if (!meta) {
      throw new Error('peerManager.handleSignal: peer is missing negotiation metadata');
    }

    const { negotiation, polite } = meta;

    // Prevent duplicate/late answers from breaking perfect negotiation.
    if (signal.type === 'answer' && pc.signalingState !== 'have-local-offer') {
      logger.warn?.('[webrtc] ignoring answer due to signalingState', {
        userId,
        pcSignalingState: pc.signalingState,
      });
      return;
    }

    if (signal.type === 'offer') {

      // Perfect negotiation decides whether to ignore the incoming offer.
      const ignoreResult = await negotiation.handleOffer({ signal });
      if (ignoreResult && ignoreResult.ignored) return;

      await iceQueue.flush({ userId, peer: pc, logger });

      const answer = await pc.createAnswer();

      await pc.setLocalDescription(answer);
      emitSignal({ socket, roomId, target: userId, signal: pc.localDescription });
      return;
    }


    if (signal.type === 'answer') {
      await pc.setRemoteDescription(new RTCSessionDescription(signal));
      await iceQueue.flush({ userId, peer: pc, logger });
      return;
    }



    if (signal.candidate) {
      const candidate = new RTCIceCandidate(signal.candidate);

      if (!pc.remoteDescription) {
        iceQueue.queue(userId, candidate);
        return;
      }

      try {
        await pc.addIceCandidate(candidate);
      } catch (e) {
        logger.error('peerManager.handleSignal addIceCandidate failed', e);
      }
    }
  }

  function setLocalStreamToPeers(newStream) {
    // Replace logic: if sender exists, replace; else add.
    const peers = peersRef.current;
    Object.values(peers).forEach((pc) => {
      if (!newStream) return;

      const senders = pc.getSenders();
      ['video', 'audio'].forEach((kind) => {
        const track = newStream.getTracks().find((t) => t.kind === kind);
        if (!track) return;

        const sender = senders.find((s) => s.track && s.track.kind === kind);
        if (sender) {
          sender.replaceTrack(track).catch((err) => logger.error('replaceTrack failed', err));
        } else {
          pc.addTrack(track, newStream);
        }
      });
    });
  }

  function cleanup() {
    Object.keys(peersRef.current).forEach((userId) => closePeer(userId));
  }

  return {
    ensurePeer,
    handleSignal,
    closePeer,
    setLocalStreamToPeers,
    cleanup,
  };
}

