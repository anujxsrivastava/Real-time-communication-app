# WebRTC Module Integration (App.jsx)

This module replaces the inlined WebRTC logic inside `client/src/App.jsx`.

## Files
- `peerManager.js`: creates/owns RTCPeerConnections per remote user (mesh)
- `signaling.js`: Socket.IO signaling helpers
- `screenShare.js`: start/stop screen share using `replaceTrack`
- `rtcUtils.js`: Perfect Negotiation helpers

## Wiring overview
In `App.jsx` you should:

1. Create refs/state you already have:
   - `socketRef`, `peersRef`, `localStreamRef`, `cameraStreamRef`, `setPeerStreams`.
2. On token / socket connect:
   - instantiate `peerManager = createPeerManager({ socket, roomId, localUserId, ... })`
3. Handle incoming Socket.IO signals:
   - `peerManager.handleSignal(userId, signal)`
4. On `existing-peers` and `user-joined`:
   - call `peerManager.ensurePeer(userId)`
5. On `user-left`:
   - call `peerManager.closePeer(userId)`
6. Media toggles:
   - use your existing UI state updates
   - but outgoing track changes should call `peerManager.setLocalStreamToPeers(localStreamRef.current)`
7. Screen share:
   - call functions from `screenShare.js` which replace the outgoing video track and restore camera track.

## Expected Socket.IO events
- `existing-peers`: { peers: [{ userId, name }] }
- `user-joined`: { userId, name }
- `signal`: { userId, signal } (offer/answer/candidate)
- `user-left`: { userId }
- `screen-share`: { userId, sharing }

## Perfect Negotiation notes
This module uses deterministic politeness (based on localUserId vs remoteUserId) to avoid duplicate offers/answers (glare).

