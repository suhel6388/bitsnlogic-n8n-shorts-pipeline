/**
 * Outlier Math for Bitsnlogic Research (Workflow 1)
 *
 * Parses YouTube ISO-8601 durations, filters Shorts (<= 180s, max 30 per channel),
 * computes each channel's normal median & average views, and keeps outliers
 * with views >= 3x channel normal.
 */

export function parseIsoDurationToSeconds(iso) {
  if (typeof iso !== 'string') return 0;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return 0;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  return hours * 3600 + minutes * 60 + seconds;
}

export function computeMedian(values) {
  if (!Array.isArray(values) || values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function computeMean(values) {
  if (!Array.isArray(values) || values.length === 0) return 0;
  const sum = values.reduce((acc, n) => acc + n, 0);
  return sum / values.length;
}

export function findOutliers(videos, options = {}) {
  const maxDurationSec = options.maxDurationSec ?? 180;
  const maxPerChannel = options.maxPerChannel ?? 30;
  const outlierThreshold = options.outlierThreshold ?? 3;
  const minNormalViews = options.minNormalViews ?? 0;

  // Group normalized Shorts by channel
  const byChannel = new Map();
  for (const video of videos) {
    const durationSec =
      typeof video.durationSec === 'number'
        ? video.durationSec
        : parseIsoDurationToSeconds(video.durationIso || video.contentDetails?.duration);

    if (durationSec <= 0 || durationSec > maxDurationSec) continue;

    const channelId = video.channelId || video.snippet?.channelId;
    if (!channelId) continue;

    const views = Number(video.views ?? video.statistics?.viewCount ?? 0);
    const publishedAt = video.publishedAt || video.snippet?.publishedAt || '';

    const normalized = {
      videoId: video.videoId || video.id,
      title: video.title || video.snippet?.title || '',
      description: video.description || video.snippet?.description || '',
      channelId,
      channelTitle: video.channelTitle || video.snippet?.channelTitle || '',
      query: video.query || '',
      durationSec,
      views,
      publishedAt,
    };

    if (!byChannel.has(channelId)) byChannel.set(channelId, []);
    byChannel.get(channelId).push(normalized);
  }

  const outliers = [];
  const channelStats = [];

  for (const [channelId, channelVideos] of byChannel.entries()) {
    // Keep only the 30 most recent Shorts per channel
    const recent = [...channelVideos]
      .sort((a, b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0))
      .slice(0, maxPerChannel);

    const viewCounts = recent.map((v) => v.views);
    const medianViews = computeMedian(viewCounts);
    const averageViews = computeMean(viewCounts);
    const normalViews = medianViews > 0 ? medianViews : averageViews;

    channelStats.push({
      channelId,
      shortsCount: recent.length,
      medianViews: Math.round(medianViews),
      averageViews: Math.round(averageViews),
      normalViews: Math.round(normalViews),
    });

    if (normalViews <= 0 || normalViews < minNormalViews) continue;

    for (const short of recent) {
      const multiplier = short.views / normalViews;
      if (multiplier >= outlierThreshold) {
        outliers.push({
          ...short,
          channelMedianViews: Math.round(medianViews),
          channelAverageViews: Math.round(averageViews),
          channelNormalViews: Math.round(normalViews),
          multiplier: Number(multiplier.toFixed(2)),
        });
      }
    }
  }

  outliers.sort((a, b) => b.multiplier - a.multiplier || b.views - a.views);

  return {
    outliers,
    channelStats,
    totalChannelsEvaluated: channelStats.length,
    totalOutliers: outliers.length,
  };
}

// --- n8n Code Node Entrypoint Snippet ---
export function runN8nCodeNode(items) {
  const videos = items.map((item) => item.json);
  const result = findOutliers(videos);
  return [{ json: result }];
}
