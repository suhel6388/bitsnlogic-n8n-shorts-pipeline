import test from 'node:test';
import assert from 'node:assert/strict';

import { parseIsoDurationToSeconds, findOutliers } from '../code-nodes/outlier-math.js';
import { selectStyleAndEpisode } from '../code-nodes/style-rotation.js';
import { evaluateFactCheck } from '../code-nodes/fact-check-guard.js';
import { evaluateFrameCheck } from '../code-nodes/frame-check-guard.js';
import { computeNextFreePublishSlot } from '../code-nodes/schedule-publish-date.js';
import {
  containsAgentKeyword,
  filterUnrepliedComments,
  finalizeReplyText,
} from '../code-nodes/comment-filter-and-voice.js';
import {
  findEligibleVideosForEval,
  computeLast10BaselineViews,
  classifyVideoPerformance,
} from '../code-nodes/analytics-hit-flop.js';

test('parseIsoDurationToSeconds parses YouTube ISO durations', () => {
  assert.equal(parseIsoDurationToSeconds('PT55S'), 55);
  assert.equal(parseIsoDurationToSeconds('PT1M30S'), 90);
  assert.equal(parseIsoDurationToSeconds('PT3M'), 180);
  assert.equal(parseIsoDurationToSeconds('PT1H2M5S'), 3725);
  assert.equal(parseIsoDurationToSeconds('invalid'), 0);
});

test('findOutliers keeps Shorts <= 180s with >= 3x channel median views', () => {
  const videos = [
    // Channel A: normal median = 10,000; outlier = 35,000 (3.5x); long video ignored (> 180s)
    { videoId: 'a1', channelId: 'chA', durationIso: 'PT45S', views: 10000, publishedAt: '2026-12-01T00:00:00Z' },
    { videoId: 'a2', channelId: 'chA', durationIso: 'PT55S', views: 9000, publishedAt: '2026-12-02T00:00:00Z' },
    { videoId: 'a3', channelId: 'chA', durationIso: 'PT58S', views: 11000, publishedAt: '2026-12-03T00:00:00Z' },
    { videoId: 'a4', channelId: 'chA', durationIso: 'PT52S', views: 10000, publishedAt: '2026-12-04T00:00:00Z' },
    { videoId: 'a_out', channelId: 'chA', durationIso: 'PT54S', views: 35000, publishedAt: '2026-12-05T00:00:00Z' },
    { videoId: 'a_long', channelId: 'chA', durationIso: 'PT5M10S', views: 900000, publishedAt: '2026-12-06T00:00:00Z' },
  ];

  const result = findOutliers(videos);
  assert.equal(result.totalOutliers, 1);
  assert.equal(result.outliers[0].videoId, 'a_out');
  assert.equal(result.outliers[0].channelNormalViews, 10000);
  assert.equal(result.outliers[0].multiplier, 3.5);
});

test('selectStyleAndEpisode rotates styles and pads episodeId', () => {
  const r0 = selectStyleAndEpisode(0, { now: '2026-12-13T06:00:00Z' });
  const r1 = selectStyleAndEpisode(1, { now: '2026-12-13T06:00:00Z' });
  const r2 = selectStyleAndEpisode(2, { now: '2026-12-13T06:00:00Z' });
  const r3 = selectStyleAndEpisode(3, { now: '2026-12-13T06:00:00Z' });

  assert.equal(r0.style, 'box-world');
  assert.equal(r0.episodeId, 'e01');
  assert.equal(r0.runId, 'run_20261213_e01');

  assert.equal(r1.style, 'box-world neon');
  assert.equal(r1.episodeId, 'e02');

  assert.equal(r2.style, 'box-world chapters');
  assert.equal(r2.episodeId, 'e03');

  assert.equal(r3.style, 'box-world');
  assert.equal(r3.episodeId, 'e04');
});

test('evaluateFactCheck enforces max 2 rewrites', () => {
  const clean = evaluateFactCheck({ passed: true, major_flag: false, claims_checked: 4 }, 0);
  assert.equal(clean.passed, true);
  assert.equal(clean.needsRewrite, false);

  const retry1 = evaluateFactCheck({ passed: false, major_flag: true, major_issues: ['Wrong year'] }, 0);
  assert.equal(retry1.needsRewrite, true);
  assert.equal(retry1.nextRewriteCount, 1);

  const capped = evaluateFactCheck({ passed: false, major_flag: true, major_issues: ['Still off'] }, 2);
  assert.equal(capped.needsRewrite, false);
  assert.equal(capped.maxRewritesReached, true);
});

