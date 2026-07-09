export function createICEQueue() {
  const pending = new Map(); // userId -> RTCIceCandidate[]

  function queue(userId, candidate) {
    const list = pending.get(userId) || [];
    list.push(candidate);
    pending.set(userId, list);
  }

  async function flush({ userId, peer, logger = console }) {
    if (!peer) return;
    const queue = pending.get(userId) || [];
    pending.delete(userId);

    for (const candidate of queue) {
      try {
        await peer.addIceCandidate(candidate);
      } catch (e) {
        logger.error('ICEQueue.flush addIceCandidate failed', e);
      }
    }
  }

  function clear(userId) {
    pending.delete(userId);
  }

  function clearAll() {
    pending.clear();
  }

  return { queue, flush, clear, clearAll };
}

