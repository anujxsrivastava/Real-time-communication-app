# Edit Plan - WebRTC Refactor (Production-Ready Architecture)

## Information Gathered
- `client/src/App.jsx` currently contains full WebRTC implementation details:
  - `createPeer()` (RTCPeerConnection creation, onicecandidate, ontrack, onnegotiationneeded)
  - Direct socket `on('signal')` offer/answer/ICE handling
  - Screen sharing + track replacement + restoration logic
  - Mic/cam toggles and (conditionally joined) track replacement
  - Peer lifecycle cleanup on leave/end meeting
- Existing WebRTC modules are partially implemented:
  - `client/src/webrtc/peerManager.js`: owns RTCPeerConnection + signaling offer/answer/candidate + a basic candidate queue + perfect negotiation helpers via `rtcUtils.js`, plus `setLocalStreamToPeers` for track replacement.
  - `client/src/webrtc/signaling.js`: `emitSignal` + `attachSignalHandler` helper exist, but App.jsx still does direct `socket.on('signal')` handling.
  - `client/src/webrtc/screenShare.js`: has `startScreenShare`/`stopScreenShare` based on `replaceVideoTrack` and restoration from `cameraStreamRef`.
  - `client/src/webrtc/rtcUtils.js`: Perfect negotiation helper functions exist, but negotiation is currently implemented inside `peerManager.js`.
- A runtime bug exists in `App.jsx`: `ontrack = ({ streams: [stream] }) => { const stream = event.streams[0]; }` uses undefined `event`.
- `client/src/webrtc/index.js`, `MediaManager.js`, `ICEQueue.js`, `PerfectNegotiation.js` do not exist yet.

## Plan
### File: `client/src/webrtc/index.js`
- Create a single central API that App.jsx uses.
- Expose:
  - `init({ socket, roomId, localUserId, refs/state callbacks })`
  - `ensurePeer(userId)`
  - `handleSignal({ userId, signal })`
  - `closePeer(userId)`
  - `setLocalStream(stream)` / `setLocalStreamToPeers(stream)`
  - `startScreenShare()` / `stopScreenShare()`
  - `toggleMic()` / `toggleCamera()` OR allow MediaManager to manage and return state updates.
  - `cleanup()`

### File: `client/src/webrtc/MediaManager.js`
- Move all media responsibilities out of App.jsx:
  - `getUserMedia` (with deviceId constraints)
  - `getDisplayMedia`
  - mic toggle: set `track.enabled`
  - camera toggle: set `track.enabled`
  - replace outgoing tracks when local stream changes (delegate to peerManager via index.js)
  - maintain refs: `localStreamRef`, `cameraStreamRef`
  - expose methods to start preview (used both pre-join and in-room)

### File: `client/src/webrtc/ICEQueue.js`
- Extract pending remote candidate queue:
  - `queue(userId, candidate)`
  - `flush(userId, peer)` after remote description set
  - `clear(userId)` / `clearAll()`
- Refactor `peerManager.js` to use this module.

### File: `client/src/webrtc/PerfectNegotiation.js`
- Extract negotiation/glare handling logic:
  - create negotiation state (makingOffer, etc.)
  - `shouldIgnoreOffer(...)`, `offerCollision(...)`
  - helper methods to coordinate onnegotiationneeded and incoming offer/answer
- Refactor `peerManager.js` to delegate to this module.

### File: `client/src/webrtc/peerManager.js`
- Refactor so it contains only peer responsibilities:
  - RTCPeerConnection creation and event handlers (onicecandidate, ontrack, onconnectionstatechange, onnegotiationneeded)
  - peer storage + peer lookup
  - remote stream management (setPeerStreams updates)
  - ICE handling via `ICEQueue`
  - negotiation via `PerfectNegotiation`
  - track replacement via `setLocalStreamToPeers`
  - cleanup:
    - remove all event handlers, close pc, clear references

### File: `client/src/webrtc/screenShare.js`
- Keep exactly one implementation using `replaceVideoTrack` and restoration.
- Ensure it works with the refactored index.js methods.

### File: `client/src/App.jsx`
- Convert into UI/controller only:
  - Remove:
    - `createPeer`, all RTCPeerConnection creation, `onicecandidate`, `ontrack`, `onnegotiationneeded`
    - direct `socket.on('signal')` offer/answer/ICE handling
    - screen sharing and replaceTrack logic
    - peer cleanup logic
  - Keep:
    - React state and rendering
    - UI actions that call `webrtcApi.*`
    - socket event wiring except `signal` which will delegate to webrtcApi
  - Add wiring:
    - On socket connect/token: `webrtcApi.init(...)`
    - On `existing-peers` / `user-joined`: `webrtcApi.ensurePeer(userId)`
    - On `socket.on('signal')`: delegate to `webrtcApi.handleSignal(...)`
    - On `user-left`: `webrtcApi.closePeer(userId)`
    - On `leave-room` / unmount / socket disconnect: `webrtcApi.cleanup()`

### Runtime bug fix
- Removing the buggy `App.jsx` ontrack handler will fix the undefined `event` usage.
- Ensure `peerManager.js` ontrack handler correctly uses `event.streams[0]`.

## Dependent Files to be edited
- `client/src/App.jsx`
- `client/src/webrtc/peerManager.js`
- `client/src/webrtc/signaling.js` (minor integration changes only, likely no API break)
- `client/src/webrtc/screenShare.js`
- Add:
  - `client/src/webrtc/index.js`
  - `client/src/webrtc/MediaManager.js`
  - `client/src/webrtc/ICEQueue.js`
  - `client/src/webrtc/PerfectNegotiation.js`

## Followup Steps
- [ ] Update `TODO.md` progress markers.
- [ ] Run `client` build after refactor: `npm run build`.
- [ ] Manual runtime validation:
  - join room / connect mesh
  - screen share start/stop + restoration
  - leave room cleanup
  - reconnect after temporary disconnect

<ask_followup_question>
Approve the edit plan above so I can start implementing the new `client/src/webrtc/index.js` API and refactor `App.jsx` into a UI/controller only component.
</ask_followup_question>

