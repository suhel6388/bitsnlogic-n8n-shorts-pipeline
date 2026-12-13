/**
 * Next Free Publish Date Scheduler (Workflow 3 - Node 12)
 *
 * Finds the next free calendar date >= notBefore (and >= today in target timezone)
 * at postTime (default "00:00" local), avoiding dates already reserved in `posted` or `runs`.
 */

function parseOffsetToMinutes(offsetStr) {
  const match = String(offsetStr || '+00:00').match(/^([+-])(\d{2}):(\d{2})$/);
  if (!match) throw new Error(`Invalid timezoneOffset: ${offsetStr}`);
  const sign = match[1] === '-' ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3]));
}

function getLocalDateString(date, offsetMinutes) {
  const shifted = new Date(date.getTime() + offsetMinutes * 60_000);
  return shifted.toISOString().slice(0, 10);
}

function addDaysYmd(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function extractOccupiedDate(entry, offsetMinutes) {
  if (!entry) return null;
  if (typeof entry === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(entry)) return entry;
    const parsed = new Date(entry);
    return Number.isNaN(parsed.getTime()) ? null : getLocalDateString(parsed, offsetMinutes);
  }
  if (entry.scheduled_local_date && /^\d{4}-\d{2}-\d{2}$/.test(entry.scheduled_local_date)) {
    return entry.scheduled_local_date;
  }
  const ts = entry.published_at || entry.scheduled_publish_at || entry.publishAt;
  if (!ts) return null;
  const parsed = new Date(ts);
  return Number.isNaN(parsed.getTime()) ? null : getLocalDateString(parsed, offsetMinutes);
}

export function computeNextFreePublishSlot(options = {}) {
  const timezoneOffset = options.timezoneOffset || '+05:30';
  const offsetMinutes = parseOffsetToMinutes(timezoneOffset);
  const postTime = options.postTime || '00:00';
  const [hourStr, minStr] = postTime.split(':');
  const postHour = Number(hourStr ?? 0);
  const postMinute = Number(minStr ?? 0);

  const now = options.now ? new Date(options.now) : new Date();
  const todayLocal = getLocalDateString(now, offsetMinutes);
  // If today's 00:00 has already passed (which is always true after 00:00), earliest eligible today/tomorrow:
  const currentLocalTs = new Date(now.getTime() + offsetMinutes * 60_000);
  const passedTodaySlot =
    currentLocalTs.getUTCHours() > postHour ||
    (currentLocalTs.getUTCHours() === postHour && currentLocalTs.getUTCMinutes() >= postMinute);
  const earliestFromNow = passedTodaySlot ? addDaysYmd(todayLocal, 1) : todayLocal;

  const notBefore = options.notBefore && /^\d{4}-\d{2}-\d{2}$/.test(options.notBefore)
    ? options.notBefore
    : earliestFromNow;

  let candidateDate = notBefore > earliestFromNow ? notBefore : earliestFromNow;

  const occupied = new Set();
  for (const item of [...(options.posted || []), ...(options.scheduledRuns || [])]) {
    const d = extractOccupiedDate(item, offsetMinutes);
    if (d) occupied.add(d);
  }

  let guard = 0;
  while (occupied.has(candidateDate) && guard < 3650) {
    candidateDate = addDaysYmd(candidateDate, 1);
    guard += 1;
  }

  const hh = String(postHour).padStart(2, '0');
  const mm = String(postMinute).padStart(2, '0');
  const localPublishAt = `${candidateDate}T${hh}:${mm}:00${timezoneOffset}`;
  const publishAtUtc = new Date(localPublishAt).toISOString();

  return {
    scheduledLocalDate: candidateDate,
    localPublishAt,
    publishAtUtc,
    postTime: `${hh}:${mm}`,
    timezoneOffset,
  };
}
