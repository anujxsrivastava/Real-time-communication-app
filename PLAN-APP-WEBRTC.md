# Plan: migrate `client/src/App.jsx` to `client/src/webrtc/index.js`

## Information gathered
- `client/src/webrtc/index.js` exports `createWebRTCManager({socket, roomId, localUserId, refs, setPeerStreams,...})` which internally wires:
  - PeerManager (Perfect Negotiation, ICE queue, signal handling)
  - Screen share via `screenShare.js` (`startScreenShare/stopScreenShare`)
  - Central `cleanup()` that closes peers and calls `mediaManager.cleanup()`
- Current `client/src/App.jsx` still contains:
  - `createPeer()` with `new RTCPeerConnection(...)`
  - direct `socket.on('signal', ...)` SDP/ICE logic
  - direct negotiationneeded/onicecandidate logic
  - screen share implementation using `getDisplayMedia`, `replaceVideoTrack`, and stop/restore logic
  - manual cleanup logic in `endMeeting()`

## Plan
1. Replace imports in `App.jsx`:
   - Remove `createPeerManager` and `screenShare` imports.
   - Add `createWebRTCManager` from `client/src/webrtc/index.js`.
2. Replace WebRTC peer initialization in the main socket effect:
   - Create `webrtcRef.current = createWebRTCManager({ socket, roomId, localUserId: socket.id, refs: {peersRef, localStreamRef, cameraStreamRef}, setPeerStreams })`.
   - Update use of `peerManagerRef.current` to use `webrtcRef.current` (ensurePeer/closePeer/handleSignal/startScreenShare/stopScreenShare/cleanup).
3. Remove all direct socket signal processing:
   - Delete the entire `socket.on('signal', ...)` handler from `App.jsx`.
   - Instead, wire `webrtcRef.current.handleSignal(userId, signal)` via `socket.on('signal', ...)`? Requirement says remove direct processing, so we’ll attach handler that forwards to webrtc API (no SDP/ICE/negotiation logic in App).
4. Remove `createPeer()` entirely from `App.jsx`.
   - Update `socket.on('user-joined')` to call `webrtc.ensurePeer(userId)`.
5. Replace screen sharing toggle/stop/replaceTrack:
   - In `toggleScreenShare()`, call `webrtc.startScreenShare({ setSharingScreen, setScreenSharing })` and rely on webrtc internals for track replacement.
   - Ensure local video element (`meetingVideoRef`) points to `localStreamRef.current` remains correct.
   - In stop, call `webrtc.stopScreenShare({ setSharingScreen, setScreenSharing })`.
6. Implement single webrtc.cleanup() entry point:
   - Create function `cleanupWebRTC()` that calls `webrtcRef.current?.cleanup()`.
   - Call it from:
     - `endMeeting()`
     - socket disconnect cleanup in the main effect return
     - component unmount effect
7. Keep media preview/device switching UI logic in `App.jsx` but remove any calls that directly replace peer tracks; instead, when localStreamRef changes due to mic/camera toggles, webrtc’s peer replacement happens via `webrtc.setLocalStreamToPeers` or `webrtc.setLocalStream`.
   - Add calls to `webrtcRef.current.setLocalStreamToPeers(localStreamRef.current)` after track enable/disable? (track enable doesn't require replacement; only screen share and device switching do.)
   - After `startLocalPreview()` acquires a new stream, call `webrtcRef.current.setLocalStream(stream)` or `setLocalStreamToPeers` to propagate.
8. Run `npm run build` and fix compilation/lint errors.
9. Runtime testing checklist.

## Dependent files to edit
- `client/src/App.jsx`

## Followup steps
- Build: `cd client && npm run build`
- Runtime: join rooms with multiple clients, verify video, chat, whiteboard, file share, screen share, mic/camera toggles, leaving and reconnect.

<ask_followup_question>
Confirm I can proceed with the migration plan above (replace `createPeer`/socket `signal`/screen share logic in App.jsx with `client/src/webrtc/index.js` calls, and centralize cleanup via `webrtc.cleanup()`).
</ask_followup_question>

