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
