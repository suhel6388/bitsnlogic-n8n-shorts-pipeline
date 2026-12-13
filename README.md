# Bitsnlogic YouTube Shorts — Modular n8n Automation Pipeline

An end-to-end, 4-workflow modular n8n automation system recreating the **Bitsnlogic (@AmanKumar-kz1rn)** YouTube Shorts content pipeline.

## Architecture Overview

```
[01 Daily Planning (06:00)]
   ├─ YouTube Data API v3 Outlier Research (>= 3x channel normal, <= 180s, last 30 videos)
   ├─ Hook Extractor LLM -> hook_bank
   ├─ Strategy Selector LLM -> picks 1 proven topic from content_map
   ├─ Script Writer LLM (170-210 words, 12-16 lines, loop structure, ~55s)
   ├─ Fact-Check Loop (Tavily Web Search + Verifier LLM, max 2 rewrites)
   └─ Style Selector Code ("box-world" -> "box-world neon" -> "box-world chapters")
         │
         ▼
[02 Video Production & QA]
   ├─ HTTP Worker wrapping local `tech-shorts` (TTS af_heart, audio mix, scenes, contact sheet)
   ├─ Frame Check Vision LLM (max 2 fix rounds)
   └─ Cover & Caption LLM (title, description, tags, pinned comment, cover timestamp)
         │
         ▼
[03 Human Approval & Publishing]
   ├─ Telegram sendVideo with inline [Approve] & [Edit] buttons
   ├─ Edit branch -> captures reply note -> re-triggers Workflow 2
   └─ Approve branch -> schedules next free day >= notBefore at 00:00 local -> YouTube Upload (madeForKids=false) + Pinned Comment -> logs to posted
         │
         ▼
[04 Comments & 3-Day Analytics Loop]
   ├─ Every 30m: fetches new comments, detects AGENT keyword -> includes guideLink, drafts/posts friendly nerdy replies
   └─ Daily 08:00: evaluates posted videos >= 3 days old vs last 10 avg -> Hit (>= 3x): 3 hooks + remix; Flop (<= 0.5x): 1 lesson rule
```

## Repository Structure

```
├── workflows/
│   ├── 01-daily-planning.json          # Step 1: Research, Hooks, Strategy, Script, Fact-Check, Style
│   ├── 02-video-production-qa.json     # Step 2: tech-shorts Render, Vision Frame Check, Cover & Caption
│   ├── 03-approval-publishing.json     # Step 3: Telegram Approval, Edit Loop, Scheduler & YouTube Upload
│   └── 04-comments-analytics.json      # Step 4: 30m Comment Replies + Daily 3-Day Hit/Flop Learning
├── schemas/                            # JSON Schemas for persistent state collections
│   ├── content_map.schema.json
│   ├── hook_bank.schema.json
│   ├── lessons.schema.json
│   ├── runs.schema.json
│   ├── posted.schema.json
│   └── reply_drafts.schema.json
├── db/
│   ├── schema.sql                      # PostgreSQL tables, constraints, and indexes
│   └── seed.sql                        # Channel config, proven topics, seed hooks, and core lessons
├── data/                               # Seed JSON files matching schemas/
├── code-nodes/                         # Standalone, unit-tested Code node modules
│   ├── outlier-math.js
│   ├── style-rotation.js
│   ├── fact-check-guard.js
│   ├── frame-check-guard.js
│   ├── schedule-publish-date.js
│   ├── comment-filter-and-voice.js
│   └── analytics-hit-flop.js
├── worker/
│   └── server.js                       # HTTP microservice wrapping local `tech-shorts` CLI (supports mock mode)
├── tests/                              # Node.js test suite (`npm test`)
├── docs/
│   └── WORKFLOWS.md                    # Complete node-by-node table & independent test webhooks
├── docker-compose.yml                  # Postgres + tech-shorts Worker + n8n stack
└── .env.example                        # Required API keys and pipeline configuration
```

## Quick Start

1. **Configure environment**:
   ```bash
   cp .env.example .env
   # Fill in YT_API_KEY, GEMINI_API_KEY, TAVILY_API_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
   ```

2. **Start Postgres, Worker, and n8n**:
   ```bash
   docker compose up -d
   ```
   Postgres is automatically initialized with `db/schema.sql` and `db/seed.sql`.

3. **Import Workflows into n8n** (`http://localhost:5678`):
   Import all 4 JSON files from `workflows/` in order (`04`, `03`, `02`, `01`) so `Execute Workflow` references resolve cleanly, and attach your n8n credentials:
   - **Bitsnlogic Postgres** (`postgres`)
   - **Bitsnlogic Gemini** (`googlePalmApi` using `GEMINI_API_KEY`)
   - **Bitsnlogic Telegram Bot** (`telegramApi`)
   - **Bitsnlogic YouTube OAuth2** (`youTubeOAuth2Api`)

4. **Test Each Stage Independently**:
   Every workflow exposes a dedicated test webhook:
   - Workflow 1: `POST http://localhost:5678/webhook/bitsnlogic/test-planning`
   - Workflow 2: `POST http://localhost:5678/webhook/bitsnlogic/test-production` with `{"run_id":"run_20261213_e01"}`
   - Workflow 3: `POST http://localhost:5678/webhook/bitsnlogic/test-approval` with `{"run_id":"run_20261213_e01"}`
   - Workflow 4 (Comments): `POST http://localhost:5678/webhook/bitsnlogic/test-comments`
   - Workflow 4 (Analytics): `POST http://localhost:5678/webhook/bitsnlogic/test-analytics`

## Running Unit & Structural Validation Tests

```bash
npm test
```

This verifies:
- Outlier math (`<= 180s`, max 30 per channel, `>= 3x` median/average views)
- Deterministic style rotation (`box-world`, `box-world neon`, `box-world chapters`) & `eNN` IDs
- Fact-check and Vision frame-check retry caps (`max 2`)
- Next-free-date scheduler (`00:00` local `>= notBefore` avoiding occupied dates)
- Comment `AGENT` detection, 2-sentence voice cap, and `guideLink` injection
- 3-day analytics Hit (`>= 3x`) / Flop (`<= 0.5x`) classification
- Structural integrity of all 4 n8n workflow JSONs, connections, and JSON schemas
- Mock `tech-shorts` HTTP worker rendering and artifact serving
