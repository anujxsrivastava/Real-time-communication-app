const express = require('express');
const http = require('http');
const https = require('https');
const fs = require('fs');
const socketIo = require('socket.io');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const dotenv = require('dotenv');
const db = require('./db');

dotenv.config();

const app = express();
const useHttps = process.env.SSL_KEY_PATH && process.env.SSL_CERT_PATH;
const server = useHttps
  ? https.createServer({
      key: fs.readFileSync(process.env.SSL_KEY_PATH),
      cert: fs.readFileSync(process.env.SSL_CERT_PATH)
    }, app)
  : http.createServer(app);
const CLIENT_URL = process.env.CLIENT_URL || "http://localhost:5173";

const io = new socketIo.Server(server, {
  cors: {
    origin: CLIENT_URL,
    methods: ["GET", "POST"],
    credentials: true
  }
});

app.use(cors({
  origin: CLIENT_URL,
  credentials: true
}));
app.use(express.json());

app.get('/', (req, res) => {
  res.send('RTC server is running');
});

const JWT_SECRET = process.env.JWT_SECRET || 'secretkey';
const rooms = new Map();
const socketUsers = new Map();

function generateToken(user) {
  return jwt.sign({ id: user.id, email: user.email, name: user.name }, JWT_SECRET, {
    expiresIn: '8h'
  });
}

function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).json({ message: 'Missing token' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ message: 'Invalid token' });
    req.user = user;
    next();
  });
}

app.post('/register', async (req, res) => {
  const { email, password, name } = req.body;
  if (!email || !password || !name) {
    return res.status(400).json({ message: 'Name, email and password are required' });
  }

  if (db.findUserByEmail(email)) {
    return res.status(409).json({ message: 'Email already registered' });
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const user = { id: Date.now().toString(), email, password: hashedPassword, name };

  try {
    db.createUser(user);
  } catch (error) {
    return res.status(500).json({ message: 'Database error' });
  }

  return res.status(201).json({ token: generateToken(user), user: { id: user.id, email, name } });
});

app.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password are required' });
  }

  const user = db.findUserByEmail(email);
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ message: 'Invalid email or password' });
  }

  return res.json({ token: generateToken(user), user: { id: user.id, email: user.email, name: user.name } });
});

app.get('/me', authenticateToken, (req, res) => {
  const user = db.findUserById(req.user.id);
  if (!user) return res.status(404).json({ message: 'User not found' });
  return res.json(user);
});

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error('Authentication error'));
  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) return next(new Error('Authentication error'));
    socket.user = decoded;
    next();
  });
});

io.on('connection', socket => {
  socketUsers.set(socket.id, socket.user.name || socket.user.email);

  socket.on('join-room', ({ roomId }) => {
    socket.join(roomId);
    if (!rooms.has(roomId)) {
      rooms.set(roomId, new Set());
    }

    const existingPeers = [...rooms.get(roomId)].map(id => ({
      userId: id,
      name: socketUsers.get(id) || 'Guest'
    }));
    socket.emit('existing-peers', { peers: existingPeers });

    rooms.get(roomId).add(socket.id);

    socket.to(roomId).emit('user-joined', {
      userId: socket.id,
      name: socket.user.name || socket.user.email
    });
  });

  socket.on('signal', ({ roomId, target, signal }) => {
    if (target) {
      socket.to(target).emit('signal', { userId: socket.id, signal });
      return;
    }
    socket.to(roomId).emit('signal', { userId: socket.id, signal });
  });

  socket.on('screen-share', ({ roomId, sharing }) => {
    socket.to(roomId).emit('screen-share', { userId: socket.id, sharing });
  });

  socket.on('participant-state', ({ roomId, state }) => {
    if (roomId) {
      socket.to(roomId).emit('participant-state', { userId: socket.id, state });
    }
  });

  socket.on('chat-message', message => {
    if (message.roomId) {
      socket.to(message.roomId).emit('chat-message', message);
    }
  });

  socket.on('whiteboard-action', action => {
    if (action.roomId) {
      socket.to(action.roomId).emit('whiteboard-action', action);
    }
  });

  socket.on('file-share', payload => {
    socket.to(payload.roomId).emit('file-shared', payload);
  });

  socket.on('leave-room', ({ roomId }) => {
    if (!roomId) return;
    socket.leave(roomId);
    if (rooms.has(roomId)) {
      rooms.get(roomId).delete(socket.id);
      socket.to(roomId).emit('user-left', { userId: socket.id });
      if (rooms.get(roomId).size === 0) {
        rooms.delete(roomId);
      }
    }
  });

  socket.on('disconnecting', () => {
    socket.rooms.forEach(roomId => {
      if (rooms.has(roomId)) {
        rooms.get(roomId).delete(socket.id);
        socket.to(roomId).emit('user-left', { userId: socket.id });
      }
    });
    socketUsers.delete(socket.id);
  });
});

if (require.main === module) {
  server.listen(process.env.PORT || 4000, () => {
    console.log(`Server listening on port ${process.env.PORT || 4000}`);
  });
}

// Importing the server allows the integration suite to bind an ephemeral port.
module.exports = { app, server, io };
