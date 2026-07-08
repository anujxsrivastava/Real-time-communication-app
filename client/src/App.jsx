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
  const [chatInput, setChatInput] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);
  const [activeTab, setActiveTab] = useState('video');
  const [roomCopied, setRoomCopied] = useState(false);
  const [whiteboardActions, setWhiteboardActions] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [whiteboardColor, setWhiteboardColor] = useState('#0047ab');
  const [brushSize, setBrushSize] = useState(2);
  const [whiteboardMode, setWhiteboardMode] = useState('draw');
  const [fileList, setFileList] = useState([]);
  const whiteboardActionsRef = useRef([]);
  const historyIndexRef = useRef(0);
  const [micMuted, setMicMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [participants, setParticipants] = useState({});
  const [participantsOpen, setParticipantsOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const [deviceSettingsOpen, setDeviceSettingsOpen] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [remoteScreenShareUsers, setRemoteScreenShareUsers] = useState([]);
  const localVideoRef = useRef(null);
  const canvasRef = useRef(null);
  const chatListRef = useRef(null);
  const chatEndRef = useRef(null);
  const activeTabRef = useRef(activeTab);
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
      const peerState = {};
      peers.forEach(({ userId, name }) => {
        peerState[userId] = {
          name,
          micMuted: false,
          cameraOff: false,
          screenSharing: false,
          whiteboardActive: false
        };
        const offerer = createPeer(userId, true);
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach(track => offerer.addTrack(track, localStreamRef.current));
        }
      });
      if (socketRef.current?.id) {
        peerState[socketRef.current.id] = {
          name: me?.name || 'You',
          isLocal: true,
          micMuted,
          cameraOff,
          screenSharing,
          whiteboardActive: activeTab === 'whiteboard'
        };
      }
      setParticipants(peerState);
    });

    socketRef.current.on('user-joined', ({ userId, name }) => {
      const offerer = createPeer(userId, true);
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach(track => offerer.addTrack(track, localStreamRef.current));
      }
      setParticipants(prev => ({
        ...prev,
        [userId]: {
          name,
          micMuted: false,
          cameraOff: false,
          screenSharing: false,
          whiteboardActive: false
        }
      }));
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

    socketRef.current.on('whiteboard-action', action => {
      applyWhiteboardAction(action, false);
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
      setParticipants(prev => ({
        ...prev,
        [userId]: {
          ...(prev[userId] || {}),
          screenSharing: sharing
        }
      }));
    });

    socketRef.current.on('participant-state', ({ userId, state }) => {
      setParticipants(prev => ({
        ...prev,
        [userId]: {
          ...(prev[userId] || {}),
          ...state
        }
      }));
    });

    socketRef.current.on('chat-message', message => {
      setMessages(prev => [...prev, message]);
      if (activeTabRef.current !== 'chat') {
        setUnreadCount(prev => prev + 1);
      }
    });

    socketRef.current.on('user-left', ({ userId }) => {
      if (peersRef.current[userId]) {
        peersRef.current[userId].close();
        delete peersRef.current[userId];
        setPeerStreams(prev => prev.filter(item => !item.id.startsWith(`${userId}-`)));
      }
      setRemoteScreenShareUsers(prev => prev.filter(id => id !== userId));
      setParticipants(prev => {
        const next = { ...prev };
        delete next[userId];
        return next;
      });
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
    setJoined(true);    if (socketRef.current?.id) {
      setParticipants(prev => ({
        ...prev,
        [socketRef.current.id]: {
          name: me?.name || 'You',
          isLocal: true,
          micMuted,
          cameraOff,
          screenSharing,
          whiteboardActive: activeTab === 'whiteboard'
        }
      }));
    }
    broadcastParticipantState({
      micMuted,
      cameraOff,
      screenSharing,
      whiteboardActive: activeTab === 'whiteboard'
    });  }

  function sendMessage() {
    if (!chatInput.trim() || !socketRef.current || !joined) return;
    const message = {
      roomId,
      text: chatInput.trim(),
      sender: me?.name || 'Anonymous',
      timestamp: new Date().toISOString()
    };
    socketRef.current.emit('chat-message', message);
    setMessages(prev => [...prev, message]);
    setChatInput('');
  }

  function updateParticipant(id, update) {
    setParticipants(prev => ({
      ...prev,
      [id]: {
        ...(prev[id] || {}),
        ...update
      }
    }));
  }

  function broadcastParticipantState(state) {
    if (!socketRef.current || !joined) return;
    socketRef.current.emit('participant-state', { roomId, state });
  }

  function toggleMic() {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach(track => {
        track.enabled = !nextMuted;
      });
    }
    updateParticipant(socketRef.current?.id, { micMuted: nextMuted });
    broadcastParticipantState({ micMuted: nextMuted });
  }

  function toggleCamera() {
    const nextCameraOff = !cameraOff;
    setCameraOff(nextCameraOff);
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach(track => {
        track.enabled = !nextCameraOff;
      });
    }
    updateParticipant(socketRef.current?.id, { cameraOff: nextCameraOff });
    broadcastParticipantState({ cameraOff: nextCameraOff });
  }

  function toggleWhiteboard() {
    const nextOpen = activeTab !== 'whiteboard' ? 'whiteboard' : 'video';
    setActiveTab(nextOpen);
    const active = nextOpen === 'whiteboard';
    updateParticipant(socketRef.current?.id, { whiteboardActive: active });
    broadcastParticipantState({ whiteboardActive: active });
  }

  function toggleChat() {
    const nextOpen = activeTab !== 'chat' ? 'chat' : 'video';
    setActiveTab(nextOpen);
  }

  function toggleParticipantsPanel() {
    setParticipantsOpen(prev => !prev);
  }

  function toggleMoreMenu() {
    setMoreMenuOpen(prev => !prev);
  }

  function copyInviteLink() {
    const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomId)}`;
    navigator.clipboard.writeText(inviteUrl).then(() => {
      alert('Invite link copied!');
    });
  }

  function showMeetingInfo() {
    alert(`Meeting info:\nRoom ID: ${roomId}\nHost: ${me?.name || 'You'}`);
  }

  function toggleFullScreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => setFullScreen(true)).catch(() => {});
    } else {
      document.exitFullscreen().then(() => setFullScreen(false)).catch(() => {});
    }
  }

  function endMeeting() {
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    Object.values(peersRef.current).forEach(peer => peer.close());
    peersRef.current = {};
    localStreamRef.current?.getTracks().forEach(track => track.stop());
    cameraStreamRef.current = null;
    localStreamRef.current = null;
    setJoined(false);
    setPeerStreams([]);
    setParticipants({});
    setRemoteScreenShareUsers([]);
    setScreenSharing(false);
    setActiveTab('video');
  }

  function redrawWhiteboard(actions, index) {
    if (!canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    const width = canvasRef.current.width;
    const height = canvasRef.current.height;
    ctx.clearRect(0, 0, width, height);
    for (let i = 0; i < index; i++) {
      const action = actions[i];
      if (action.type === 'draw') {
        ctx.strokeStyle = action.color;
        ctx.lineWidth = action.width;
        ctx.beginPath();
        ctx.moveTo(action.lines[0].x, action.lines[0].y);
        action.lines.forEach(point => ctx.lineTo(point.x, point.y));
        ctx.stroke();
      }
    }
  }

  function applyWhiteboardAction(action, isLocal) {
    const currentActions = whiteboardActionsRef.current;
    const currentIndex = historyIndexRef.current;

    if (action.type === 'clear') {
      if (!canvasRef.current) return;
      const ctx = canvasRef.current.getContext('2d');
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      whiteboardActionsRef.current = [];
      historyIndexRef.current = 0;
      setWhiteboardActions([]);
      setHistoryIndex(0);
      return;
    }

    if (action.type === 'draw') {
      const nextActions = [...currentActions.slice(0, currentIndex), action];
      whiteboardActionsRef.current = nextActions;
      historyIndexRef.current = nextActions.length;
      setWhiteboardActions(nextActions);
      setHistoryIndex(nextActions.length);
      redrawWhiteboard(nextActions, nextActions.length);
      return;
    }

    if (action.type === 'undo') {
      const nextIndex = Math.max(0, currentIndex - 1);
      historyIndexRef.current = nextIndex;
      setHistoryIndex(nextIndex);
      redrawWhiteboard(currentActions, nextIndex);
      return;
    }

    if (action.type === 'redo') {
      const nextIndex = Math.min(currentActions.length, currentIndex + 1);
      historyIndexRef.current = nextIndex;
      setHistoryIndex(nextIndex);
      redrawWhiteboard(currentActions, nextIndex);
      return;
    }
  }

  function broadcastWhiteboardAction(action) {
    if (!socketRef.current || !joined) return;
    socketRef.current.emit('whiteboard-action', { ...action, roomId });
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
    ctx.strokeStyle = whiteboardMode === 'eraser' ? '#ffffff' : whiteboardColor;
    ctx.lineWidth = brushSize;
    ctx.beginPath();
    ctx.moveTo(line[line.length - 2].x, line[line.length - 2].y);
    ctx.lineTo(line[line.length - 1].x, line[line.length - 1].y);
    ctx.stroke();
  }

  function handleWhiteboardMouseUp() {
    if (!canvasRef.current || !canvasRef.current.dataset.currentLine) return;
    const line = JSON.parse(canvasRef.current.dataset.currentLine);
    const action = {
      type: 'draw',
      lines: line,
      color: whiteboardMode === 'eraser' ? '#ffffff' : whiteboardColor,
      width: brushSize
    };
    applyWhiteboardAction(action, true);
    broadcastWhiteboardAction(action);
    delete canvasRef.current.dataset.currentLine;
  }

  function clearBoard() {
    applyWhiteboardAction({ type: 'clear' }, true);
    broadcastWhiteboardAction({ type: 'clear' });
  }

  function undoWhiteboard() {
    if (historyIndex === 0) return;
    applyWhiteboardAction({ type: 'undo' }, true);
    broadcastWhiteboardAction({ type: 'undo' });
  }

  function redoWhiteboard() {
    if (historyIndex >= whiteboardActions.length) return;
    applyWhiteboardAction({ type: 'redo' }, true);
    broadcastWhiteboardAction({ type: 'redo' });
  }

  function handleChatKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  async function copyRoomId() {
    if (!roomId) return;
    try {
      await navigator.clipboard.writeText(roomId);
      setRoomCopied(true);
      setTimeout(() => setRoomCopied(false), 1600);
    } catch (error) {
      console.error('Room ID copy failed', error);
    }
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

  useEffect(() => {
    activeTabRef.current = activeTab;
    if (activeTab === 'chat') {
      setUnreadCount(0);
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === 'chat' && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, activeTab]);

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
              <div className="room-code-group">
                <label>Room ID</label>
                <div className="room-code-input">
                  <input
                    value={roomId}
                    onChange={e => setRoomId(e.target.value)}
                    placeholder="Enter or paste room ID"
                  />
                  <button type="button" className="copy-button" onClick={copyRoomId} disabled={!roomId}>
                    {roomCopied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
              <button onClick={joinRoom} disabled={joined || !roomId}>
                Join Room
              </button>
              <button onClick={toggleScreenShare} disabled={!joined}>
                {screenSharing ? 'Stop Screen Share' : 'Share Screen'}
              </button>
              <input type="file" onChange={handleFileChange} />
            </div>
          </header>

          <div className="workspace-tabs">
            {['video', 'chat', 'whiteboard', 'files'].map(tab => (
              <button
                key={tab}
                type="button"
                className={activeTab === tab ? 'workspace-tab active' : 'workspace-tab'}
                onClick={() => setActiveTab(tab)}
              >
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
                {tab === 'chat' && unreadCount > 0 && (
                  <span className="tab-badge">{unreadCount}</span>
                )}
              </button>
            ))}
          </div>

          <main>
            {activeTab === 'video' && (
              <section className="video-grid">
              <div className="video-card">
                {localStreamRef.current ? (
                  <>
                    <video ref={localVideoRef} autoPlay muted playsInline className="video-box" />
                    <div className="video-label">
                      <strong>{me?.name || 'You'}</strong>
                      <span className="participant-tag">(You)</span>
                      <div className="video-status-tags">
                        <span className={`status-pill ${micMuted ? 'status-off' : 'status-on'}`}>
                          {micMuted ? '🎤 Off' : '🎤 On'}
                        </span>
                        <span className={`status-pill ${cameraOff ? 'status-off' : 'status-on'}`}>
                          {cameraOff ? '📷 Off' : '📷 On'}
                        </span>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="video-placeholder">
                    <div className="placeholder-icon">📷</div>
                    <div className="placeholder-title">No participants yet</div>
                    <div className="placeholder-text">Share the room code and wait for others.</div>
                  </div>
                )}
              </div>
              {peerStreams.map(peer => {
                const participant = participants[peer.userId] || {};
                return (
                  <div key={peer.id} className="video-card">
                    <video
                      autoPlay
                      playsInline
                      className="video-box"
                      ref={video => {
                        if (video && peer.stream) video.srcObject = peer.stream;
                      }}
                    />
                    <div className="video-label">
                      <strong>{participant.name || peer.userId}</strong>
                      <div className="video-status-tags">
                        <span className={`status-pill ${participant.micMuted ? 'status-off' : 'status-on'}`}>
                          {participant.micMuted ? '🎤 Off' : '🎤 On'}
                        </span>
                        <span className={`status-pill ${participant.cameraOff ? 'status-off' : 'status-on'}`}>
                          {participant.cameraOff ? '📷 Off' : '📷 On'}
                        </span>
                        {participant.screenSharing && <span className="status-pill status-on">🖥️ Sharing</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {activeTab === 'chat' && (
            <section className="chat-panel">
              <h2>Chat</h2>
              <div className="chat-list" ref={chatListRef}>
                {messages.length === 0 ? (
                  <div className="chat-empty">No messages yet. Start the conversation.</div>
                ) : (
                  messages.map((message, idx) => (
                    <div key={idx} className="chat-message">
                      <div className="chat-message-meta">
                        <strong>{message.sender}</strong>
                        <span>{new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      </div>
                      <p>{message.text}</p>
                    </div>
                  ))
                )}
                <div ref={chatEndRef} />
              </div>
              <div className="chat-input-group">
                <textarea
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  onKeyDown={handleChatKeyDown}
                  placeholder={joined ? 'Type a message and press Enter to send' : 'Join the room to chat'}
                  disabled={!joined}
                  rows={3}
                />
                <button type="button" onClick={sendMessage} disabled={!joined || !chatInput.trim()}>
                  Send
                </button>
              </div>
            </section>
          )}

          {activeTab === 'whiteboard' && (
            <section className="whiteboard-panel compact">
              <div className="whiteboard-toolbar">
                <div className="toolbar-group">
                  <label>Color</label>
                  <input
                    type="color"
                    value={whiteboardColor}
                    onChange={e => setWhiteboardColor(e.target.value)}
                    disabled={whiteboardMode === 'eraser'}
                  />
                </div>
                <div className="toolbar-group">
                  <label>Brush</label>
                  <input
                    type="range"
                    min="1"
                    max="16"
                    value={brushSize}
                    onChange={e => setBrushSize(Number(e.target.value))}
                  />
                  <span>{brushSize}px</span>
                </div>
                <button
                  type="button"
                  className={whiteboardMode === 'draw' ? 'toolbar-button active' : 'toolbar-button'}
                  onClick={() => setWhiteboardMode('draw')}
                >
                  Draw
                </button>
                <button
                  type="button"
                  className={whiteboardMode === 'eraser' ? 'toolbar-button active' : 'toolbar-button'}
                  onClick={() => setWhiteboardMode('eraser')}
                >
                  Eraser
                </button>
                <button type="button" className="toolbar-button" onClick={clearBoard}>
                  Clear
                </button>
                <button type="button" className="toolbar-button" onClick={undoWhiteboard} disabled={historyIndex === 0}>
                  Undo
                </button>
                <button type="button" className="toolbar-button" onClick={redoWhiteboard} disabled={historyIndex >= whiteboardActions.length}>
                  Redo
                </button>
              </div>
              <canvas
                ref={canvasRef}
                width={720}
                height={320}
                className="whiteboard"
                onMouseDown={handleWhiteboardMouseDown}
                onMouseMove={handleWhiteboardMouseMove}
                onMouseUp={handleWhiteboardMouseUp}
              />
            </section>
          )}

          {activeTab === 'files' && (
            <section className="file-panel compact">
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
          )}

          {remoteScreenShareUsers.length > 0 && (
            <section className="screen-share-indicator">
              <strong>Screen sharing:</strong> {remoteScreenShareUsers.join(', ')}
            </section>
          )}

          <div className="meeting-footer">
            <div className="meeting-actions">
              <button type="button" className={`control-button ${micMuted ? 'active-off' : 'active-on'}`} onClick={toggleMic}>
                {micMuted ? '🎤 Unmute' : '🎤 Mute'}
              </button>
              <button type="button" className={`control-button ${cameraOff ? 'active-off' : 'active-on'}`} onClick={toggleCamera}>
                {cameraOff ? '📷 Turn On' : '📷 Turn Off'}
              </button>
              <button type="button" className={`control-button ${screenSharing ? 'active-on' : ''}`} onClick={toggleScreenShare} disabled={!joined}>
                🖥️ {screenSharing ? 'Stop Share' : 'Share Screen'}
              </button>
              <button type="button" className={`control-button ${activeTab === 'whiteboard' ? 'active-on' : ''}`} onClick={toggleWhiteboard}>
                📝 Whiteboard
              </button>
              <button type="button" className={`control-button ${activeTab === 'chat' ? 'active-on' : ''}`} onClick={toggleChat}>
                💬 Chat
              </button>
              <button type="button" className="control-button" onClick={toggleParticipantsPanel}>
                👥 Participants
              </button>
              <button type="button" className="control-button" onClick={() => document.querySelector('input[type=file]')?.click()}>
                📁 Files
              </button>
              <button type="button" className="control-button end-meeting" onClick={endMeeting}>
                🔴 End Meeting
              </button>
            </div>
            <div className="more-actions">
              <button type="button" className="more-button" onClick={toggleMoreMenu}>
                ⋮
              </button>
              {moreMenuOpen && (
                <div className="more-menu">
                  <button type="button" onClick={() => { setDeviceSettingsOpen(true); setMoreMenuOpen(false); }}>
                    Device Settings
                  </button>
                  <button type="button" onClick={toggleFullScreen}>
                    {fullScreen ? 'Exit Full Screen' : 'Full Screen'}
                  </button>
                  <button type="button" onClick={showMeetingInfo}>
                    Meeting Info
                  </button>
                  <button type="button" onClick={copyInviteLink}>
                    Copy Invite Link
                  </button>
                </div>
              )}
            </div>
          </div>

          {participantsOpen && (
            <section className="participants-panel">
              <div className="participants-header">
                <h3>Participants</h3>
                <button type="button" className="close-panel" onClick={toggleParticipantsPanel}>×</button>
              </div>
              <ul>
                {Object.entries(participants).map(([id, participant]) => (
                  <li key={id} className="participant-item">
                    <div>
                      <strong>{participant.name || 'Guest'}</strong>
                      {participant.isLocal && <span className="participant-tag">(You)</span>}
                    </div>
                    <div className="participant-status">
                      <span className={`status-pill ${participant.micMuted ? 'status-off' : 'status-on'}`}>{participant.micMuted ? '🎤 Off' : '🎤 On'}</span>
                      <span className={`status-pill ${participant.cameraOff ? 'status-off' : 'status-on'}`}>{participant.cameraOff ? '📷 Off' : '📷 On'}</span>
                      {participant.screenSharing && <span className="status-pill status-on">🖥️ Sharing</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {deviceSettingsOpen && (
            <section className="device-settings-panel">
              <div className="participants-header">
                <h3>Device Settings</h3>
                <button type="button" className="close-panel" onClick={() => setDeviceSettingsOpen(false)}>×</button>
              </div>
              <div className="device-settings-list">
                <label>Microphone</label>
                <select disabled>
                  <option>Default microphone</option>
                </select>
                <label>Camera</label>
                <select disabled>
                  <option>Default camera</option>
                </select>
                <p className="small-note">Device selection is not available in this prototype.</p>
              </div>
            </section>
          )}
          </main>
        </div>
      )}
    </div>
  );
}

export default App;
