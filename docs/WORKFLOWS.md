# Bitsnlogic n8n Workflows — Node-by-Node Specification

Each stage is isolated into its own importable n8n workflow and includes a dedicated test webhook so you can test any stage independently.

---

## Workflow 1: `01-daily-planning.json` (Daily 06:00)

- **Independent Test Endpoint**: `POST /webhook/bitsnlogic/test-planning`

| # | Node Name | n8n Node Type | Purpose |
|---|-----------|---------------|---------|
| 1 | `Daily 06:00 Trigger` | `Schedule Trigger` | Fires daily at `06:00` (`0 6 * * *`). |
| 2 | `Test Planning Webhook` | `Webhook` | Manual test entrypoint (`POST /bitsnlogic/test-planning`). |
| 3 | `Load Pipeline Config` | `Postgres` | Loads channel config from `pipeline_config` and current `runs` count. |
| 4 | `Expand Niche Queries` | `Code` | Emits 1 item per niche search query. |
| 5 | `YT Search Niche Shorts` | `HTTP Request` | Calls YouTube Data API v3 `/search` (`videoDuration=short`, `YT_API_KEY`). |
| 6 | `Extract Discovered Channels` | `Code` | Deduplicates discovered `channelId`s in batches of 50. |
| 7 | `YT Channel Uploads Playlist` | `HTTP Request` | Calls `/channels?part=contentDetails,snippet` for upload playlists. |
| 8 | `Expand Uploads Playlists` | `Code` | Emits 1 item per channel uploads playlist. |
| 9 | `YT Fetch Recent 30 Videos` | `HTTP Request` | Calls `/playlistItems` (`maxResults=30`) per channel. |
| 10 | `Batch Video IDs` | `Code` | Groups video IDs into batches of 50. |
| 11 | `YT Video Stats & Durations` | `HTTP Request` | Calls `/videos?part=contentDetails,statistics,snippet`. |
| 12 | `Code: Outlier Math` | `Code` | Filters `<= 180s` Shorts, computes median/avg views, keeps `views >= 3x` normal. |
| 13 | `IF Has Outliers` | `IF` | Branches on `totalOutliers > 0`. |
| 14 | `Hook Extractor (LLM)` | `AI Agent` + `Google Gemini Chat Model` | Extracts reusable opening hook templates from today's outliers. |
| 15 | `Save Hooks to Hook Bank` | `Postgres` | Upserts extracted hooks into `hook_bank`. |
| 16 | `Load Planning State` | `Postgres` | Loads `proven` topics (`content_map`), `hook_bank`, `lessons`, `run_count`. |
| 17 | `Strategy Selector (LLM)` | `AI Agent` | Selects 1 `proven` unmade topic + 1 winning hook obeying `lessons`. |
| 18 | `Init Script State` | `Code` | Initializes `rewriteCount = 0` and `factCheckFeedback = null`. |
| 19 | `Script Writer (LLM)` | `AI Agent` | Writes 12–16 line loop script (170–210 words, ~55s). |
| 20 | `Extract Factual Claims` | `Code` | Builds Tavily web search query from `claims_to_verify`. |
| 21 | `Web Search Fact Check` | `HTTP Request` | Calls Tavily `/search` (`TAVILY_API_KEY`) to verify claims. |
| 22 | `Fact-Check Verifier (LLM)` | `AI Agent` | Evaluates claims against search results (`major_flag`, `major_issues`). |
| 23 | `Code: Fact-Check Guard` | `Code` | Enforces max 2 rewrites (`rewriteCount < 2`). |
| 24 | `IF Needs Fact-Check Rewrite` | `IF` | True loops back to `Script Writer (LLM)`; False continues. |
| 25 | `Code: Style Selector` | `Code` | Rotates `["box-world", "box-world neon", "box-world chapters"]` & creates `eNN`. |
| 26 | `Save Planned Run` | `Postgres` | Inserts `runs` (`status = 'planned'`) & marks topic `in_progress`. |
| 27 | `Execute Workflow 2 (Production & QA)` | `Execute Workflow` | Triggers Workflow 2 with `{ run_id }`. |

---

## Workflow 2: `02-video-production-qa.json` (Production & QA)

- **Independent Test Endpoint**: `POST /webhook/bitsnlogic/test-production` with `{"run_id": "run_20261213_e01"}`

| # | Node Name | n8n Node Type | Purpose |
|---|-----------|---------------|---------|
| 1 | `Execute Workflow Trigger` | `Execute Workflow Trigger` | Entry from Workflow 1 or Workflow 3 (Edit re-render). |
| 2 | `Test Production Webhook` | `Webhook` | Independent test trigger (`POST /bitsnlogic/test-production`). |
| 3 | `Load Run & Config` | `Postgres` | Loads `runs` row and channel config. |
| 4 | `Init Render State` | `Code` | Initializes `fixRound = 0` and optional `editNote`. |
| 5 | `Video Generation (tech-shorts Worker)` | `HTTP Request` | Calls `POST $TECH_SHORTS_WORKER_URL/render` (`af_heart` voice, audio mix, scenes, contact sheet, MP4). |
| 6 | `Frame Check (Vision LLM)` | `HTTP Request` | Sends contact sheet base64 PNG to Google Gemini `gemini-2.5-flash` vision API (`GEMINI_API_KEY`). |
| 7 | `Code: Frame Check Guard` | `Code` | Parses QA verdict and enforces max 2 fix rounds (`fixRound < 2`). |
| 8 | `IF Needs Frame Fix` | `IF` | True loops back to `Video Generation`; False continues. |
| 9 | `Cover & Caption (LLM)` | `AI Agent` | Generates Title, Description, Tags, Pinned Comment, Cover Line & Timestamp. |
| 10 | `Format Production & Packaging` | `Code` | Builds `production` and `packaging` JSONB payloads. |
| 11 | `Save QA & Packaging` | `Postgres` | Updates `runs` (`status = 'qa_passed'`). |
| 12 | `Execute Workflow 3 (Approval & Publish)` | `Execute Workflow` | Hands off `{ run_id }` to Workflow 3. |

