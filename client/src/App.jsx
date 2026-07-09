import React, { useEffect, useRef, useState } from 'react';
import io from 'socket.io-client';

const SERVER_URL =
  import.meta.env.VITE_SERVER_URL || "http://localhost:4000";

function App() {
  const [token, setToken] = useState('');
  const [me, setMe] = useState(null);
  const [authMode, setAuthMode] = useState('login');
  const [authNotice, setAuthNotice] = useState('');
  const [authLoading, setAuthLoading] = useState('');
  const [roomId, setRoomId] = useState('');
  const [joined, setJoined] = useState(false);
  const [joiningRoom, setJoiningRoom] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [sharingScreen, setSharingScreen] = useState(false);
  const [toast, setToast] = useState({ text: '', type: '' });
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
  const [availableCameras, setAvailableCameras] = useState([]);
  const [availableMics, setAvailableMics] = useState([]);
  const [availableSpeakers, setAvailableSpeakers] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [selectedMicId, setSelectedMicId] = useState('');
  const [selectedSpeakerId, setSelectedSpeakerId] = useState('');
  const [previewActive, setPreviewActive] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [screenSharing, setScreenSharing] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [remoteScreenShareUsers, setRemoteScreenShareUsers] = useState([]);
  const fileInputRef = useRef(null);
  const previewVideoRef = useRef(null);
  const meetingVideoRef = useRef(null);
  const canvasRef = useRef(null);
  const chatListRef = useRef(null);
  const chatEndRef = useRef(null);
  const activeTabRef = useRef(activeTab);
  const socketRef = useRef(null);
  const peersRef = useRef({});
  const localStreamRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const [eraserSize, setEraserSize] = useState(10);
  
  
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

  let peer = peersRef.current[userId];

  if (!peer && signal.type === "offer") {

    peer = createPeer(userId, false);

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track =>
        peer.addTrack(track, localStreamRef.current)
      );
    }
  }

  if (!peer) return;
      if (signal.type === 'offer') {
        await peer.setRemoteDescription(new RTCSessionDescription(signal));
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        socketRef.current.emit('signal', { roomId, target: userId, signal: peer.localDescription });
      } else if (signal.type === 'answer') {
  if (peer.signalingState !== "have-local-offer") {
    console.warn(
      "Ignoring unexpected answer. Current state:",
      peer.signalingState
    );
    return;
  }

  await peer.setRemoteDescription(new RTCSessionDescription(signal));
} else if (signal.candidate) {

  try {

    if (peer.remoteDescription) {

      await peer.addIceCandidate(
        new RTCIceCandidate(signal.candidate)
      );

    }

  } catch (err) {

    console.error(err);

  }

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
    setAuthLoading('register');
    setAuthNotice('');
    const { email, password, name } = event.target.elements;
    try {
      const resp = await fetch(`${SERVER_URL}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.value, password: password.value, name: name.value })
      });
      const data = await resp.json();
      if (resp.ok) {
        setAuthMode('login');
        setAuthNotice('Registration successful. Please log in.');
      } else {
        setAuthNotice(data.message || 'Registration failed. Please try again.');
      }
    } catch (error) {
      setAuthNotice('Registration failed. Please try again.');
    } finally {
      setAuthLoading('');
    }
  }

  async function handleLogin(event) {
    event.preventDefault();
    setAuthLoading('login');
    setAuthNotice('');
    const { email, password } = event.target.elements;
    try {
      const resp = await fetch(`${SERVER_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.value, password: password.value })
      });
      const data = await resp.json();
      if (resp.ok) {
        setToken(data.token);
        setMe(data.user);
        setAuthNotice('');
      } else {
        setAuthNotice(data.message || 'Login failed. Please check your credentials.');
      }
    } catch (error) {
      setAuthNotice('Login failed. Please check your credentials.');
    } finally {
      setAuthLoading('');
    }
  }

  async function joinRoom() {
    if (!roomId || !socketRef.current) return;
    setJoiningRoom(true);
    try {
      if (!localStreamRef.current) {
        await startLocalPreview(true);
      }
      const stream = localStreamRef.current;
      if (!stream) {
        throw new Error('Unable to access local devices.');
      }
      cameraStreamRef.current = stream;
      const activeVideo = meetingVideoRef.current || previewVideoRef.current;
      if (activeVideo) {
        activeVideo.srcObject = stream;
        activeVideo.play().catch(() => {});
      }

      socketRef.current.emit('join-room', { roomId });
      setJoined(true);
      const userName = me?.name || 'You';
      if (socketRef.current?.id) {
        setParticipants(prev => ({
          ...prev,
          [socketRef.current.id]: {
            name: userName,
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
      });
    } catch (error) {
      console.error('Unable to join room:', error);
    } finally {
      setJoiningRoom(false);
      setCameraStarting(false);
    }
  }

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

  async function toggleMic() {
    if (!localStreamRef.current) {
      await startLocalPreview();
      return;
    }
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    localStreamRef.current.getAudioTracks().forEach(track => {
      track.enabled = !nextMuted;
    });
    updateParticipant(socketRef.current?.id, { micMuted: nextMuted });
    broadcastParticipantState({ micMuted: nextMuted });
  }

  async function toggleCamera() {
    if (!localStreamRef.current) {
      await startLocalPreview();
      return;
    }
    const nextCameraOff = !cameraOff;
    setCameraOff(nextCameraOff);
    localStreamRef.current.getVideoTracks().forEach(track => {
      track.enabled = !nextCameraOff;
    });
    updateParticipant(socketRef.current?.id, { cameraOff: nextCameraOff });
    broadcastParticipantState({ cameraOff: nextCameraOff });
  }

  function toggleWhiteboard() {
    const nextOpen = activeTab !== 'whiteboard' ? 'whiteboard' : 'video';
    setActiveTab(nextOpen);
    setParticipantsOpen(false);
    const active = nextOpen === 'whiteboard';
    updateParticipant(socketRef.current?.id, { whiteboardActive: active });
    broadcastParticipantState({ whiteboardActive: active });
  }

  function toggleChat() {
    const nextOpen = activeTab !== 'chat' ? 'chat' : 'video';
    setActiveTab(nextOpen);
    setParticipantsOpen(false);
  }

  function toggleParticipantsPanel() {
    setParticipantsOpen(prev => {
      const next = !prev;
      if (next) setActiveTab('video');
      return next;
    });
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
    if (socketRef.current && roomId) {
      socketRef.current.emit('leave-room', { roomId });
    }
    Object.values(peersRef.current).forEach(peer => peer.close());
    peersRef.current = {};
    localStreamRef.current?.getTracks().forEach(track => track.stop());
    cameraStreamRef.current?.getTracks().forEach(track => track.stop());
    cameraStreamRef.current = null;
    localStreamRef.current = null;
    setJoined(false);
    setPeerStreams([]);
    setParticipants({});
    setMessages([]);
    setFileList([]);
    setWhiteboardActions([]);
    setHistoryIndex(0);
    setUnreadCount(0);
    setRemoteScreenShareUsers([]);
    setScreenSharing(false);
    setActiveTab('video');
    setParticipantsOpen(false);
    setMoreMenuOpen(false);
    setDeviceSettingsOpen(false);
    setPreviewActive(false);
    setPreviewError('');
    setCameraStarting(false);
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
    ctx.lineWidth = whiteboardMode === 'eraser' ? eraserSize : brushSize;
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
      width: whiteboardMode === 'eraser' ? eraserSize : brushSize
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

  async function createRoom() {
    const newRoomId = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `room-${Math.random().toString(36).slice(2, 10)}`;
    setRoomId(newRoomId);

    try {
      await navigator.clipboard.writeText(newRoomId);
      setRoomCopied(true);
      setTimeout(() => setRoomCopied(false), 1600);
      showToast('✅ Meeting created successfully. Room ID copied to clipboard.', 'success');
    } catch (error) {
      console.error('Room ID copy failed', error);
      showToast('✅ Meeting created successfully. Room ID set. Copy it to share with others.', 'success');
    }
  }

  async function copyRoomId() {
    if (!roomId) return;
    try {
      await navigator.clipboard.writeText(roomId);
      setRoomCopied(true);
      setTimeout(() => setRoomCopied(false), 1600);
      showToast('Room ID copied to clipboard.', 'success');
    } catch (error) {
      console.error('Room ID copy failed', error);
      showToast('Unable to copy room ID. Please copy it manually.', 'error');
    }
  }

  async function enumerateMediaDevices() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cameras = devices.filter(device => device.kind === 'videoinput');
      const mics = devices.filter(device => device.kind === 'audioinput');
      const speakers = devices.filter(device => device.kind === 'audiooutput');
      setAvailableCameras(cameras);
      setAvailableMics(mics);
      setAvailableSpeakers(speakers);

      let nextCameraId = selectedCameraId;
      let nextMicId = selectedMicId;
      let nextSpeakerId = selectedSpeakerId;

      if (!nextCameraId && cameras[0]) {
        nextCameraId = cameras[0].deviceId;
        setSelectedCameraId(nextCameraId);
      }
      if (!nextMicId && mics[0]) {
        nextMicId = mics[0].deviceId;
        setSelectedMicId(nextMicId);
      }
      if (!nextSpeakerId && speakers[0]) {
        nextSpeakerId = speakers[0].deviceId;
        setSelectedSpeakerId(nextSpeakerId);
      }

      if (cameras.length === 0) {
        setPreviewError('No camera detected.');
      }
      if (mics.length === 0) {
        setPreviewError(prev => prev ? prev : 'No microphone detected.');
      }
      if (speakers.length === 0 && typeof HTMLMediaElement.prototype.setSinkId !== 'undefined') {
        setErrorMessage('No speaker output device found.');
      }

      return { nextCameraId, nextMicId, nextSpeakerId };
    } catch (error) {
      setErrorMessage('Unable to query media devices.');
      console.error('Unable to enumerate devices', error);
      return { nextCameraId: selectedCameraId, nextMicId: selectedMicId, nextSpeakerId: selectedSpeakerId };
    }
  }

  async function applySpeakerSelection(deviceId) {
    if (!deviceId || typeof HTMLMediaElement.prototype.setSinkId === 'undefined') return;
    const mediaElements = Array.from(document.querySelectorAll('video')); 
    await Promise.all(mediaElements.map(async element => {
      try {
        await element.setSinkId(deviceId);
      } catch (err) {
        console.warn('Unable to set speaker output', err);
      }
    }));
  }

  async function replaceAudioTrack(track) {
    Object.values(peersRef.current).forEach(peer => {
      const sender = peer.getSenders().find(s => s.track?.kind === 'audio');
      if (sender) {
        sender.replaceTrack(track).catch(console.error);
      } else if (localStreamRef.current) {
        peer.addTrack(track, localStreamRef.current);
      }
    });
  }

  async function startLocalPreview(force = false) {
    if (cameraStarting && !force) return;
    setCameraStarting(true);
    setPreviewError('');
    setErrorMessage('');

    try {
      const { nextCameraId, nextMicId, nextSpeakerId } = await enumerateMediaDevices();
      const cameraId = selectedCameraId || nextCameraId;
      const micId = selectedMicId || nextMicId;
      const speakerId = selectedSpeakerId || nextSpeakerId;

      const constraints = {
        video: cameraId ? { deviceId: { exact: cameraId } } : true,
        audio: micId ? { deviceId: { exact: micId } } : true
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      cameraStreamRef.current = stream;
      localStreamRef.current = stream;
      const activeVideo = joined ? meetingVideoRef.current : previewVideoRef.current;
      if (activeVideo) {
        activeVideo.srcObject = stream;
        activeVideo.play().catch(() => {});
      }
      if (joined) {
        const videoTrack = stream.getVideoTracks()[0];
        const audioTrack = stream.getAudioTracks()[0];
        if (videoTrack) await replaceVideoTrack(videoTrack);
        if (audioTrack) await replaceAudioTrack(audioTrack);
      }
      if (selectedSpeakerId) {
        await applySpeakerSelection(selectedSpeakerId);
      }
      setPreviewActive(true);
      setMicMuted(false);
      setCameraOff(false);
    } catch (error) {
      if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
        setPreviewError('Camera permission denied.');
      } else if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError' || error.message === 'No camera selected' || error.message === 'No microphone selected') {
        setPreviewError(error.message === 'No camera selected' ? 'No camera selected.' : error.message === 'No microphone selected' ? 'No microphone selected.' : 'No camera or microphone found.');
      } else {
        setPreviewError('Unable to access camera or microphone.');
      }
      console.error('Preview failed', error);
    } finally {
      setCameraStarting(false);
    }
  }

  useEffect(() => {
    if (deviceSettingsOpen) {
      enumerateMediaDevices();
      if (!localStreamRef.current) {
        startLocalPreview();
      }
    }
  }, [deviceSettingsOpen]);

  useEffect(() => {
    if (selectedCameraId || selectedMicId) {
      if (deviceSettingsOpen || joined || previewActive) {
        startLocalPreview(true);
      }
    }
  }, [selectedCameraId, selectedMicId]);

  useEffect(() => {
    if (selectedSpeakerId) {
      applySpeakerSelection(selectedSpeakerId);
    }
  }, [selectedSpeakerId]);

  async function replaceVideoTrack(track) {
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
      setSharingScreen(true);
      setScreenSharing(true);
      localStreamRef.current = screenStream;
      if (meetingVideoRef.current) meetingVideoRef.current.srcObject = screenStream;

      const screenTrack = screenStream.getVideoTracks()[0];
      replaceVideoTrack(screenTrack);
      screenTrack.onended = () => stopScreenShare();
      socketRef.current.emit('screen-share', { roomId, sharing: true });
    } catch (error) {
      setErrorMessage('Screen sharing unavailable.');
      console.error('Screen share failed', error);
    } finally {
      setSharingScreen(false);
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
      if (meetingVideoRef.current) meetingVideoRef.current.srcObject = cameraStreamRef.current;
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
        socketRef.current.emit('signal', { roomId,target: userId, signal: { candidate: event.candidate } });
      }
    };

    peer.ontrack = ({ streams: [stream] }) => {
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
  if (peer.signalingState !== "stable") return;

  try {
    const offer = await peer.createOffer();

    await peer.setLocalDescription(offer);

    socketRef.current.emit("signal", {
      roomId,
      target: userId,
      signal: peer.localDescription
    });
  } catch (err) {
    console.error(err);
  }
};
    }

    return peer;
  }

  function showToast(text, type = 'info') {
    setToast({ text, type });
    window.clearTimeout(window.toastTimer);
    window.toastTimer = window.setTimeout(() => {
      setToast({ text: '', type: '' });
    }, 3200);
  }

  function handleFileChange(event) {
    const file = event.target.files[0];
    if (!file || !roomId || !socketRef.current) return;
    if (file.size > 25 * 1024 * 1024) {
      const message = 'Unsupported file: file must be smaller than 25MB.';
      setErrorMessage(message);
      showToast(message, 'error');
      return;
    }

    const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'application/pdf', 'text/plain'];
    if (!allowedTypes.includes(file.type) && !file.type.startsWith('video/') && !file.type.startsWith('audio/')) {
      const message = 'Unsupported file type.';
      setErrorMessage(message);
      showToast(message, 'error');
      return;
    }

    setErrorMessage('');
    setUploadingFile(true);
    const timestamp = new Date().toISOString();
    const reader = new FileReader();
    reader.onload = () => {
      console.log("Selected file:", file);
      console.log("File type:", file.type);
      console.log("Data URL starts with:", reader.result?.substring(0, 80));
      const payload = {
        roomId,
        name: file.name,
        size: file.size,
        type: file.type,
        data: reader.result,
        sender: me?.name || 'Anonymous',
        timestamp
      };
      socketRef.current.emit('file-share', payload);
      setUploadingFile(false);
      setFileList(prev => [...prev, {
        ...payload,
        own: true
      }]);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setActiveTab('files');
      showToast('File shared successfully.', 'success');
    };
    reader.onerror = () => {
      setUploadingFile(false);
      const message = 'File upload failed.';
      setErrorMessage(message);
      showToast(message, 'error');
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
    if (!meetingVideoRef.current || !localStreamRef.current || !joined) return;
    if (meetingVideoRef.current.srcObject !== localStreamRef.current) {
      meetingVideoRef.current.srcObject = localStreamRef.current;
    }
    meetingVideoRef.current.play().catch(() => {});
  }, [joined]);

  useEffect(() => {
    if (activeTab === 'chat' && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, activeTab]);

  return (
    <div className="app-shell">
      {toast.text && (
        <div className={`toast-message ${toast.type}`} role="status" aria-live="polite">
          {toast.text}
        </div>
      )}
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
              {authMode === 'login' ? (authLoading === 'login' ? 'Logging in…' : 'Login') : (authLoading === 'register' ? 'Registering…' : 'Create account')}
            </button>
            {authNotice && (
              <div className="auth-notice">{authNotice}</div>
            )}
          </form>
        </div>
      ) : (
        <div className="room-shell">
          {!joined && (
            <section className="prejoin-shell">
              <div className="prejoin-preview">
                <div className="preview-card">
                  {localStreamRef.current ? (
                    <video ref={previewVideoRef} autoPlay muted playsInline className="preview-video" />
                  ) : (
                    <div className="preview-placeholder">
                      <div className="placeholder-icon">📷</div>
                      <strong>Allow microphone and camera</strong>
                      <p>Enable your devices to preview before joining the meeting.</p>
                    </div>
                  )}

                  <div className="preview-actions">
                    <button type="button" className={`control-button ${micMuted ? 'active-off' : 'active-on'}`} onClick={toggleMic}>
                      {!localStreamRef.current ? '🎤 Start Mic' : (micMuted ? '🎤 Unmute' : '🎤 Mute')}
                    </button>
                    <button type="button" className={`control-button ${cameraOff ? 'active-off' : 'active-on'}`} onClick={toggleCamera}>
                      {!localStreamRef.current ? '📷 Open Camera' : (cameraOff ? '📷 Turn On' : '📷 Turn Off')}
                    </button>
                    <div className="device-settings-wrapper">
                      <button type="button" className="control-button" onClick={() => setDeviceSettingsOpen(true)}>
                        ⚙️ Device Settings
                      </button>
                      {deviceSettingsOpen && (
                        <div className="device-settings-panel">
                          <div className="participants-header">
                            <h3>Device Settings</h3>
                            <button type="button" className="close-panel" onClick={() => setDeviceSettingsOpen(false)}>×</button>
                          </div>
                          <div className="device-settings-list">
                            <label>Camera</label>
                            <select value={selectedCameraId} onChange={e => setSelectedCameraId(e.target.value)}>
                              {availableCameras.length > 0 ? availableCameras.map(camera => (
                                <option key={camera.deviceId} value={camera.deviceId}>{camera.label || `Camera ${camera.deviceId}`}</option>
                              )) : <option value="">No camera found</option>}
                            </select>

                            <label>Microphone</label>
                            <select value={selectedMicId} onChange={e => setSelectedMicId(e.target.value)}>
                              {availableMics.length > 0 ? availableMics.map(mic => (
                                <option key={mic.deviceId} value={mic.deviceId}>{mic.label || `Microphone ${mic.deviceId}`}</option>
                              )) : <option value="">No microphone found</option>}
                            </select>

                            <label>Speaker</label>
                            <select value={selectedSpeakerId} onChange={e => setSelectedSpeakerId(e.target.value)}>
                              {availableSpeakers.length > 0 ? availableSpeakers.map(speaker => (
                                <option key={speaker.deviceId} value={speaker.deviceId}>{speaker.label || `Speaker ${speaker.deviceId}`}</option>
                              )) : <option value="">No speakers found</option>}
                            </select>

                            <button type="button" className="control-button" onClick={() => startLocalPreview(true)}>
                              {previewActive ? 'Refresh Preview' : 'Start Preview'}
                            </button>
                            {previewError && <div className="small-note error-note">{previewError}</div>}
                            {errorMessage && <div className="small-note error-note">{errorMessage}</div>}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="prejoin-info">
                <div className="prejoin-header">
                  <h1>Ready to join?</h1>
                  <p className="prejoin-subtitle">No one else is here yet.</p>
                </div>
                <button type="button" className="join-now-button" onClick={createRoom}>
                  + Create Meeting
                </button>
                <div className="prejoin-details">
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
                <div className="prejoin-details">
                  <label>Your name</label>
                  <div className="prejoin-user-card">
                    <strong>{me?.name || 'You'}</strong>
                  </div>
                </div>
                <button type="button" className="join-now-button" onClick={joinRoom} disabled={!roomId || joiningRoom}>
                  {joiningRoom ? 'Joining...' : 'Join now'}
                </button>
              </div>
            </section>
          )}

          <input
            ref={fileInputRef}
            type="file"
            onChange={handleFileChange}
            className="hidden-file-input"
          />


          <main className="meeting-main">
            {joined && (
              <>
                <div className={`meeting-content ${activeTab === 'whiteboard' ? 'whiteboard-active' : ''} ${activeTab !== 'video' || participantsOpen ? 'drawer-open' : ''}`}>
                  <section className="video-grid">
                    <div className="video-card main-video-card">
                      {localStreamRef.current ? (
                        <>
                          <video ref={meetingVideoRef} autoPlay muted playsInline className="video-box" />
                          {cameraStarting && (
                            <div className="video-overlay">
                              <div>Starting camera…</div>
                            </div>
                          )}
                          {/* <div className="video-label compact video-label-main">
                            <div className="video-name-row">
                              <strong>{me?.name || 'You'}</strong>
                              <span className="participant-tag">(You)</span>
                            </div>
                            <div className="video-status-tags">
                              <span className={`status-pill ${micMuted ? 'status-off' : 'status-on'}`}>
                                {micMuted ? '🎤 Off' : '🎤 On'}
                              </span>
                              <span className={`status-pill ${cameraOff ? 'status-off' : 'status-on'}`}>
                                {cameraOff ? '📷 Off' : '📷 On'}
                              </span>
                            </div>
                          </div> */}
                        </>
                      ) : (
                        <div className="video-placeholder">
                          <div className="placeholder-icon">📷</div>
                          <div className="placeholder-title">No participants yet</div>
                          <div className="placeholder-text">Share the room code and wait for others.</div>
                          {cameraStarting && (
                            <div className="camera-status-note">Starting camera…</div>
                          )}
                        </div>
                      )}
                    </div>

                    {peerStreams.map(peer => {
                      const participant = participants[peer.userId] || {};
                      return (
                        <div key={peer.id} className="video-card peer-video-card">
                          <video
                            autoPlay
                            playsInline
                            className="video-box"
                            ref={video => {
                              if (video && peer.stream) video.srcObject = peer.stream;
                            }}
                          />
                          <div className="video-label peer-label">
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

                  {(activeTab !== 'video' || participantsOpen) && (
                    <aside className={`meeting-drawer ${activeTab !== 'video' || participantsOpen ? 'drawer-open' : ''}`}>
                      {activeTab === 'chat' && (
                        <section className="drawer-panel chat-panel">
                          <div className="drawer-header">
                            <h2>Chat</h2>
                            <button type="button" className="close-panel" onClick={() => setActiveTab('video')}>×</button>
                          </div>
                          <div className="chat-list" ref={chatListRef}>
                            {messages.length === 0 ? (
                              <div className="chat-empty">No messages yet. Start the conversation.</div>
                            ) : (
                              messages.map((message, idx) => {
                                const isOwn = message.sender === (me?.name || 'Anonymous');
                                return (
                                  <div key={idx} className={`chat-message${isOwn ? ' own' : ''}`}>
                                    <div className="chat-message-meta">
                                      <strong>{message.sender}</strong>
                                      <span>{new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                    </div>
                                    <p>{message.text}</p>
                                  </div>
                                );
                              })
                            )}
                            {messages.length > 0 && <div ref={chatEndRef} />}
                          </div>
                          <div className="chat-input-group">
                            <textarea
                              value={chatInput}
                              onChange={e => setChatInput(e.target.value)}
                              onKeyDown={handleChatKeyDown}
                              placeholder={joined ? 'Type a message and press Enter to send' : 'Join the room to chat'}
                              disabled={!joined}
                              rows={4}
                            />
                            <button type="button" onClick={sendMessage} disabled={!joined || !chatInput.trim()}>
                              Send
                            </button>
                          </div>
                        </section>
                      )}

                      {activeTab === 'whiteboard' && (
                        <section className="drawer-panel whiteboard-panel compact">
                          <div className="drawer-header">
                            <h2>Whiteboard</h2>
                            <button type="button" className="close-panel" onClick={() => setActiveTab('video')}>×</button>
                          </div>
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
                            <div className="toolbar-group">
                              <label>Size</label>
                              <input
                                type="range"
                                min="1"
                                max="30"
                                value={eraserSize}
                                onChange={(e) => setEraserSize(Number(e.target.value))}
                              />
                              <span>{eraserSize}px</span>
                            </div>
                            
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
                        <section className="drawer-panel file-panel compact">
                          <div className="drawer-header">
                            <h2>Shared Files</h2>
                            <button type="button" className="close-panel" onClick={() => setActiveTab('video')}>×</button>
                          </div>
                          {uploadingFile && <div className="small-note info-note">Sharing file…</div>}
                          {fileList.length === 0 ? (
                            <div className="empty-file-list">No files have been shared yet.</div>
                          ) : (
                            <ul>
                              {fileList.map((file, idx) => {
                                const isImage = file.type?.startsWith('image/');
                                const isPdf = file.type === 'application/pdf' || file.name?.toLowerCase().endsWith('.pdf');
                                const isDocx =
                                  file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
                                  file.name?.toLowerCase().endsWith('.docx') ||
                                  file.type === 'application/msword' ||
                                  file.name?.toLowerCase().endsWith('.doc');

                                const icon = isImage ? '📷' : isPdf ? '📄' : isDocx ? '📝' : '📎';

                                return (
                                  <li key={idx}>
                                    <div className="file-main">
                                      <div className="file-name-row">
                                        <span className="file-name-icon">{icon}</span>
                                        <span className="file-name">{file.name}</span>
                                      </div>

                                      <div className="file-actions" aria-label={`Actions for ${file.name}`}>
                                        {isImage && (
                                          <>
                                            {/* <a
                                              className="file-action-link"
                                              href={file.data}
                                              target="_blank"
                                              rel="noreferrer"
                                            >
                                              👁 Preview
                                            </a> */}
                                            <a
                                              className="file-action-link"
                                              href={file.data}
                                              download={file.name}
                                            >
                                              ⬇ Download
                                            </a>
                                          </>
                                        )}

                                        {isPdf && (
                                          <a
                                            className="file-action-link"
                                            href={file.data}
                                            download={file.name}
                                          >
                                            ⬇ Download
                                          </a>
                                        )}

                                        {isDocx && !isPdf && (
                                          <a
                                            className="file-action-link"
                                            href={file.data}
                                            download={file.name}
                                          >
                                            ⬇ Download
                                          </a>
                                        )}

                                        {!isImage && !isPdf && !isDocx && (
                                          <a
                                            className="file-action-link"
                                            href={file.data}
                                            download={file.name}
                                          >
                                            ⬇ Download
                                          </a>
                                        )}
                                      </div>
                                    </div>

                                    <div className="file-meta">{Math.round(file.size / 1024)} KB • {file.sender} • {new Date(file.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </section>
                      )}

                      {participantsOpen && (
                        <section className="drawer-panel participants-panel drawer-participants">
                          <div className="drawer-header">
                            <h3>Participants</h3>
                            <button type="button" className="close-panel" onClick={toggleParticipantsPanel}>×</button>
                          </div>
                          <ul>
                            {Object.entries(participants).map(([id, participant]) => (
                              <li key={id} className="participant-item">
                                <div className="participant-summary">
                                  <strong>{participant.name || 'Guest'}</strong>
                                  {participant.isLocal && <span className="participant-tag">(You)</span>}
                                </div>
                                <div className="participant-status">
                                  <span className={`status-icon ${participant.micMuted ? 'status-off' : 'status-on'}`} title={participant.micMuted ? 'Mic muted' : 'Mic on'}>🎤</span>
                                  <span className={`status-icon ${participant.cameraOff ? 'status-off' : 'status-on'}`} title={participant.cameraOff ? 'Camera off' : 'Camera on'}>📷</span>
                                  {participant.screenSharing && <span className="status-icon status-on" title="Screen sharing">🖥️</span>}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}
                    </aside>
                  )}
                </div>

                <div className="meeting-toolbar fixed-toolbar">
                  <div className="meeting-actions">
                    <button type="button" className={`control-button ${micMuted ? 'active-off' : 'active-on'}`} onClick={toggleMic} aria-label={micMuted ? 'Unmute' : 'Mute'} data-tooltip={micMuted ? 'Unmute' : 'Mute'}>
                      🎤
                    </button>
                    <button type="button" className={`control-button ${cameraOff ? 'active-off' : 'active-on'}`} onClick={toggleCamera} aria-label={cameraOff ? 'Turn camera on' : 'Turn camera off'} data-tooltip={cameraOff ? 'Turn camera on' : 'Turn camera off'}>
                      📷
                    </button>
                    <button type="button" className={`control-button ${screenSharing ? 'active-on' : ''}`} onClick={toggleScreenShare} disabled={!joined} aria-label={screenSharing ? 'Stop sharing' : 'Share screen'} data-tooltip={screenSharing ? 'Stop sharing' : 'Share screen'}>
                      🖥️
                    </button>
                    <button type="button" className={`control-button ${activeTab === 'whiteboard' ? 'active-on' : ''}`} onClick={toggleWhiteboard} aria-label="Whiteboard" data-tooltip="Whiteboard">
                      📝
                    </button>
                    <button type="button" className={`control-button ${activeTab === 'chat' ? 'active-on' : ''}`} onClick={toggleChat} aria-label="Chat" data-tooltip="Chat">
                      💬
                    </button>
                    <button type="button" className={`control-button ${participantsOpen ? 'active-on' : ''}`} onClick={toggleParticipantsPanel} aria-label="Participants" data-tooltip="Participants">
                      👥
                    </button>
                    <button
                      type="button"
                      className="control-button"
                      onClick={() => {
                        setActiveTab('files');
                        fileInputRef.current?.click();
                      }}
                      disabled={!joined || uploadingFile}
                      aria-label="Files"
                      data-tooltip="Files"
                    >
                      {uploadingFile ? '⏳' : '📁'}
                    </button>
                    <button type="button" className="control-button end-meeting" onClick={endMeeting} aria-label="End meeting" data-tooltip="End meeting">
                      🔴
                    </button>
                  </div>
                  <div className="more-actions">
                    {/* <button type="button" className="more-button" onClick={toggleMoreMenu}>
                      ⋮
                    </button> */}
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
              </>
            )}
          </main>
        </div>
      )}
    </div>
  );
}

export default App;
