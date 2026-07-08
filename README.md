# Real-Time Communication App

A full-stack prototype for a real-time communication app with video calling, screen sharing, shared whiteboard, file sharing, and JWT-based authentication.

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

- The app uses WebRTC for peer-to-peer media.
- The backend authenticates users with JWT.
- Socket.io handles room events, whiteboard updates, and file-sharing events.
- Screen sharing can be extended from the existing media setup.
