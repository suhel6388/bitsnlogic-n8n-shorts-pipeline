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
│   ├── SETUP_AND_USAGE_GUIDE.md        # Full zero-to-production setup, API keys, testing & troubleshooting
│   └── WORKFLOWS.md                    # Complete node-by-node table & independent test webhooks
├── docker-compose.yml                  # Postgres + tech-shorts Worker + n8n stack
└── .env.example                        # Required API keys and pipeline configuration
```

## Quick Start & How to Use the Workflows in n8n

> **Full Step-by-Step Guide:** For exact API key setup (Google Cloud OAuth2, Gemini, Tavily, Telegram HTTPS webhook), node-by-node credential mapping, stage-by-stage `curl` testing, and troubleshooting, read **[docs/SETUP_AND_USAGE_GUIDE.md](docs/SETUP_AND_USAGE_GUIDE.md)**.

> **Note:** Starting `docker compose up -d` mounts `./workflows` at `/data/workflows` inside the container, **but n8n starts with an empty workspace until you import the 4 workflow JSON files** (either via the UI or via the CLI command below).

### 1. Configure Environment

```bash
cp .env.example .env
# Fill in YT_API_KEY, GEMINI_API_KEY, TAVILY_API_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID
```

### 2. Start Postgres, Worker, and n8n

```bash
docker compose up -d
```

Postgres is automatically initialized with `db/schema.sql` and `db/seed.sql`.
Open n8n in your browser at **http://localhost:5678** and complete the one-time owner account setup.

### 3. Import the 4 Workflows into n8n

Choose **either** Option A (UI) or Option B (one-command CLI):

#### Option A — Import from the n8n Web UI (Easiest)
1. Open **http://localhost:5678** and click **Create Workflow** (or **+**).
2. Click the **`...`** menu in the top-right corner → **Import from File...**
3. Import the 4 files from the `./workflows/` folder in reverse order (`04` → `03` → `02` → `01`) so sub-workflow names exist when referenced:
   - `workflows/04-comments-analytics.json`
   - `workflows/03-approval-publishing.json`
   - `workflows/02-video-production-qa.json`
   - `workflows/01-daily-planning.json`

#### Option B — Import via Docker CLI
1. First find your personal Project ID in n8n (after creating your account in the UI):
   ```bash
   docker compose exec -T postgres psql -U n8n_pipeline -d bitsnlogic -c "SELECT id, name FROM project;"
   ```
2. Import all 4 workflows directly into that project:
   ```bash
   docker compose exec -T n8n n8n import:workflow --separate --input=/data/workflows --projectId=<YOUR_PROJECT_ID>
   ```
3. Refresh **http://localhost:5678** in your browser — all 4 workflows will appear under **Workflows**.

### 4. Configure Credentials & Sub-Workflow Links in n8n

In **http://localhost:5678 → Credentials**, create these 4 credentials and select them on the matching nodes in each workflow:

| Credential Name | n8n Credential Type | Connection Details |
|---|---|---|
| **Bitsnlogic Postgres** | `Postgres` | Host: `postgres`, Port: `5432`, Database: `bitsnlogic`, User: `n8n_pipeline`, Password: your `POSTGRES_PASSWORD` from `.env` |
| **Bitsnlogic Gemini** | `Google Gemini(PaLM) Api` (`googlePalmApi`) | API Key: your `GEMINI_API_KEY` |
| **Bitsnlogic Telegram Bot** | `Telegram API` | Access Token: your `TELEGRAM_BOT_TOKEN` |
| **Bitsnlogic YouTube OAuth2** | `YouTube OAuth2 API` | Client ID & Secret from Google Cloud Console (enable YouTube Data API v3 & YouTube Analytics API) |

Also open each `Execute Workflow` node and select the target workflow from the dropdown:
- Workflow `01` → `Execute Workflow 2 (Production & QA)` → select **02 - Bitsnlogic Video Production & QA**
- Workflow `02` → `Execute Workflow 3 (Approval & Publish)` → select **03 - Bitsnlogic Approval & Publishing**
- Workflow `03` → `Re-render via Workflow 2` → select **02 - Bitsnlogic Video Production & QA**

### 5. Run & Test Each Workflow

- **Manual UI test**: Open any workflow in n8n and click **Test workflow** (or **Execute workflow**).
- **Live schedules & webhooks**: Toggle each workflow's **Active** switch (top-right) to **ON**, then trigger any stage independently using its test webhook:
  - Workflow 1 (Planning): `POST http://localhost:5678/webhook/bitsnlogic/test-planning`
  - Workflow 2 (Production & QA): `POST http://localhost:5678/webhook/bitsnlogic/test-production` with body `{"run_id":"run_20261213_e01"}`
  - Workflow 3 (Approval & Publish): `POST http://localhost:5678/webhook/bitsnlogic/test-approval` with body `{"run_id":"run_20261213_e01"}`
  - Workflow 4 (Comments): `POST http://localhost:5678/webhook/bitsnlogic/test-comments`
  - Workflow 4 (3-Day Analytics): `POST http://localhost:5678/webhook/bitsnlogic/test-analytics`

> **Tip:** To test Workflow 2 and 3 without the real `tech-shorts` binary installed, set `TECH_SHORTS_MOCK=true` in `.env` and run `docker compose up -d worker`.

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