test('evaluateFrameCheck enforces max 2 fix rounds', () => {
  const ok = evaluateFrameCheck({ passed: true, broken_frames: false }, 0);
  assert.equal(ok.passed, true);
  assert.equal(ok.needsFix, false);

  const fix1 = evaluateFrameCheck({ passed: false, broken_frames: true, flagged_frames: [{ frame: 3, reason: 'Clipped caption' }] }, 1);
  assert.equal(fix1.needsFix, true);
  assert.equal(fix1.nextFixRound, 2);

  const stop = evaluateFrameCheck({ passed: false, broken_frames: true, flagged_frames: [{ frame: 3, reason: 'Clipped caption' }] }, 2);
  assert.equal(stop.needsFix, false);
  assert.equal(stop.maxFixRoundsReached, true);

  const geminiWrapped = evaluateFrameCheck(
    {
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify({ passed: false, broken_frames: true, feedback: 'Fix caption overlap' }) }],
          },
        },
      ],
    },
    0,
  );
  assert.equal(geminiWrapped.needsFix, true);
  assert.equal(geminiWrapped.frameFeedback, 'Fix caption overlap');
});

test('computeNextFreePublishSlot skips occupied dates and schedules 00:00 local >= notBefore', () => {
  const slot = computeNextFreePublishSlot({
    now: '2026-12-13T10:00:00+05:30',
    notBefore: '2026-12-15',
    postTime: '00:00',
    timezoneOffset: '+05:30',
    posted: [{ scheduled_local_date: '2026-12-15' }],
    scheduledRuns: [{ scheduled_publish_at: '2026-12-16T00:00:00+05:30' }],
  });

  assert.equal(slot.scheduledLocalDate, '2026-12-17');
  assert.equal(slot.localPublishAt, '2026-12-17T00:00:00+05:30');
  assert.equal(slot.publishAtUtc, '2026-12-16T18:30:00.000Z');
});

test('comment filtering detects AGENT keyword and enforces 2-sentence voice', () => {
  assert.equal(containsAgentKeyword('Drop the AGENT link please!'), true);
  assert.equal(containsAgentKeyword('cool video'), false);

  const filtered = filterUnrepliedComments(
    [
      {
        id: 't1',
        snippet: {
          videoId: 'v1',
          topLevelComment: {
            id: 'c1',
            snippet: {
              authorDisplayName: 'Alex',
              authorChannelId: { value: 'viewer_1' },
              textOriginal: 'Can you share the AGENT workflow?',
            },
          },
        },
        replies: { comments: [] },
      },
      {
        id: 't2',
        snippet: {
          videoId: 'v1',
          topLevelComment: {
            id: 'c2',
            snippet: {
              authorDisplayName: 'Sam',
              authorChannelId: { value: 'viewer_2' },
              textOriginal: 'Already replied here',
            },
          },
        },
        replies: {
          comments: [{ snippet: { authorChannelId: { value: 'my_channel' } } }],
        },
      },
    ],
    { channelId: 'my_channel', existingCommentIds: [] },
  );

  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].commentId, 'c1');
  assert.equal(filtered[0].hasAgentKeyword, true);

  const reply = finalizeReplyText(
    'totally! sent over the n8n setup. hope it helps! extra sentence ignored.',
    true,
    'https://bitsnlogic.dev/agent-guide',
    false,
  );
  assert.equal(reply.status, 'draft');
  assert.ok(reply.replyText.includes('https://bitsnlogic.dev/agent-guide'));
  assert.ok(!reply.replyText.includes('extra sentence ignored'));
});

test('3-day analytics evaluator classifies Hit (>=3x) and Flop (<=0.5x)', () => {
  const now = new Date('2026-12-13T08:00:00Z');
  const posted = [
    { id: 'p_old_eval', published_at: '2026-12-01T00:00:00Z', evaluated: true, metrics: { views: 10000 } },
    { id: 'p_due_hit', published_at: '2026-12-09T00:00:00Z', evaluated: false },
    { id: 'p_too_fresh', published_at: '2026-12-12T00:00:00Z', evaluated: false },
  ];

  const due = findEligibleVideosForEval(posted, now);
  assert.equal(due.length, 1);
  assert.equal(due[0].id, 'p_due_hit');

  const { baselineAvgViews } = computeLast10BaselineViews(posted);
  assert.equal(baselineAvgViews, 10000);

  const hit = classifyVideoPerformance({ views: 32000, likes: 1200, shares: 300, subscribersGained: 90 }, baselineAvgViews);
  assert.equal(hit.performanceTier, 'hit');
  assert.equal(hit.action, 'generate_hooks_and_remix');

  const flop = classifyVideoPerformance({ views: 4000, likes: 80, shares: 5, subscribersGained: 2 }, baselineAvgViews);
  assert.equal(flop.performanceTier, 'flop');
  assert.equal(flop.action, 'extract_lesson');
});
