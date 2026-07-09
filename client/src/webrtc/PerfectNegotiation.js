import { createNegotiationState, needsToIgnoreOffer, offerCollision } from './rtcUtils.js';

/**
 * Encapsulates Perfect Negotiation (glare handling) behavior.
 */
export function createPerfectNegotiation({
  peer,
  polite,
  socket,
  roomId,
  targetUserId,
  emitSignal,
  logger = console,
} = {}) {
  if (!peer) throw new Error('PerfectNegotiation: peer required');
  if (typeof polite !== 'boolean') throw new Error('PerfectNegotiation: polite required');

  const negotiation = createNegotiationState();

  async function maybeMakeOffer() {
    if (peer.signalingState !== 'stable') return;
    try {
      negotiation.makingOffer = true;
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      emitSignal({ socket, roomId, target: targetUserId, signal: peer.localDescription });
    } catch (e) {
      logger.error('PerfectNegotiation.maybeMakeOffer failed', e);
    } finally {
      negotiation.makingOffer = false;
    }
  }

  async function handleOffer({ signal }) {
    const collision = offerCollision({ peer, makingOffer: negotiation.makingOffer });
    const ignore = needsToIgnoreOffer({
      peer,
      polite,
      makingOffer: negotiation.makingOffer,
      offerCollision: collision,
      signalType: 'offer',
    });

    if (ignore) return { ignored: true };

    await peer.setRemoteDescription(new RTCSessionDescription(signal));
    return { ignored: false };
  }

  async function handleAnswer({ signal }) {
    await peer.setRemoteDescription(new RTCSessionDescription(signal));
  }

  return {
    negotiation,
    maybeMakeOffer,
    handleOffer,
    handleAnswer,
    polite,
  };
}

