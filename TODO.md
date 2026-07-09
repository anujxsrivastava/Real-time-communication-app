# TODO - Final WebRTC fixes

- [ ] Move `createWebRTCManager()` creation into `joinRoom()` immediately before `socket.emit('join-room')`.
- [ ] Ensure we do not create the manager inside `existing-peers` handler.
- [ ] Replace `socket.on('user-left')` logic with `webrtcRef.current?.closePeer(userId)` (and keep any non-peer state cleanup).
- [ ] Replace all peer/track cleanup inside `endMeeting()` with `webrtcRef.current?.cleanup()`.
- [ ] Ensure `App.jsx` does not directly call `peer.close()`, `track.stop()`, or manipulate `peersRef` (those should be in WebRTC layer).

