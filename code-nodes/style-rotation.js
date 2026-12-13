/**
 * Style Rotation & Episode ID Allocation (Workflow 1 - Node 6)
 *
 * Rotates deterministically through ["box-world", "box-world neon", "box-world chapters"]
 * based on total run count and formats episode IDs as eNN (e01, e02, ...).
 */

export const DEFAULT_STYLES = ['box-world', 'box-world neon', 'box-world chapters'];

export function selectStyleAndEpisode(runCount, options = {}) {
  const styles = Array.isArray(options.styles) && options.styles.length > 0
    ? options.styles
    : DEFAULT_STYLES;

  const safePriorCount = Math.max(0, Number.isFinite(Number(runCount)) ? Math.trunc(Number(runCount)) : 0);
  const nextRunNumber = safePriorCount + 1;
  const styleIndex = safePriorCount % styles.length;
  const style = styles[styleIndex];
  const episodeId = `e${String(nextRunNumber).padStart(2, '0')}`;

  const now = options.now ? new Date(options.now) : new Date();
  const ymd = now.toISOString().slice(0, 10).replace(/-/g, '');
  const runId = `run_${ymd}_${episodeId}`;

  return {
    runId,
    runNumber: nextRunNumber,
    episodeId,
    style,
    styleIndex,
  };
}
