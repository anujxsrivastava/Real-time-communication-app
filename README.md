# Real-Time Communication App

[![CI](https://github.com/anujxsrivastava/Real-time-communication-app/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/anujxsrivastava/Real-time-communication-app/actions/workflows/ci.yml)

A full-stack prototype for a real-time communication app with video calling, screen sharing, a shared whiteboard, file sharing, and JWT-based authentication.

## Try a two-person call

[Open the meeting app](https://real-time-communication-app-phi.vercel.app/) or follow the [local setup](#setup). Use two browser profiles and separate accounts. Join the same room, mute one participant, share a screen and then reconnect one participant. Check the remote view after each step.

**Connection flow** · Socket.IO coordinates room membership and signalling. WebRTC carries media between peers.

## Theme

This project uses a modern dark UI theme with React + CSS styling.

- Global styling is applied via `client/src/styles.css` (dark background, light text).
- Meeting controls use pill/button styles and translucent panels.
- Chat/whiteboard/file drawers are displayed in the same “dark workspace” visual language.

## Working

High-level flow:

1. **Authentication (JWT)**
   - Register and login are handled by the Express backend (`server/index.js`).
   - After login/register, the client receives a JWT and connects to Socket.io using `auth: { token }`.

2. **Rooms & real-time signaling (Socket.io)**
   - Users join a room using a **Room ID**.
   - Socket.io broadcasts:
     - who joined (`existing-peers`, `user-joined`)
     - WebRTC signaling messages (`signal`)
     - presence updates (`user-left`, `participant-state`)

3. **Video calls (WebRTC / P2P)**
   - Each pair of users establishes a `RTCPeerConnection`.
   - Local media (camera/mic) is previewed before joining.
   - Once joined, tracks are added/replaced across peers.

4. **Screen sharing**
   - When enabled, the client uses `getDisplayMedia` to capture the screen.
   - The local video track is replaced and the room is notified via `screen-share`.

5. **Shared whiteboard**
   - Drawing is performed on a `<canvas>` and represented as action history.
   - Actions are broadcast to the room via `whiteboard-action` (draw/clear/undo/redo).

6. **Chat**
   - Messages are sent to the room using `chat-message` and rendered in the Chat drawer.

7. **Shared file sharing**
   - A selected file is read as a DataURL and broadcast via `file-share`.
   - Recipients append it to their local shared files list.

## Features

- ✅ **JWT authentication** (register/login, protected `/me`, Socket.io token auth)
- ✅ **Real-time multi-user video calls** using WebRTC peer connections
- ✅ **Mic mute / camera toggle** with participant state broadcast
- ✅ **Screen sharing** (display capture + track replacement)
- ✅ **Shared whiteboard** (draw, eraser, clear, undo, redo)
- ✅ **Real-time chat** per room
- ✅ **Shared files** (supports common image/pdf/text/audio/video types; size-limited)

## Structure

- `server/`: Express + Socket.io backend
- `client/`: React + Vite frontend

## Setup

1. Install server dependencies:
   ```bash
   cd server
   npm install
   ```

2. Install client dependencies:
   ```bash
   cd ../client
   npm install
   ```

3. Start backend:
   ```bash
   cd ../server
   npm start
   ```

4. Start frontend:
   ```bash
   cd ../client
   npm run start
   ```

## Notes

- WebRTC is used for peer-to-peer media.
- Socket.io coordinates room membership, signaling, and collaboration events (whiteboard/chat/files/screen-share).
- JWT secures both REST endpoints and Socket.io connections.

[Hosted backend](https://real-time-communication-app-1.onrender.com/)
