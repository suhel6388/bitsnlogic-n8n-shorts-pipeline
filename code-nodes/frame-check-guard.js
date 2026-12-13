/**
 * Frame Check QA Guard (Workflow 2 - Node 8)
 *
 * Evaluates Vision LLM inspection of the contact sheet and enforces max 2 fix rounds.
 */

import { parseJsonSafe } from './fact-check-guard.js';

export function extractVisionPayload(visionResponse) {
  if (visionResponse && Array.isArray(visionResponse.candidates)) {
    const text = visionResponse.candidates?.[0]?.content?.parts?.[0]?.text;
    if (text !== undefined) return parseJsonSafe(text);
  }
  return parseJsonSafe(visionResponse);
}

export function evaluateFrameCheck(visionRaw, currentFixRound = 0, maxFixRounds = 2) {
  const parsed = extractVisionPayload(visionRaw);
  const fixRound = Math.max(0, Number(currentFixRound) || 0);
  const flaggedFrames = Array.isArray(parsed.flagged_frames)
    ? parsed.flagged_frames
    : Array.isArray(parsed.flaggedFrames)
      ? parsed.flaggedFrames
      : [];

  const hasBrokenFrames =
    Boolean(parsed.broken_frames) ||
    Boolean(parsed.hasBrokenFrames) ||
    flaggedFrames.length > 0 ||
    parsed.passed === false;

  const canFix = fixRound < maxFixRounds;
  const needsFix = hasBrokenFrames && canFix;

  const frameFeedback =
    parsed.feedback ||
    parsed.summary ||
    (flaggedFrames.length > 0
      ? `Fix frames: ${flaggedFrames.map((f) => (typeof f === 'string' ? f : f.reason || JSON.stringify(f))).join('; ')}`
      : null);

  return {
    passed: !hasBrokenFrames,
    hasBrokenFrames,
    needsFix,
    fixRound,
    nextFixRound: needsFix ? fixRound + 1 : fixRound,
    maxFixRoundsReached: hasBrokenFrames && !canFix,
    flaggedFrames,
    frameFeedback,
  };
}
