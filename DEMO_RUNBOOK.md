# EduAI — 5-Minute Live Demo Runbook

A timed script for the final live demo. Every step is tagged with how it was checked:

- **[V]** Verified in a headless-browser run on the production build (`verify_redesign.cjs`, 29/29 checks, 0 console errors).
- **[U]** Implemented but **not** re-verified end to end. Run it once in rehearsal before the demo.
- **[M]** Depends on the live LLM (OmniRoute). Board content and explanations are model output and were **not** verified with a live model in this environment.

If a [M] step misbehaves on stage, use the fallback in §5. Do not improvise new prompts.

---

## 1. Pre-flight (do this 30 minutes before)

Requirements: Python 3.11 with `uv`, Node 20+, Postgres 16 **with the pgvector extension installed on the server**, and an OmniRoute endpoint on `http://127.0.0.1:20128/v1` with a valid key.

```bash
# 1. Create the pgvector extension once. The app's create_all() does NOT create it.
#    Without it, the knowledge tables are silently skipped and most features break.
psql -h 127.0.0.1 -U edudata -d edudata -c "CREATE EXTENSION IF NOT EXISTS vector;"
#    Expected output: CREATE EXTENSION
#    Check: psql ... -tAc "select extname from pg_extension" should list "vector".

# 2. Backend deps (once)
UV_PROJECT_ENVIRONMENT=backend/.venv uv sync --frozen --extra dev

# 3. Terminal 1: backend on :8000 (Ctrl+C stops it)
make backend
#    Expected: uvicorn "Application startup complete".
#    Terminal 2, check:
curl -s http://127.0.0.1:8000/health
#    Expected: a JSON object with status and database fields (not an error).

# 4. Terminal 2: production frontend on :3000 (run the built app, not `next dev`)
npm --prefix frontend run build
npm --prefix frontend run start -- --port 3000
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3000/learn
#    Expected: 200
```

Set the browser window to about 1440 px wide, zoom 100%, and close other tabs. Open `http://127.0.0.1:3000/` and leave it on the home page.

**Pre-demo check (2 minutes):** click **Live lecture demo** once and confirm a board starts writing. If nothing appears within about 15 seconds, check OmniRoute and the backend log before the audience arrives.

---

## 2. Timed script

| Time | Screen | What you do / say | Status |
|---|---|---|---|
| 0:00–0:30 | Home `/` | Point at the four showcase prompts: a solved equation with a graph, scaled dot-product attention, the gradient-descent update, Raft leader election. | [V] prompts and layout render |
| 0:30–1:00 | Home `/` | Click **Live lecture demo** (leave the box empty so it uses *"Gradient descent: from intuition to the update rule"*). The URL becomes `/learn?q=…&mode=lecture`. Say: *"One click starts a lecture, not a chat."* | [V] CTA routes to the lecture URL. [U] auto-start of the lecture |
| 1:00–1:30 | `/learn` | Show the studio chrome: one toolbar row, no site footer, the top bar reads "Studio · handwritten board". Say: *"The board is the product: one surface for the lesson."* | [V] one-row toolbar at 1440 px (61 px tall), footer hidden |
| 1:30–2:15 | `/learn` board | The board shows **"Preparing board notes for …"** immediately, then the step pill updates and handwriting appears on the ruled paper with smooth auto-follow. Say: *"No blank wait: it prepares, then writes."* | [V] "Preparing" pill appears on Explain. [M] handwriting content |
| 2:15–2:45 | Board math | When a formula is written, point at the **✓** badge: a SymPy-verified result. Say: *"Every checked formula is verified by a symbolic engine, not just the model."* A **✗** means a mismatch. | [V] bridge writes a verified formula. [M] badges appear only if the model emits a checked formula |
| 2:45–3:30 | Right rail | Interrupt with a doubt: click the demo chip **Why did you do the last step?** (or type into *Ask Ashwin*). The request goes to the live agent stream. Say: *"Ask mid-lecture; it answers in place."* | [V] chip sends a live request to `/api/v1/explain/agent/stream`. [U] the lecture visibly pauses and resumes |
| 3:30–3:50 | Right rail | Click a section in **Outline**; the board scrolls to that part. | [U] not in the 29 browser checks; rehearse once |
| 3:50–4:20 | Right rail → `/materials` | Open **Ground the answer in** to show grouped sources ("Your uploaded notes" / "Featured curated packs"). Open `/materials`: uploads have a per-item × and a **Clear my uploads (keep featured)** button; featured packs cannot be deleted. Say: *"Your own notes ground the answer."* | [V] library groups, per-upload delete (200), clear-uploads label. [U] page-cited answers from a PDF (needs pgvector) |
| 4:20–4:45 | `/learn` rail | Set **Explain at** to *Simple* → *Detailed* and **speed** to 1.5×. Say: *"Same lesson, three depths, and you control the pace."* | [U] setting changes applied to the next explanation |
| 4:45–5:00 | `/learn` | Click **Save as PDF**. The print dialog shows only the board sheet; the rail is hidden. Say: *"Students leave with the notes."* | [V] print mode hides the rail and shows the sheet |

