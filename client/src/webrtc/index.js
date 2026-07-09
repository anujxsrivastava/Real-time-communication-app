import { createPeerManager } from './peerManager.js';
import * as screenShare from './screenShare.js';
import { createMediaManager } from './MediaManager.js';


/**
 * Central WebRTC API (single source of truth).
 *
 * App.jsx should only call methods from this module.
 */
export function createWebRTCManager({
  socket,
  roomId,
  localUserId,
  refs,
  setPeerStreams,
  logger = console,
  iceServers,
} = {}) {
  if (!socket) throw new Error('webrtc/index.js: socket is required');
  if (!roomId) throw new Error('webrtc/index.js: roomId is required');
  if (!localUserId) throw new Error('webrtc/index.js: localUserId is required');

  const peersRef = refs?.peersRef;
  const localStreamRef = refs?.localStreamRef;
  const cameraStreamRef = refs?.cameraStreamRef;

  if (!peersRef || !localStreamRef || !cameraStreamRef) {
    throw new Error('webrtc/index.js: refs must include peersRef/localStreamRef/cameraStreamRef');
  }

  let peerManager = null;

  // MediaManager handles getUserMedia/getDisplayMedia + device constraints.
  const mediaManager = createMediaManager({
    socket,
    roomId,
    refs: { localStreamRef, cameraStreamRef },
    logger,
  });

  function init() {
    if (!peerManager) {
      peerManager = createPeerManager({
        socket,
        roomId,
        localUserId,
        localStreamRef,
        peersRef,
        setPeerStreams,
        iceServers,
        logger,
      });
    }

    return api;
  }

  function ensurePeer(userId) {
    if (!peerManager) init();
    return peerManager.ensurePeer(userId);
  }

  function handleSignal(userId, signal) {
    if (!peerManager) init();
    return peerManager.handleSignal(userId, signal);
  }

  function closePeer(userId) {
    if (!peerManager) return;
    return peerManager.closePeer(userId);
  }

  function setLocalStream(stream) {
    localStreamRef.current = stream;
    mediaManager.setCameraStreamIfNeeded?.(stream);
    if (!peerManager) return;
    peerManager.setLocalStreamToPeers(stream);
  }

  function setLocalStreamToPeers(stream) {
    if (!peerManager) return;
    peerManager.setLocalStreamToPeers(stream);
  }

  async function startScreenShare({

    setSharingScreen,
    setScreenSharing,
    setSharingState,
  } = {}) {
    if (!peerManager) init();

    // screenShare.js currently expects these callbacks/state objects.
    const screenSharingState = { value: Boolean(setSharingState?.current) };


    return screenShare.startScreenShare({
      localStreamRef,
      cameraStreamRef,
      replaceVideoTrack: async (screenTrack) => {
        // Replace with a real stream containing the track.
        // Use the screen stream stored in localStreamRef by screenShare.js itself.
        // peerManager.setLocalStreamToPeers will find the video track.
        // Here we rely on screenShare.js to swap localStreamRef.current first.
        peerManager.setLocalStreamToPeers(localStreamRef.current);
        return Promise.resolve();
      },
      socket,
      roomId,
      screenSharingState,
      onLocalVideoStreamChange: mediaManager.onLocalVideoStreamChange,
      setSharingScreen: typeof setSharingScreen === 'function' ? setSharingScreen : () => {},
      setScreenSharing: typeof setScreenSharing === 'function' ? setScreenSharing : () => {},
    });
  }

  async function stopScreenShare({
    setSharingScreen,
    setScreenSharing,
  } = {}) {
    if (!peerManager) init();

    return screenShare.stopScreenShare({
      localStreamRef,
      cameraStreamRef,
      replaceVideoTrack: async () => {
        peerManager.setLocalStreamToPeers(localStreamRef.current);
      },
      socket,
      roomId,
      onLocalVideoStreamChange: mediaManager.onLocalVideoStreamChange,
      setSharingScreen: typeof setSharingScreen === 'function' ? setSharingScreen : () => {},
      setScreenSharing: typeof setScreenSharing === 'function' ? setScreenSharing : () => {},
    });
  }

  function cleanup() {
    try {
      if (peerManager) {
        // Close all peers and remove streams
        Object.keys(peersRef.current).forEach((userId) => {
          peerManager.closePeer(userId);
        });
      }
    } catch {
      // ignore
    }

    // Stop media tracks
    try {
      mediaManager.cleanup();
    } catch {
      // ignore
    }
  }

  const api = {
    init,
    ensurePeer,
    handleSignal,
    closePeer,
    setLocalStream,
    setLocalStreamToPeers,
    startScreenShare,
    stopScreenShare,
    cleanup,
    media: mediaManager,
  };

  return api;
}

