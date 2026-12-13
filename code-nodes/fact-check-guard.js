/**
 * Fact-Check Loop Guard (Workflow 1 - Node 5)
 *
 * Parses Fact-Check LLM output and enforces a hard cap of 2 rewrites.
 */

export function parseJsonSafe(raw) {
  if (raw && typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return {};
  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    return { rawText: raw, parseError: true };
  }
}

export function evaluateFactCheck(factCheckRaw, currentRewriteCount = 0, maxRewrites = 2) {
  const parsed = parseJsonSafe(factCheckRaw);
  const rewriteCount = Math.max(0, Number(currentRewriteCount) || 0);
  const majorIssues = Array.isArray(parsed.major_issues) ? parsed.major_issues : [];
  const hasMajorFlag =
    Boolean(parsed.major_flag) ||
    Boolean(parsed.hasMajorFlag) ||
    majorIssues.length > 0 ||
    parsed.passed === false;

  const canRewrite = rewriteCount < maxRewrites;
  const needsRewrite = hasMajorFlag && canRewrite;

  const feedback =
    parsed.feedback ||
    (majorIssues.length > 0
      ? majorIssues.map((issue) => (typeof issue === 'string' ? issue : JSON.stringify(issue))).join('; ')
      : null);

  return {
    passed: !hasMajorFlag,
    hasMajorFlag,
    needsRewrite,
    rewriteCount,
    nextRewriteCount: needsRewrite ? rewriteCount + 1 : rewriteCount,
    maxRewritesReached: hasMajorFlag && !canRewrite,
    claimsChecked: Number(parsed.claims_checked ?? parsed.claimsChecked ?? 0),
    feedback,
    majorIssues,
  };
}
