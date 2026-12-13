/**
 * 3-Day Analytics Evaluator (Workflow 4 - Node 14)
 *
 * Finds videos in `posted` where now - published_at >= 3 days and evaluated = false.
 * Compares views against the average of the last 10 evaluated videos:
 * - Hit: views >= 3.0x baseline -> trigger 3 new hooks + remix topic
 * - Flop: views <= 0.5x baseline -> extract 1 concrete rule to lessons
 * - Normal: between 0.5x and 3.0x
 */

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

export function findEligibleVideosForEval(postedVideos, now = new Date()) {
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  return (postedVideos || []).filter((video) => {
    if (video.evaluated) return false;
    const pubMs = Date.parse(video.published_at || '');
    if (Number.isNaN(pubMs)) return false;
    return nowMs - pubMs >= THREE_DAYS_MS;
  });
}

export function computeLast10BaselineViews(postedVideos) {
  const evaluated = (postedVideos || [])
    .filter((v) => v.evaluated && v.metrics && typeof v.metrics.views === 'number')
    .sort((a, b) => Date.parse(b.published_at || 0) - Date.parse(a.published_at || 0))
    .slice(0, 10);

  if (evaluated.length === 0) {
    return { baselineAvgViews: 0, sampleSize: 0 };
  }

  const total = evaluated.reduce((sum, v) => sum + Number(v.metrics.views || 0), 0);
  return {
    baselineAvgViews: Number((total / evaluated.length).toFixed(2)),
    sampleSize: evaluated.length,
  };
}

export function classifyVideoPerformance(videoMetrics, baselineAvgViews) {
  const views = Number(videoMetrics?.views ?? 0);
  const likes = Number(videoMetrics?.likes ?? 0);
  const shares = Number(videoMetrics?.shares ?? 0);
  const subscribersGained = Number(videoMetrics?.subscribers_gained ?? videoMetrics?.subscribersGained ?? 0);

  if (!baselineAvgViews || baselineAvgViews <= 0) {
    return {
      performanceTier: 'normal',
      ratio: 1,
      baselineAvgViews: views,
      views,
      likes,
      shares,
      subscribersGained,
      action: 'none',
    };
  }

  const ratio = Number((views / baselineAvgViews).toFixed(2));
  let performanceTier = 'normal';
  let action = 'none';

  if (ratio >= 3) {
    performanceTier = 'hit';
    action = 'generate_hooks_and_remix';
  } else if (ratio <= 0.5) {
    performanceTier = 'flop';
    action = 'extract_lesson';
  }

  return {
    performanceTier,
    ratio,
    baselineAvgViews,
    views,
    likes,
    shares,
    subscribersGained,
    action,
  };
}
