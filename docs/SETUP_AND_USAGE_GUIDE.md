# Complete Setup & Production Usage Guide (Zero to Fully Ready)

This guide walks through every single step required to take the **Bitsnlogic YouTube Shorts n8n Pipeline** from a fresh setup to a live, end-to-end automated system.

---

## Step 1: Gather All Required API Keys & Credentials

Before starting, collect these 5 integrations:

### 1. Google Cloud (YouTube Data API v3, YouTube Analytics API, OAuth2)
1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create/select a project.
2. Under **APIs & Services → Library**, enable **both**:
   - **YouTube Data API v3**
   - **YouTube Analytics API**
3. **API Key (`YT_API_KEY`)**:
   - Go to **APIs & Services → Credentials → Create Credentials → API key**.
   - Copy it for `YT_API_KEY` in `.env` (used for outlier search, channel video fetching, and reading comments).
4. **OAuth2 Client (for YouTube Upload, Pinned Comments, Reply Posting & Analytics)**:
   - Go to **OAuth consent screen**: choose **External**, fill app name, and under **Test users** add your YouTube channel Google email (`@AmanKumar-kz1rn` owner).
   - Go to **Credentials → Create Credentials → OAuth client ID → Web application**.
   - Add Authorized redirect URI:
     - Local: `http://localhost:5678/rest/oauth2-credential/callback`
     - Public domain/tunnel: `https://<your-domain>/rest/oauth2-credential/callback`
   - Save the **Client ID** and **Client Secret** for n8n's `YouTube OAuth2 API` credential.

