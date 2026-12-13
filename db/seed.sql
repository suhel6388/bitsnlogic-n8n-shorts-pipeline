-- Bitsnlogic Pipeline Seed Data
-- Run after db/schema.sql

INSERT INTO pipeline_config (key, value) VALUES
('channel', '{
  "name": "Bitsnlogic",
  "handle": "@AmanKumar-kz1rn",
  "niche": "Hidden reasons behind everyday technology, explained simply for non-programmers",
  "audience": "Curious people 16-35 who use tech daily but are not engineers",
  "targetSeconds": 55,
  "minWords": 170,
  "maxWords": 210,
  "maxFactCheckRewrites": 2,
  "maxFrameFixRounds": 2,
  "styles": ["box-world", "box-world neon", "box-world chapters"],
  "ttsVoice": "af_heart",
  "madeForKids": false,
  "postTime": "00:00",
  "timezoneOffset": "+05:30",
  "notBefore": "2026-12-14",
  "autoPost": false,
  "guideLink": "https://bitsnlogic.dev/agent-guide",
  "nicheQueries": [
    "why does technology work this way",
    "hidden reason everyday tech",
    "how does it actually work tech",
    "tech facts nobody tells you",
    "computer myth busted"
  ]
}'::jsonb)
ON CONFLICT (key) DO NOTHING;

INSERT INTO content_map (id, topic, angle, status, source, priority) VALUES
('topic_loading_bar_lie', 'Why progress bars stall at 99% on purpose', 'Progress bars are psychological trust timers, not true byte counters, because unknown tasks make users quit.', 'proven', 'seed', 95),
('topic_airplane_mode_myth', 'The real reason airlines ask for Airplane Mode', 'It is less about crashing the plane and more about preventing cell towers on the ground from choking on 500mph handoffs.', 'proven', 'seed', 90),
('topic_elevator_close_button', 'Why the elevator door-close button feels fake', 'ADA timing laws lock doors open for a minimum duration, turning most close buttons into placebo switches unless firefighters insert a key.', 'proven', 'seed', 88),
('topic_incognito_secret', 'What Incognito mode actually hides (and what it leaks)', 'It only wipes your local browser diary; your Wi-Fi router, ISP, and visited sites still see the exact traffic.', 'proven', 'seed', 85),
('topic_battery_80_to_100', 'Why your phone charges from 0 to 80% fast and crawls to 100%', 'Lithium ions need gentle trickle parking when the battery parking lot gets crowded to stop heat damage.', 'proven', 'seed', 82)
ON CONFLICT (id) DO NOTHING;

INSERT INTO hook_bank (id, template, example, pattern_type, source_video_id, outlier_multiplier, times_used, active) VALUES
('hook_lie_built_in', 'That {everyday_ui} on your screen is actually lying to you—on purpose.', 'That 99% loading bar on your screen is actually lying to you—on purpose.', 'everyday_illusion', 'seed_001', 4.2, 0, TRUE),
('hook_nobody_tells_you', 'Nobody tells you why {tech_action} takes forever at the end, until you look inside.', 'Nobody tells you why your phone stalls at 80% charge, until you look inside.', 'counter_intuitive', 'seed_002', 3.8, 0, TRUE),
('hook_myth_reverse', 'Everyone thinks {common_myth}, but the real reason is way weirder.', 'Everyone thinks Airplane Mode protects the cockpit, but the real reason is way weirder.', 'myth_bust', 'seed_003', 3.5, 0, TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO lessons (id, rule, category, source, active) VALUES
('lesson_no_jargon', 'Never use terms like TCP handshake, mutex, or kernel without translating them into an everyday physical analogy in the same sentence.', 'clarity', 'seed', TRUE),
('lesson_loop_bridge', 'The final sentence must seamlessly lead grammatically back into the opening hook sentence so the Short loops invisibly.', 'loop', 'seed', TRUE),
('lesson_word_budget', 'Keep spoken lines strictly between 170 and 210 words across 12 to 16 punchy lines so TTS voice af_heart hits ~55 seconds.', 'pacing', 'seed', TRUE),
('lesson_first_two_seconds', 'Line 1 must create immediate curiosity in under 12 words with zero "Hey guys" or channel intro.', 'hook', 'seed', TRUE)
ON CONFLICT (id) DO NOTHING;