**Close (10 s):** *"EduAI teaches on a board, checks its own maths, and grounds answers in your notes."*

---

## 3. Fallback plan

| If this happens | Do this |
|---|---|
| No board writing after 15 s | Refresh once. If still nothing, switch to the screen recording you made during rehearsal and say you are showing a recording. |
| "AI offline" on `/learn` | OmniRoute or the backend is down. Check `curl -s http://127.0.0.1:8000/health` and restart OmniRoute. Use the recording. |
| A formula shows ✗ | Say it is the verifier doing its job: the system flags a mismatch instead of hiding it. Move on. |
| Voice is silent | Turn voice off with the toolbar toggle; the written board carries the lesson. |
| Layout looks cramped on a projector | Use browser zoom 90% on `/learn`. The ribbon may wrap to two rows at narrower board widths (known, see §4). |

---

## 4. What is not verified or not built (say this if asked)

- **Live model output** (what the lecture writes, and whether it emits checked formulas) was not verified with a real LLM. The local stub returns fixed text and no board tool calls.
- **Mid-lecture interrupt and resume** (`turn_epoch` fencing on the live path) was not re-run in this environment. Rehearse it.
- **Page-cited answers from uploaded PDFs** need the pgvector `concept_pack_chunks` table. pgvector was not installed in the development sandbox, so vector search was not exercised.
- **OmniRoute `/embeddings`** support is unverified. If the call fails, embeddings fall back to zero vectors, and retrieval quality drops silently.
- **Six "flagship" packs** named in the brief are not in this repository. The "Featured curated packs" group contains whatever curated packs are loaded.
- **Persona switching on `/learn`** and **PNG export** are not implemented. "Save as PDF" uses the browser print dialog.
- **Delete endpoints** are unauthenticated, as the existing clear endpoint was. `DELETE /api/v1/knowledge/materials/{id}` and `DELETE /api/v1/knowledge/materials/uploads` only touch uploads. `DELETE /api/v1/knowledge/materials/clear` is a dev reset that removes **every** pack, curated ones included; the UI never calls it. Do not run the demo on a public network with real student data.
- **Home 3D background** (from `main`) is a full-screen canvas. It skips rendering on `/learn` and while the tab is hidden. This was not measured in a browser, so check the frame rate on the demo machine.
- **Ribbon** wraps to two rows at narrower board widths (around 874 px of board width). At 1440 px the toolbar is one row.

---

## 5. Verification evidence (this build)

| Check | Result |
|---|---|
| `backend/.venv/bin/ruff check backend` | All checks passed |
| `backend/.venv/bin/mypy backend/app` | Success: no issues found in 82 source files |
| `backend/.venv/bin/pytest backend/tests tests -q` | 224 passed, 0 failed, 0 errors (JUnit report, merged tree) |
| `npm --prefix frontend run typecheck` | Exit 0 |
| `npm --prefix frontend run build` | Compiled successfully; `/learn` 41.5 kB (147 kB first load); home 273 kB first load (3D background) |
| Browser checks (`verify_redesign.cjs`) | 29/29 passed; 0 console errors; phone 390 px has no horizontal scroll |

The 224-test count is the full merged suite: `main`'s tests (including its `tests/test_flags.py` for the `FeatureFlag` API) plus the 5 material-management tests and the 15 environment-variable flag tests in `tests/test_flag_env.py`, both added on this branch. The browser checks were re-run on the merged build; the URL auto-launch (`?q=`, `?mode=lecture`, `?lecture=1`) was checked separately.