### 2. Google Gemini API Key (`GEMINI_API_KEY`)
1. Open [Google AI Studio](https://aistudio.google.com/apikey) and create an API key.
2. Put it in `.env` as `GEMINI_API_KEY=...` (also used in n8n's `Google Gemini(PaLM) Api` credential).
3. Default models configured:
   - Text / Agents: `models/gemini-2.5-flash` (`GEMINI_TEXT_MODEL`)
   - Vision Frame Check: `gemini-2.5-flash` (`GEMINI_VISION_MODEL`)

### 3. Tavily Web Search (`TAVILY_API_KEY`)
1. Sign up at [tavily.com](https://tavily.com/) and copy your API key into `TAVILY_API_KEY` in `.env`.
2. Used by Workflow 1 (`Web Search Fact Check`) to verify factual claims in every script.

### 4. Telegram Bot (`TELEGRAM_BOT_TOKEN` & `TELEGRAM_CHAT_ID`)
1. Message `@BotFather` on Telegram → `/newbot` → copy the bot token (`TELEGRAM_BOT_TOKEN`).
2. Open a chat with your new bot and send `/start`.
3. Visit `https://api.telegram.org/bot<YOUR_BOT_TOKEN>/getUpdates` in your browser and copy `message.chat.id` into `TELEGRAM_CHAT_ID` in `.env`.
4. **Important for Telegram Trigger (Approve/Edit buttons)**: Telegram only sends webhooks to an **HTTPS** URL. If running locally, expose port `5678` via a tunnel (e.g. `cloudflared tunnel --url http://localhost:5678` or `ngrok http 5678`) and set `WEBHOOK_URL=https://<your-tunnel-url>/` in `.env`.

### 5. `tech-shorts` Renderer (Real vs Mock Mode)
- **Dry-run / testing mode**: Set `TECH_SHORTS_MOCK=true` in `.env`. The worker in `worker/server.js` generates placeholder `.mp4` and contact sheet `.png` files so you can test Workflows 2 and 3 end-to-end without the renderer binary.
- **Production mode**: Set `TECH_SHORTS_MOCK=false` and make sure `TECH_SHORTS_BIN` points to your installed `tech-shorts` CLI accessible to the worker.

---

## Step 2: Configure `.env` & Start the Stack

1. Copy the template and fill in your secrets:
   ```bash
   cp .env.example .env
   ```
   Make sure you set strong random values for:
   - `POSTGRES_PASSWORD`
   - `N8N_ENCRYPTION_KEY` (32+ random characters; e.g. `openssl rand -hex 16`)
   - `YT_CHANNEL_ID` (your YouTube channel ID starting with `UC...`, used to filter out your own comments in Workflow 4)
   - `NOT_BEFORE_DATE` (earliest `YYYY-MM-DD` date allowed for scheduled publishing)

2. Start Postgres, the `tech-shorts` worker, and n8n:
   ```bash
   docker compose up -d
   ```

3. Verify all 3 services are healthy:
   ```bash
   docker compose ps
   curl -s http://localhost:3099/health
   ```
   Expected worker health response: `{"status":"ok",...}`.

4. Verify Postgres tables and seed data loaded cleanly:
   ```bash
   docker compose exec -T postgres psql -U n8n_pipeline -d bitsnlogic -c "SELECT id, status FROM content_map; SELECT id, pattern_type FROM hook_bank; SELECT id, category FROM lessons;"
   ```

---

## Step 3: Import & Wire All 4 Workflows in n8n

1. Open **http://localhost:5678** and finish creating your n8n owner account.
2. Import the 4 workflows (if not already imported):
   - **Via UI**: Click **Create Workflow** → `...` → **Import from File...** and import in order:
     1. `workflows/04-comments-analytics.json`
     2. `workflows/03-approval-publishing.json`
     3. `workflows/02-video-production-qa.json`
     4. `workflows/01-daily-planning.json`
   - **Or via CLI**:
     ```bash
     docker compose exec -T postgres psql -U n8n_pipeline -d bitsnlogic -c "SELECT id, name FROM project;"
     docker compose exec -T n8n n8n import:workflow --separate --input=/data/workflows --projectId=<YOUR_PROJECT_ID>
     ```
3. Refresh **http://localhost:5678** — all 4 workflows will appear under **Workflows**.

---

## Step 4: Create Credentials & Connect Nodes in n8n

Go to **http://localhost:5678 → Credentials → Add Credential** and create these 4 credentials:

| Credential Name | n8n Type | Settings |
|---|---|---|
| `Bitsnlogic Postgres` | **Postgres** | Host: `postgres`, Database: `bitsnlogic`, User: `n8n_pipeline`, Password: `<POSTGRES_PASSWORD>`, Port: `5432`, SSL: `Disable` |
| `Bitsnlogic Gemini` | **Google Gemini(PaLM) Api** | API Key: `<GEMINI_API_KEY>` |
| `Bitsnlogic Telegram Bot` | **Telegram API** | Access Token: `<TELEGRAM_BOT_TOKEN>` |
| `Bitsnlogic YouTube OAuth2` | **YouTube OAuth2 API** | Client ID & Secret from Google Cloud Console → Click **Connect my account** and authorize your `@AmanKumar-kz1rn` YouTube channel |

### How the 4 Workflows Connect Automatically

All 4 workflows ship with deterministic IDs (`BitsnlogicWF0001`–`BitsnlogicWF0004`) so their sub-workflow links are **pre-wired automatically on import**:
- `BitsnlogicWF0001` (`01`) → calls `BitsnlogicWF0002` (`02`) via `Execute Workflow 2 (Production & QA)`
- `BitsnlogicWF0002` (`02`) → calls `BitsnlogicWF0003` (`03`) via `Execute Workflow 3 (Approval & Publish)`
- `BitsnlogicWF0003` (`03`, Edit reply branch) → calls `BitsnlogicWF0002` (`02`) via `Re-render via Workflow 2`
- `BitsnlogicWF0003` (`03`, Approve branch) → logs to Postgres `posted` table → `BitsnlogicWF0004` (`04`) automatically picks up live videos (`published_at <= NOW()`) every 30 min for comments and daily at 08:00 for 3-day analytics.

### Attach Credentials in n8n

Open each workflow in the n8n editor and select your credentials:

- **Workflow 01 (`01 - Bitsnlogic Daily Content Planning`)**:
  - Postgres nodes (`Load Pipeline Config`, `Save Hooks to Hook Bank`, `Load Planning State`, `Save Planned Run`) → `Bitsnlogic Postgres`
  - `Google Gemini Chat Model (Planning)` → `Bitsnlogic Gemini`
  - `Execute Workflow 2 (Production & QA)` → pre-linked to `BitsnlogicWF0002` (`02 - Bitsnlogic Video Production & QA`).

- **Workflow 02 (`02 - Bitsnlogic Video Production & QA`)**:
  - Postgres nodes (`Load Run & Config`, `Save QA & Packaging`) → `Bitsnlogic Postgres`
  - `Google Gemini Chat Model (QA)` → `Bitsnlogic Gemini`
  - `Execute Workflow 3 (Approval & Publish)` → pre-linked to `BitsnlogicWF0003` (`03 - Bitsnlogic Approval & Publishing`).
  - *(Note: `Frame Check (Vision LLM)` automatically reads `$env.GEMINI_API_KEY` from Docker environment.)*

- **Workflow 03 (`03 - Bitsnlogic Approval & Publishing`)**:
  - Postgres nodes (`Load Run For Approval`, `Save Awaiting Approval State`, `Mark Approved & Load Schedule`, `Log Posted & Mark Topic Made`, `Mark Awaiting Edit Note`, `Attach Edit Note to Run`) → `Bitsnlogic Postgres`
  - Telegram Trigger (`Approval Handler (Telegram Trigger)`) & Telegram nodes (`Approval Request (Telegram)`, `Ack Approve Callback`, `Notify Published (Telegram)`, `Ack Edit Callback`, `Ask Edit Note (Telegram)`) → `Bitsnlogic Telegram Bot`
  - `Publish (YouTube Upload)` & `Post Pinned Comment (YouTube API)` → `Bitsnlogic YouTube OAuth2`
  - `Re-render via Workflow 2` → pre-linked to `BitsnlogicWF0002` (`02 - Bitsnlogic Video Production & QA`).

- **Workflow 04 (`04 - Bitsnlogic Comments & 3-Day Analytics`)**:
  - Postgres nodes (`Load Posted Videos & Drafts`, `Save Reply Draft`, `Mark Draft Posted`, `Find Videos Due For 3-Day Eval`, `Update Posted Evaluation`, `Save Hit Hooks & Remix Topic`, `Append Lesson to Lessons`) → `Bitsnlogic Postgres`
  - `Google Gemini Chat Model (Community & Learning)` → `Bitsnlogic Gemini`
  - `Post Comment Reply (YouTube API)` & `Fetch YouTube Analytics` → `Bitsnlogic YouTube OAuth2`

Toggle **Active = ON** (top-right switch) on all 4 workflows!

---

## Step 5: Test Each Stage End-to-End Before Going Live

Run `npm test` locally first to verify all logic & workflow JSONs:
```bash
npm test
```

Then test each workflow independently against your live n8n container (note: use `/webhook-test/...` while clicking **Listen for test event** in the UI, or `/webhook/...` when the workflow is **Active**):

### 1. Test Workflow 1 (Planning)
```bash
curl -X POST http://localhost:5678/webhook/bitsnlogic/test-planning
```
Verify a new planned run was created in Postgres:
```bash
docker compose exec -T postgres psql -U n8n_pipeline -d bitsnlogic -c "SELECT run_id, episode_id, style, status, topic FROM runs ORDER BY created_at DESC LIMIT 5;"
```

### 2. Test Workflow 2 (Video Production & Vision QA)
*(With `TECH_SHORTS_MOCK=true` for dry-run, or `false` for real rendering)*:
```bash
curl -X POST http://localhost:5678/webhook/bitsnlogic/test-production \
  -H "Content-Type: application/json" \
  -d '{"run_id":"run_20261213_e01"}'
```
Check that `runs.status` transitions to `qa_passed` and `production` / `packaging` JSONB columns are populated.

### 3. Test Workflow 3 (Telegram Approval & YouTube Scheduling)
```bash
curl -X POST http://localhost:5678/webhook/bitsnlogic/test-approval \
  -H "Content-Type: application/json" \
  -d '{"run_id":"run_20261213_e01"}'
```
1. Check your Telegram chat — you should receive the MP4 preview with **Approve** and **Edit** buttons.
2. Test the **Edit** loop: tap **Edit** → send a reply like `"Make hook snappier"` → verify Workflow 2 re-renders and re-sends for approval.
3. Test **Approve**: tap **Approve** → verify the Short uploads as `private` scheduled for `00:00` local on the next free date `>= NOT_BEFORE_DATE`, the pinned comment posts, and a row appears in `posted`.

### 4. Test Workflow 4 (Comments & 3-Day Analytics)
```bash
# Test comment reply drafting
curl -X POST http://localhost:5678/webhook/bitsnlogic/test-comments

# Test 3-day analytics Hit/Flop evaluator
curl -X POST http://localhost:5678/webhook/bitsnlogic/test-analytics
```
Inspect drafted replies:
```bash
docker compose exec -T postgres psql -U n8n_pipeline -d bitsnlogic -c "SELECT id, youtube_video_id, has_agent_keyword, status, reply_text FROM reply_drafts ORDER BY created_at DESC LIMIT 10;"
```

---

## Step 6: Daily Operations & Customization

### Adding New Proven Topics
```sql
INSERT INTO content_map (id, topic, angle, status, source, priority)
VALUES (
  'topic_https_padlock',
  'Why the HTTPS padlock does not mean a website is safe',
  'Encryption only locks the mail truck between you and the server; scammers can buy padlocks too.',
  'proven',
  'manual',
  92
);
```

### Enabling Auto-Posting of Comment Replies
By default `AUTO_POST_COMMENTS=false`, so replies are saved to `reply_drafts` with `status = 'draft'` for safe review. When you're ready to auto-reply:
1. Set `AUTO_POST_COMMENTS=true` in `.env` and run `docker compose up -d n8n`, **or**
2. Update `pipeline_config`:
   ```sql
   UPDATE pipeline_config
   SET value = jsonb_set(value, '{autoPost}', 'true'::jsonb)
   WHERE key = 'channel';
   ```

### Switching From Mock Render to Live `tech-shorts`
1. Set `TECH_SHORTS_MOCK=false` in `.env`.
2. Ensure `TECH_SHORTS_BIN` is installed and executable inside the `worker` container (or run `npm run worker` directly on your host where `tech-shorts` is installed and set `TECH_SHORTS_WORKER_URL=http://host.docker.internal:3099`).
3. Restart the worker: `docker compose up -d worker`.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Workflows don't appear in n8n after `docker compose up -d` | Import them via UI (`Import from File...`) or `n8n import:workflow --separate --input=/data/workflows --projectId=<ID>`. |
| `$env.GEMINI_API_KEY` or `$env.YT_API_KEY` is undefined in nodes | Verify `N8N_BLOCK_ENV_ACCESS_IN_NODE: "false"` is set in `docker-compose.yml` and recreate n8n (`docker compose up -d n8n`). |
| Telegram buttons don't trigger Workflow 3 | Telegram requires an HTTPS `WEBHOOK_URL`. Run `cloudflared` or `ngrok`, update `WEBHOOK_URL` in `.env`, and toggle Workflow 3 Active OFF → ON so Telegram re-registers the webhook. |
| YouTube OAuth2 "Access blocked: app has not completed verification" | Add your Google account under **Google Cloud Console → OAuth consent screen → Test users**. |
| `Execute Workflow` fails with "Workflow not found" | Open the `Execute Workflow` node in Workflows 01, 02, and 03 and re-select the target workflow from the dropdown by name/ID. |
