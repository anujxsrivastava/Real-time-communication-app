const {test} = require('node:test');
const assert = require('node:assert/strict');
const {once} = require('node:events');

// Hard-code isolation before importing anything that opens the database.
process.env.RTC_DB_PATH = ':memory:';
process.env.JWT_SECRET = 'synthetic-ci-only-key-not-for-deployment';
delete process.env.SSL_KEY_PATH;
delete process.env.SSL_CERT_PATH;
const {server, io} = require('../index');
const db = require('../db');
const {io: connect} = require('../../client/node_modules/socket.io-client');

function nextEvent(socket, name) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(name, onEvent);
      reject(new Error('Timed out waiting for ' + name));
    }, 4000);
    function onEvent(value) { clearTimeout(timeout); resolve(value); }
    socket.once(name, onEvent);
  });
}

test('registration, login and authenticated room signaling against an isolated server', {timeout: 20000}, async (t) => {
  const sockets = [];
  t.after(async () => {
    for (const socket of sockets) socket.disconnect();
    await new Promise(resolve => io.close(resolve));
    db.close();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  async function post(path, body) {
    return fetch(base + path, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});
  }
  assert.equal((await fetch(base + '/me')).status, 401);
  assert.equal((await post('/register', {})).status, 400);
  const a = {name:'CI Alice', email:'alice@example.invalid', password:'synthetic-password-a'};
  const b = {name:'CI Bob', email:'bob@example.invalid', password:'synthetic-password-b'};
  const registered = await post('/register', a);
  assert.equal(registered.status, 201);
  const alice = await registered.json();
  assert.equal(alice.user.email, a.email);
  assert.equal('password' in alice.user, false);
  assert.equal((await post('/register', a)).status, 409);
  assert.equal((await post('/login', {...a, password:'wrong'})).status, 401);
  const loggedIn = await post('/login', a);
  assert.equal(loggedIn.status, 200);
  const token = (await loggedIn.json()).token;
  const me = await fetch(base + '/me', {headers:{Authorization:'Bearer ' + token}});
  assert.equal(me.status, 200);
  assert.deepEqual(await me.json(), {id:alice.user.id,name:a.name,email:a.email});
  assert.equal((await fetch(base + '/me', {headers:{Authorization:'Bearer invalid'}})).status, 403);
  const bobResponse = await post('/register', b);
  assert.equal(bobResponse.status, 201);
  const bob = await bobResponse.json();
  const socketOptions = {transports:['websocket'], reconnection:false, autoConnect:false};
  const unauthenticated = connect(base, socketOptions); sockets.push(unauthenticated);
  let rejected = nextEvent(unauthenticated, 'connect_error');
  unauthenticated.connect();
  assert.match((await rejected).message, /Authentication error/);
  const first = connect(base, {...socketOptions, auth:{token}});
  const second = connect(base, {...socketOptions, auth:{token:bob.token}});
  sockets.push(first, second);
  const firstConnected = nextEvent(first, 'connect');
  first.connect();
  await firstConnected;
  const firstPeers = nextEvent(first, 'existing-peers');
  first.emit('join-room', {roomId:'ci-room'});
  assert.deepEqual((await firstPeers).peers, []);
  const secondConnected = nextEvent(second, 'connect');
  second.connect();
  await secondConnected;
  const secondPeers = nextEvent(second, 'existing-peers');
  const joined = nextEvent(first, 'user-joined');
  second.emit('join-room', {roomId:'ci-room'});
  assert.deepEqual((await secondPeers).peers, [{userId:first.id,name:a.name}]);
  assert.deepEqual(await joined, {userId:second.id,name:b.name});
  const signal = {type:'offer', sdp:'synthetic-offer'};
  const incoming = nextEvent(second, 'signal');
  first.emit('signal', {roomId:'ci-room', target:second.id, signal});
  assert.deepEqual(await incoming, {userId:first.id,signal});
  const left = nextEvent(first, 'user-left');
  second.emit('leave-room', {roomId:'ci-room'});
  assert.deepEqual(await left, {userId:second.id});
});
