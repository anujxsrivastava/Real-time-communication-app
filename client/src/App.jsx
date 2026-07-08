import React, { useEffect, useRef, useState } from 'react';
import io from 'socket.io-client';

const SERVER_URL = 'http://localhost:4000';

function App() {
  const [token, setToken] = useState('');
  const [me, setMe] = useState(null);
  const [authMode, setAuthMode] = useState('login');
  const [roomId, setRoomId] = useState('');
  const [joined, setJoined] = useState(false);
  const [peerStreams, setPeerStreams] = useState([]);
  const [messages, setMessages] = useState([]);
  const [whiteboardEnabled, setWhiteboardEnabled] = useState(false);
  const [fileList, setFileList] = useState([]);
  const [screenSharing, setScreenSharing] = useState(false);
  const [remoteScreenShareUsers, setRemoteScreenShareUsers] = useState([]);
  const localVideoRef = useRef(null);
  const canvasRef = useRef(null);
  const socketRef = useRef(null);
  const peersRef = useRef({});
  const localStreamRef = useRef(null);
  const cameraStreamRef = useRef(null);
  
  useEffect(() => {
    if (!token) return;

    socketRef.current = io(SERVER_URL, {
      auth: { token }
    });

    socketRef.current.on('connect_error', error => {
      console.error('Socket connect error:', error);
    });

    socketRef.current.on('existing-peers', ({ peers }) => {
      peers.forEach(({ userId }) => {
        const offerer = createPeer(userId, true);
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach(track => offerer.addTrack(track, localStreamRef.current));
        }
      });
    });

    socketRef.current.on('user-joined', ({ userId }) => {
      const offerer = createPeer(userId, true);
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach(track => offerer.addTrack(track, localStreamRef.current));
      }
    });

    socketRef.current.on('signal', async ({ userId, signal }) => {
      const peer = peersRef.current[userId];
      if (!peer) return;
      if (signal.type === 'offer') {
        await peer.setRemoteDescription(new RTCSessionDescription(signal));
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        socketRef.current.emit('signal', { roomId, target: userId, signal: peer.localDescription });
      } else if (signal.type === 'answer') {
        await peer.setRemoteDescription(new RTCSessionDescription(signal));
      } else if (signal.candidate) {
        await peer.addIceCandidate(new RTCIceCandidate(signal.candidate));
      }
    });

    socketRef.current.on('whiteboard-update', payload => {
      if (!canvasRef.current || !payload?.lines) return;
      const ctx = canvasRef.current.getContext('2d');
      ctx.strokeStyle = payload.color || '#000';
      ctx.lineWidth = payload.width || 2;
      ctx.beginPath();
      ctx.moveTo(payload.lines[0].x, payload.lines[0].y);
      payload.lines.forEach(point => ctx.lineTo(point.x, point.y));
      ctx.stroke();
    });

    socketRef.current.on('file-shared', payload => {
      setFileList(prev => [...prev, payload]);
    });

    socketRef.current.on('screen-share', ({ userId, sharing }) => {
      setRemoteScreenShareUsers(prev => {
        if (sharing) {
          return Array.from(new Set([...prev, userId]));
        }
        return prev.filter(id => id !== userId);
      });
    });

    socketRef.current.on('user-left', ({ userId }) => {
      if (peersRef.current[userId]) {
        peersRef.current[userId].close();
        delete peersRef.current[userId];
        setPeerStreams(prev => prev.filter(item => !item.id.startsWith(`${userId}-`)));
      }
      setRemoteScreenShareUsers(prev => prev.filter(id => id !== userId));
    });

    return () => {
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [token]);

  async function handleRegister(event) {
    event.preventDefault();
    const { email, password, name } = event.target.elements;
    const resp = await fetch(`${SERVER_URL}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.value, password: password.value, name: name.value })
    });
    const data = await resp.json();
    if (resp.ok) {
      setToken(data.token);
      setMe(data.user);
    } else {
      alert(data.message);
    }
  }

  async function handleLogin(event) {
    event.preventDefault();
    const { email, password } = event.target.elements;
    const resp = await fetch(`${SERVER_URL}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.value, password: password.value })
    });
    const data = await resp.json();
    if (resp.ok) {
      setToken(data.token);
      setMe(data.user);
    } else {
      alert(data.message);
    }
  }

  async function joinRoom() {
    if (!roomId) return;
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    cameraStreamRef.current = stream;
    localStreamRef.current = stream;
    if (localVideoRef.current) localVideoRef.current.srcObject = stream;

    socketRef.current.emit('join-room', { roomId });
    setJoined(true);
  }

  function replaceVideoTrack(track) {
    Object.values(peersRef.current).forEach(peer => {
      const sender = peer.getSenders().find(s => s.track?.kind === 'video');
      if (sender) {
        sender.replaceTrack(track).catch(console.error);
      } else if (localStreamRef.current) {
        peer.addTrack(track, localStreamRef.current);
      }
    });
  }

  async function toggleScreenShare() {
    if (!joined || !socketRef.current) return;

    if (screenSharing) {
      stopScreenShare();
      return;
    }

    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      setScreenSharing(true);
      localStreamRef.current = screenStream;
      if (localVideoRef.current) localVideoRef.current.srcObject = screenStream;

      const screenTrack = screenStream.getVideoTracks()[0];
      replaceVideoTrack(screenTrack);
      screenTrack.onended = () => stopScreenShare();
      socketRef.current.emit('screen-share', { roomId, sharing: true });
    } catch (error) {
      console.error('Screen share failed', error);
    }
  }

  function stopScreenShare() {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => {
        if (track.kind === 'video') {
          track.stop();
        }
      });
    }

    if (cameraStreamRef.current) {
      const cameraTrack = cameraStreamRef.current.getVideoTracks()[0];
      if (cameraTrack) {
        replaceVideoTrack(cameraTrack);
      }
      localStreamRef.current = cameraStreamRef.current;
      if (localVideoRef.current) localVideoRef.current.srcObject = cameraStreamRef.current;
    }

    setScreenSharing(false);
    socketRef.current?.emit('screen-share', { roomId, sharing: false });
  }

  function createPeer(userId, isOfferer) {
    const peer = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });

    peer.onicecandidate = event => {
      if (event.candidate) {
        socketRef.current.emit('signal', { roomId, signal: { candidate: event.candidate } });
      }
    };

    peer.ontrack = event => {
      const stream = event.streams[0];
      const streamKey = `${userId}-${stream.id}`;
      setPeerStreams(prev => [
        ...prev.filter(p => p.id !== streamKey),
        { id: streamKey, userId, stream }
      ]);
    };

    peersRef.current[userId] = peer;

    if (isOfferer) {
      peer.onnegotiationneeded = async () => {
        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);
        socketRef.current.emit('signal', { roomId, target: userId, signal: offer });
      };
    }

    return peer;
  }

  function handleWhiteboardMouseDown(e) {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const line = [{ x: e.clientX - rect.left, y: e.clientY - rect.top }];
    canvasRef.current.dataset.currentLine = JSON.stringify(line);
  }

  function handleWhiteboardMouseMove(e) {
    if (!canvasRef.current || !canvasRef.current.dataset.currentLine) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const line = JSON.parse(canvasRef.current.dataset.currentLine);
    line.push({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    canvasRef.current.dataset.currentLine = JSON.stringify(line);
    const ctx = canvasRef.current.getContext('2d');
    ctx.strokeStyle = '#0047ab';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(line[line.length - 2].x, line[line.length - 2].y);
    ctx.lineTo(line[line.length - 1].x, line[line.length - 1].y);
    ctx.stroke();
  }

  function handleWhiteboardMouseUp() {
    if (!canvasRef.current || !canvasRef.current.dataset.currentLine) return;
    const line = JSON.parse(canvasRef.current.dataset.currentLine);
    socketRef.current.emit('whiteboard-draw', { roomId, lines: line, color: '#0047ab', width: 2 });
    delete canvasRef.current.dataset.currentLine;
  }

  function toggleWhiteboard() {
    setWhiteboardEnabled(enabled => !enabled);
  }

  function handleFileChange(event) {
    const file = event.target.files[0];
    if (!file || !roomId) return;
    const reader = new FileReader();
    reader.onload = () => {
      socketRef.current.emit('file-share', {
        roomId,
        name: file.name,
        size: file.size,
        data: reader.result,
        sender: me?.name || 'Anonymous'
      });
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="app-shell">
      {!me ? (
        <div className="auth-panel">
          <h1>RTC Collaboration</h1>
          <div className="auth-tabs">
            <button
              type="button"
              className={authMode === 'login' ? 'auth-tab active' : 'auth-tab'}
              onClick={() => setAuthMode('login')}
            >
              Login
            </button>
            <button
              type="button"
              className={authMode === 'register' ? 'auth-tab active' : 'auth-tab'}
              onClick={() => setAuthMode('register')}
            >
              Register
            </button>
          </div>
          <form
            onSubmit={authMode === 'login' ? handleLogin : handleRegister}
            className="auth-form"
          >
            <h2>{authMode === 'login' ? 'Login' : 'Register'}</h2>
            {authMode === 'register' && (
              <input name="name" placeholder="Name" required />
            )}
            <input name="email" type="email" placeholder="Email" required />
            <input name="password" type="password" placeholder="Password" required />
            <button type="submit">
              {authMode === 'login' ? 'Login' : 'Create account'}
            </button>
          </form>
        </div>
      ) : (
        <div className="room-shell">
          <header>
            <div>
              <strong>{me.name}</strong> ({me.email})
            </div>
            <div className="room-controls">
              <input
                value={roomId}
                onChange={e => setRoomId(e.target.value)}
                placeholder="Room ID"
              />
              <button onClick={joinRoom} disabled={joined || !roomId}>
                Join Room
              </button>
              <button onClick={toggleScreenShare} disabled={!joined}>
                {screenSharing ? 'Stop Screen Share' : 'Share Screen'}
              </button>
              <button onClick={toggleWhiteboard}>
                {whiteboardEnabled ? 'Hide Whiteboard' : 'Show Whiteboard'}
              </button>
              <input type="file" onChange={handleFileChange} />
            </div>
          </header>

          <main>
            <section className="video-grid">
              <div className="video-card">
                <video ref={localVideoRef} autoPlay muted playsInline className="video-box" />
                <span>You</span>
              </div>
              {peerStreams.map(peer => (
                <div key={peer.id} className="video-card">
                  <video
                    autoPlay
                    playsInline
                    className="video-box"
                    ref={video => {
                      if (video && peer.stream) video.srcObject = peer.stream;
                    }}
                  />
                  <span>{peer.id}</span>
                </div>
              ))}
            </section>

            {whiteboardEnabled && (
              <section className="whiteboard-panel">
                <canvas
                  ref={canvasRef}
                  width={800}
                  height={400}
                  className="whiteboard"
                  onMouseDown={handleWhiteboardMouseDown}
                  onMouseMove={handleWhiteboardMouseMove}
                  onMouseUp={handleWhiteboardMouseUp}
                />
              </section>
            )}

            {remoteScreenShareUsers.length > 0 && (
              <section className="screen-share-indicator">
                <strong>Screen sharing:</strong> {remoteScreenShareUsers.join(', ')}
              </section>
            )}

            <section className="file-panel">
              <h2>Shared Files</h2>
              <ul>
                {fileList.map((file, idx) => (
                  <li key={idx}>
                    <a href={file.data} download={file.name}>{file.name}</a>
                    <span>({Math.round(file.size / 1024)} KB) from {file.sender}</span>
                  </li>
                ))}
              </ul>
            </section>
          </main>
        </div>
      )}
    </div>
  );
}

export default App;
