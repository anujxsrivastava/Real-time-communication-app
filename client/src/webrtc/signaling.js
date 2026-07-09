/**
 * Socket.IO signaling helper.
 *
 * Responsibilities:
 * - Wire up socket.on('signal')
 * - Forward incoming payloads to PeerManager
 * - Provide a helper to emit local descriptions/candidates
 */

export function attachSignalHandler({ socket, roomId, onSignal }) {
  if (!socket) throw new Error('attachSignalHandler: socket is required');
  if (!roomId) throw new Error('attachSignalHandler: roomId is required');
  if (!onSignal) throw new Error('attachSignalHandler: onSignal callback is required');

  const handler = ({ userId, signal }) => {
    onSignal(userId, signal);
  };

  socket.on('signal', handler);
  return () => socket.off('signal', handler);
}

export function emitSignal({ socket, roomId, target, signal }) {
  if (!socket) return;
  socket.emit('signal', { roomId, target, signal });
}

