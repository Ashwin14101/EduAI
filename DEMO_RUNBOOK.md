# EduAI — 5-Minute Live Demo Runbook

A timed script for the final live demo. Every step is tagged with how it was checked:

- **[V]** Verified in a headless-browser run on the production build (`verify_redesign.cjs`, 32/32 checks, 0 console errors).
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
| 1:00–1:30 | `/learn` | Show the clean screen: one toolbar row, the board starting right at the top, the tutor on the right. The sidebar shows only **Learn board** and **Notes & cards**; everything else is folded under **More**. Say: *"The board is the product: one surface for the lesson."* The pen tools are hidden until you click **Draw**. | [V] one-row toolbar, footer hidden, sidebar groups, Draw toggle |
| 1:30–2:15 | `/learn` board | The board shows **"Preparing board notes for …"** immediately, then writes one idea at a time: an underlined heading, a plain-words point, the working indented, the answer boxed, and a framed plot or flow diagram, all top to bottom with nothing overlapping. The tutor explains each item in its own words as it is written. Say: *"It writes and explains like a teacher, one idea at a time."* | [V] layout, no overlaps and streaming, checked with a stand-in model. [M] what a real model chooses to teach |
| 2:15–2:45 | Board math | When a formula is written, point at the **✓** badge: a SymPy-verified result. Say: *"Every checked formula is verified by a symbolic engine, not just the model."* A **✗** means a mismatch. | [V] bridge writes a verified formula. [M] badges appear only if the model emits a checked formula |
| 2:45–3:30 | Right rail | Interrupt with a doubt: click the demo chip **Why did you do the last step?** (or type into *Ask Ashwin*). The request goes to the live agent stream. Say: *"Ask mid-lecture; it answers in place."* | [V] chip sends a live request to `/api/v1/explain/agent/stream`. [U] the lecture visibly pauses and resumes |
| 3:30–3:50 | Right rail | Click a section in **Outline**; the board scrolls to that part. | [U] not in the browser checks; rehearse once |
| 3:50–4:20 | Right rail → `/materials` | In the rail, **Your notes** shows the upload button and the notes picker. Open `/materials`: upload a PDF or text file (no subject to pick), then click **Teach this on the board**. Uploads have a per-item × and **Clear my uploads (keep featured)**; featured packs cannot be deleted. Say: *"Your own notes ground the answer."* | [V] library groups, per-upload delete (200), the excerpt reaches the model with page markers. [U] page-cited answers from a PDF (needs pgvector) |
| 4:20–4:45 | `/learn` rail | In **Teaching style**, switch from *Patient teacher* to *Exam coach* (or *Socratic guide*) and ask the same question again: the lesson changes shape (exam method, common trap, a practice question) and the voice changes. Say: *"Same question, the teaching style you need."* **Explain at** and **Writing speed** are next to it. | [V] style sent with the request and remembered. [M] how strongly a real model follows the style |
| 4:45–5:00 | `/learn` rail | Click **Check my understanding**, type a different but equivalent answer (for example `4` for x = 4): it is marked correct by SymPy. Say: *"It checks you understood, and it grades maths properly."* (Then Save as PDF if time allows.) | [V] quiz and grading in the browser with a stand-in model. [M] question quality |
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
- **Board teaching quality with a real model is not verified.** The board now asks the model for what to teach (a heading, points, formulas, a plot or flow, one spoken explanation per item) and places everything itself. Layout, streaming, verification ticks and the retry were tested with a stand-in model that returns fixed lessons, so they prove the plumbing and the layout, not how well a real model teaches. Rehearse 2 or 3 prompts with the live model before the demo. A model that still returns the old coordinate format keeps working.
- **Pen speed** now follows a human handwriting range synced to the voice. It was not timed with real audio in the development sandbox (no speech output there), so watch one lesson with sound before the demo.
- **Goals, reflection, exam planner, roadmaps and mock interviews** work (a study day, goal, reflection and plan were created in the browser) but are folded under **More** because they are not connected to the board. They are not part of the demo script.
- **Drawing ribbon** (opened with **Draw**) wraps to two rows at narrower board widths. At 1440 px the main toolbar is one row.

---

## 5. Verification evidence (this build)

| Check | Result |
|---|---|
| `backend/.venv/bin/ruff check backend` | All checks passed |
| `backend/.venv/bin/mypy backend/app` | Success: no issues found in 82 source files |
| `backend/.venv/bin/pytest backend/tests tests -q` | 242 passed, 0 failed, 0 errors (JUnit report) |
| `npm --prefix frontend run typecheck` | Exit 0 |
| `npm --prefix frontend run build` | Compiled successfully; `/learn` 41.5 kB (147 kB first load); home 273 kB first load (3D background) |
| Browser checks (`verify_redesign.cjs`) | 32/32 passed; 0 console errors; phone 390 px has no horizontal scroll (run before the last small change to the Ask a doubt page, which was type-checked but not re-run in the browser) |

The 224-test count is the full merged suite: `main`'s tests (including its `tests/test_flags.py` for the `FeatureFlag` API) plus the 5 material-management tests and the 15 environment-variable flag tests in `tests/test_flag_env.py`, both added on this branch. The browser checks were re-run on the merged build; the URL auto-launch (`?q=`, `?mode=lecture`, `?lecture=1`) was checked separately.
