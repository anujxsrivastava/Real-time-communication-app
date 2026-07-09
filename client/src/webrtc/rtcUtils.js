export function stableStringify(obj) {
  try {
    return JSON.stringify(obj, Object.keys(obj).sort());
  } catch {
    return JSON.stringify(obj);
  }
}

export function shouldIgnoreCandidate({ peer, signal }) {
  // If remote description isn't set yet, we’ll queue in peerManager.
  // This helper exists for clarity/consistency.
  if (signal?.candidate) {
    return !peer.remoteDescription;
  }
  return false;
}

export function setRemoteDescriptionSafe(peer, description) {
  return peer.setRemoteDescription(description);
}

export function createNegotiationState() {
  return {
    makingOffer: false,
  };
}

/**
 * Perfect Negotiation glare handling condition.
 *
 * Reference: https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Perfect_negotiation
 */
export function needsToIgnoreOffer({ peer, polite, makingOffer, offerCollision, signalType }) {
  // If we are impolite and there’s an offer collision, ignore the incoming offer.
  // Also ignore if we're not polite during a collision.
  if (signalType !== 'offer') return false;
  return offerCollision && !polite;
}

export function offerCollision({ peer, makingOffer }) {
  return peer.signalingState !== 'stable' || makingOffer;
}

