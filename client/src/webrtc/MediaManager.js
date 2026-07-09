/**
 * MediaManager
 *
 * All local media responsibilities live here.
 * App.jsx should not call getUserMedia/getDisplayMedia directly.
 */

export function createMediaManager({
  socket,
  roomId,
  refs,
  logger = console,
} = {}) {
  const { localStreamRef, cameraStreamRef } = refs || {};

  if (!localStreamRef || !cameraStreamRef) {
    throw new Error('MediaManager: refs must include localStreamRef and cameraStreamRef');
  }

  let currentConstraints = null;

  async function enumerateMediaDevices() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cameras = devices.filter((d) => d.kind === 'videoinput');
    const mics = devices.filter((d) => d.kind === 'audioinput');
    const speakers = devices.filter((d) => d.kind === 'audiooutput');
    return { cameras, mics, speakers };
  }

  async function startUserMedia({ cameraDeviceId, micDeviceId } = {}) {
    const constraints = {
      video: cameraDeviceId ? { deviceId: { exact: cameraDeviceId } } : true,
      audio: micDeviceId ? { deviceId: { exact: micDeviceId } } : true,
    };

    currentConstraints = constraints;
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    localStreamRef.current = stream;

    // Keep a reference to the camera-only stream so screen-share can restore it.
    if (!cameraStreamRef.current) {
      cameraStreamRef.current = stream;
    }

    return stream;
  }

  async function startPreview({
    // mirrors existing App.jsx behavior; device switching is kept in App for now (future-ready).
    cameraDeviceId,
    micDeviceId,
    onLocalStream,
    joined,
    meetingVideoRef,
    previewVideoRef,
  } = {}) {
    const stream = await startUserMedia({
      cameraDeviceId,
      micDeviceId,
    });

    const activeVideo = joined ? meetingVideoRef?.current : previewVideoRef?.current;
    if (activeVideo) {
      activeVideo.srcObject = stream;
      activeVideo.play().catch(() => {});
    }

    onLocalStream?.(stream);
    return stream;
  }

  function toggleTrackEnabled(kind, enabled) {
    const stream = localStreamRef.current;
    if (!stream) return;
    stream.getTracks().forEach((track) => {
      if (track.kind === kind) track.enabled = enabled;
    });
  }

  function cleanup() {
    const stream = localStreamRef.current;
    if (stream) {
      try {
        stream.getTracks().forEach((t) => t.stop());
      } catch {
        // ignore
      }
    }
    localStreamRef.current = null;
    cameraStreamRef.current = null;
  }

  // Hook called by screenShare.js when local video stream changes.
  function onLocalVideoStreamChange() {
    // Intentionally empty for now; peerManager tracks replacement is handled via setLocalStreamToPeers
    // when localStreamRef.current is updated by screenShare.js.
  }


  return {
    enumerateMediaDevices,
    startUserMedia,
    startPreview,
    toggleTrackEnabled,
    cleanup,
    onLocalVideoStreamChange,

    // Used by index.js when localStream is swapped.
    setCameraStreamIfNeeded: (stream) => {
      // If current local stream is a screen stream, cameraStreamRef should already be preserved.
      // For now, only ensure cameraStreamRef exists.
      if (!cameraStreamRef.current && stream) cameraStreamRef.current = stream;
    },
  };
}

