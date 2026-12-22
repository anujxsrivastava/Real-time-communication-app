import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createICEQueue} from '../src/webrtc/ICEQueue.js';
import {needsToIgnoreOffer, offerCollision, shouldIgnoreCandidate} from '../src/webrtc/rtcUtils.js';

test('ICE queue flushes in order, isolates peers and continues after rejection', async () => {
  const queue = createICEQueue();
  const received = [], errors = [];
  queue.queue('a', 'first'); queue.queue('a', 'bad'); queue.queue('a', 'last'); queue.queue('b', 'other');
  const peer = {async addIceCandidate(c) { if (c === 'bad') throw Error('invalid'); received.push(c); }};
  await queue.flush({userId:'a', peer, logger:{error(...args) {errors.push(args);}}});
  assert.deepEqual(received, ['first', 'last']);
  assert.equal(errors.length, 1);
  await queue.flush({userId:'a', peer});
  await queue.flush({userId:'b', peer});
  assert.deepEqual(received, ['first', 'last', 'other']);
  queue.queue('a', 'discard'); queue.clearAll();
  await queue.flush({userId:'a', peer});
  assert.equal(received.length, 3);
});
test('negotiation glare and remote-description guards', () => {
  const peer = {signalingState:'have-local-offer', remoteDescription:null};
  assert.equal(offerCollision({peer, makingOffer:false}), true);
  assert.equal(needsToIgnoreOffer({peer, polite:false, makingOffer:false, offerCollision:true, signalType:'offer'}), true);
  assert.equal(needsToIgnoreOffer({peer, polite:true, makingOffer:false, offerCollision:true, signalType:'offer'}), false);
  assert.equal(shouldIgnoreCandidate({peer, signal:{candidate:'ice'}}), true);
  peer.remoteDescription = {};
  assert.equal(shouldIgnoreCandidate({peer, signal:{candidate:'ice'}}), false);
});

import {createPerfectNegotiation} from '../src/webrtc/PerfectNegotiation.js';
import {attachSignalHandler, emitSignal} from '../src/webrtc/signaling.js';

test('peer negotiation sends an offer and handles glare with the expected role', async (t) => {
  const original = globalThis.RTCSessionDescription;
  globalThis.RTCSessionDescription = class { constructor(signal) { Object.assign(this, signal); } };
  t.after(() => {
    if (original === undefined) delete globalThis.RTCSessionDescription;
    else globalThis.RTCSessionDescription = original;
  });
  const emitted = [], remote = [], errors = [];
  const peer = {
    signalingState: 'stable',
    async createOffer() { return {type: 'offer', sdp: 'synthetic-offer'}; },
    async setLocalDescription(offer) { this.localDescription = offer; this.signalingState = 'have-local-offer'; },
    async setRemoteDescription(description) { remote.push(description.type); }
  };
  const options = {peer, socket:{}, roomId:'ci-room', targetUserId:'ci-peer',
    emitSignal: value => emitted.push(value), logger:{error: (...args) => errors.push(args)}};
  const impolite = createPerfectNegotiation({...options, polite:false});
  await impolite.maybeMakeOffer();
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].target, 'ci-peer');
  assert.equal(emitted[0].signal.sdp, 'synthetic-offer');
  assert.equal(impolite.negotiation.makingOffer, false);
  assert.deepEqual(await impolite.handleOffer({signal:{type:'offer'}}), {ignored:true});
  assert.deepEqual(remote, []);
  await impolite.maybeMakeOffer(); // unstable: do not emit a second offer
  assert.equal(emitted.length, 1);
  const polite = createPerfectNegotiation({...options, polite:true});
  assert.deepEqual(await polite.handleOffer({signal:{type:'offer'}}), {ignored:false});
  await polite.handleAnswer({signal:{type:'answer'}});
  assert.deepEqual(remote, ['offer','answer']);
  peer.signalingState = 'stable';
  peer.createOffer = async () => { throw Error('synthetic failure'); };
  await polite.maybeMakeOffer();
  assert.equal(polite.negotiation.makingOffer, false);
  assert.equal(errors.length, 1);
});

test('signaling forwards and detaches handlers while preserving the room and target', () => {
  const handlers = new Map(), messages = [], received = [];
  const socket = {
    on(name, cb) { handlers.set(name, cb); },
    off(name, cb) { assert.equal(handlers.get(name), cb); handlers.delete(name); },
    emit(name, payload) { messages.push([name, payload]); },
  };
  const detach = attachSignalHandler({socket, roomId:'ci-room', onSignal:(...args) => received.push(args)});
  handlers.get('signal')({userId:'peer-a', signal:{type:'offer'}});
  assert.deepEqual(received, [['peer-a', {type:'offer'}]]);
  emitSignal({socket, roomId:'ci-room', target:'peer-a', signal:{type:'answer'}});
  assert.deepEqual(messages, [['signal', {roomId:'ci-room', target:'peer-a', signal:{type:'answer'}}]]);
  detach();
  assert.equal(handlers.size, 0);
  assert.throws(() => attachSignalHandler({roomId:'ci-room', onSignal() {}}), /socket is required/);
});
