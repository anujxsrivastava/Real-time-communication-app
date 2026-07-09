/**
 * Screen share utilities for replaceTrack + restoration.
 */

export async function startScreenShare({
  localStreamRef,
  cameraStreamRef,
  replaceVideoTrack,
  socket,
  roomId,
  onLocalVideoStreamChange,
  screenSharingState,
  setScreenSharing,
  setSharingScreen,
}) {
  if (screenSharingState.value) {
    return;
  }

  // Create screen stream (no audio in your existing implementation)
  const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });

  // Swap local stream reference to screen stream
  localStreamRef.current = screenStream;
  onLocalVideoStreamChange?.(screenStream);

  // Replace outgoing video track for all peers
  const screenTrack = screenStream.getVideoTracks()[0];
  if (screenTrack) {
    await replaceVideoTrack(screenTrack);
  }

  // Mark states + notify others
  setSharingScreen(true);
  setScreenSharing(true);
  socket?.emit?.('screen-share', { roomId, sharing: true });

  // Stop hook
  screenTrack.onended = () => {
    // Best-effort restoration
    try {
      stopScreenShare({
        localStreamRef,
        cameraStreamRef,
        replaceVideoTrack,
        socket,
        roomId,
        onLocalVideoStreamChange,
        setScreenSharing,
        setSharingScreen,
      });
    } catch {
      // ignore
    }
  };
}

export async function stopScreenShare({
  localStreamRef,
  cameraStreamRef,
  replaceVideoTrack,
  socket,
  roomId,
  onLocalVideoStreamChange,
  setScreenSharing,
  setSharingScreen,
}) {
  // Stop current screen tracks
  const current = localStreamRef.current;
  if (current) {
    current.getTracks().forEach(t => {
      if (t.kind === 'video') t.stop();
    });
  }

  // Restore camera stream if we have it
  if (cameraStreamRef.current) {
    const cameraTrack = cameraStreamRef.current.getVideoTracks()[0];
    if (cameraTrack) {
      await replaceVideoTrack(cameraTrack);
    }

    localStreamRef.current = cameraStreamRef.current;
    onLocalVideoStreamChange?.(cameraStreamRef.current);
  }

  setScreenSharing(false);
  setSharingScreen(false);
  socket?.emit?.('screen-share', { roomId, sharing: false });
}