---

## Workflow 3: `03-approval-publishing.json` (Telegram Approval & YouTube Publish)

- **Independent Test Endpoint**: `POST /webhook/bitsnlogic/test-approval` with `{"run_id": "run_20261213_e01"}`

| # | Node Name | n8n Node Type | Purpose |
|---|-----------|---------------|---------|
| 1 | `Execute Workflow Trigger` | `Execute Workflow Trigger` | Receives `{ run_id }` from Workflow 2. |
| 2 | `Test Approval Webhook` | `Webhook` | Independent test trigger. |
| 3 | `Load Run For Approval` | `Postgres` | Loads `runs` row. |
| 4 | `Fetch MP4 For Telegram` | `HTTP Request` | Downloads rendered MP4 binary from worker `/artifacts/...`. |
| 5 | `Approval Request (Telegram)` | `Telegram` (`sendVideo`) | Sends MP4 + caption + inline buttons (`Approve`, `Edit`) to `TELEGRAM_CHAT_ID`. |
| 6 | `Save Awaiting Approval State` | `Postgres` | Sets `runs.status = 'awaiting_approval'`. |
| 7 | `Approval Handler (Telegram Trigger)` | `Telegram Trigger` | Listens for `callback_query` and `message` replies. |
| 8 | `Parse Telegram Event` | `Code` | Classifies `approve`, `edit_click`, or `edit_note_reply`. |
| 9 | `Switch: Approval Action` | `Switch` | Routes Approve, Edit Click, and Edit Note Reply branches. |
| 10 | `Mark Approved & Load Schedule` | `Postgres` | Marks `approved = true`, loads `posted` & scheduled `runs`. |
| 11 | `Code: Schedule Next Free Date` | `Code` | Computes next free day `>= notBefore` at `00:00` local (`publishAtUtc`). |
| 12 | `Fetch MP4 For YouTube` | `HTTP Request` | Loads MP4 binary for YouTube upload. |
| 13 | `Publish (YouTube Upload)` | `YouTube` (`video:upload`) | Uploads Short (`madeForKids = false`, `privacyStatus = private`, `publishAt`). |
| 14 | `Post Pinned Comment (YouTube API)` | `HTTP Request` | Calls `/youtube/v3/commentThreads` with OAuth2. |
| 15 | `Log Posted & Mark Topic Made` | `Postgres` | Logs `posted`, marks `runs.status = 'published'`, marks `content_map.status = 'made'`. |
| 16 | `Notify Published (Telegram)` | `Telegram` | Sends confirmation message with scheduled date. |
| 17 | `Mark Awaiting Edit Note` / `Ask Edit Note` | `Postgres` + `Telegram` | Prompts user for edit note when `Edit` is clicked. |
| 18 | `Attach Edit Note to Run` / `Re-render via Workflow 2` | `Postgres` + `Execute Workflow` | Saves edit note and re-triggers Workflow 2 -> Workflow 3 loop. |

---

## Workflow 4: `04-comments-analytics.json` (Comments Every 30m + Daily 3-Day Analytics)

- **Independent Test Endpoints**:
  - Comments: `POST /webhook/bitsnlogic/test-comments`
  - Analytics: `POST /webhook/bitsnlogic/test-analytics`

### Track A — Comment Replies (Every 30 min)
1. `Every 30 Min Trigger` (`*/30 * * * *`) / `Test Comments Webhook`
2. `Load Posted Videos & Drafts` (`Postgres`)
3. `Expand Posted Videos` (`Code`) -> `Fetch YouTube Comments` (`HTTP Request`)
4. `Code: Filter Unreplied & Detect AGENT` (`Code`) -> `IF Has New Comments` (`IF`)
5. `Reply Drafter (LLM)` (`AI Agent`, friendly/short/nerdy/lowercase-ok/max 2 sentences)
6. `Code: Enforce Voice & GuideLink` (`Code`, injects `GUIDE_LINK` if `AGENT` keyword matched)
7. `Save Reply Draft` (`Postgres` -> `reply_drafts`)
8. `IF AutoPost Enabled` (`IF`) -> `Post Comment Reply (YouTube API)` -> `Mark Draft Posted` (`Postgres`)

### Track B — 3-Day Analytics & Learning (Daily 08:00)
1. `Daily 08:00 Analytics Trigger` (`0 8 * * *`) / `Test Analytics Webhook`
2. `Find Videos Due For 3-Day Eval` (`Postgres`: `NOW() - published_at >= INTERVAL '3 days' AND evaluated = FALSE`)
3. `Expand Due Videos` (`Code`) -> `IF Videos Due For Eval` (`IF`)
4. `Fetch YouTube Analytics` (`HTTP Request`: `youtubeanalytics.googleapis.com/v2/reports`)
5. `Code: Hit vs Flop Classifier` (`Code`: compares vs last 10 evaluated avg: `>= 3x` Hit, `<= 0.5x` Flop)
6. `Update Posted Evaluation` (`Postgres`)
7. `Switch: Performance Tier`:
   - `Hit` -> `Hit: Generate 3 Hooks & Remix (LLM)` -> `Save Hit Hooks & Remix Topic` (`Postgres`)
   - `Flop` -> `Flop: Extract Lesson (LLM)` -> `Append Lesson to Lessons` (`Postgres`)
