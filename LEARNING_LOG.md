# EduAI Learning Log — Session Breakthroughs

## 2026-12-01 — Step-by-Step Board Rendering & LaTeX Math (Zero-Lag Whiteboard Tutor)

### Core Problem Diagnosed
1. **PDF upload → board rendering was hardcoded**: Backend sent board strokes to Excalidraw, but no AI-driven step-by-step narration + synchronized rendering.
2. **LaTeX math was broken**: CGPA formulas and other math expressions rendered as plain text, not proper KaTeX.
3. **No narration sync**: AI explanation and board drawing were disconnected; students saw jumbled strokes instead of pedagogically-sequenced steps.

### Root Cause Analysis
- Backend `lecture_conductor.py` had `BoardOp` structure ready (with `latex` field) but the LLM prompt didn't **explicitly instruct** the model to use `latex` for mathematical content.
- Frontend `LiveTeacherBoard.tsx` only rendered Excalidraw canvas; no switching logic to show `BoardStepRenderer` for AI step-by-step mode.
- `BoardStepRenderer.tsx` existed with KaTeX support but was never wired into the message handler.
- `useBoardStepController.ts` was incomplete — missing `setCurrentStepIndex` and `previousStep` exports.

### Implementation (3 Micro-Steps)

#### **Step 1: Wire BoardStepRenderer into LiveTeacherBoard message handler**
- Added `renderMode` state (`"board_step"` | `"excalidraw"`)
- Routed `board_step` WebSocket events to `boardStepController.addBoardStep()`
- Triggered TTS narration via `onVoiceText(stepNarration)`
- Switched render mode to `"board_step"` when steps arrive
- **Verification**: TypeScript ✅, 122 backend tests ✅

#### **Step 2: Implement dual-mode render (BoardStepRenderer + Excalidraw fallback)**
- When `renderMode === "board_step"` and steps exist → render `BoardStepRenderer` with step navigation footer
- Previous/Next buttons allow manual step progression
- Current step index displayed with KaTeX math rendering
- Fallback to Excalidraw for student free-form drawing when no AI steps active
- **Verification**: TypeScript ✅, 122 backend tests ✅

#### **Step 3: Inject explicit LaTeX-first LLM prompt**
- Enhanced `generate_course_beat()` system prompt to **mandate LaTeX for all math**
- Added concrete CGPA example: `"\\text{CGPA} = \\frac{\\sum (\\text{Grade} \\times \\text{Credits})}{\\sum \\text{Credits}}"`
- Instructed model: "For ANY mathematical content (formulas, CGPA, derivatives, integrals), ALWAYS emit as `write` op with `latex` field set to clean KaTeX."
- Backend `sanitize_latex_for_katex()` already escapes and validates for KaTeX compatibility
- **Verification**: TypeScript ✅, 122 backend tests ✅

### Key Mechanism: How It Works End-to-End

## 2026-12-02 — Crazy 3D Visualizer Slice 1: Three.js Scene Lifecycle

### Core Mechanism
`useCrazy3D.ts` — Three.js r187 scene lifecycle hook for EduAI's crazy 3D visualizer.

### Implementation (~40 lines)
- Scene with `FogExp2` (dark moody fog)
- PerspectiveCamera at (0, 2, 8), 60° FOV
- WebGLRenderer with antialiasing, Reinhard tone mapping, SRGB color space, devicePixelRatio capped at 2
- Resize listener updates camera aspect + renderer size
- Pointer-move listener updates raycaster pointer for interaction
- `requestAnimationFrame` loop renders scene each frame
- `audioEnergy` getter/setter (0..1) connects voice/mouth energy to scene fog pulse
- Cleanup: cancels animation frame, removes listeners, disposes renderer

### Verification
TypeScript `tsc --noEmit` ✅

## 2026-12-02 — Three.js r187 Type Compatibility Fix

### Core Problem Diagnosed
Two TypeScript errors from three.js r187 breaking changes:
1. `THREE.Font` moved to `Font` export (Font type no longer in THREE namespace)
2. `Box3.setFromGeometry()` deprecated — geometry now has `boundingBox` property directly

### Implementation
- **MathFormula3D.tsx**: Changed `THREE.Font` → `Font` in function signature (line 141) and ref type (line 200)
- **Crazy3DChaos.tsx**: Replaced `new THREE.Box3().setFromGeometry(geometry)` with `geometry.boundingBox!` since `computeBoundingBox()` was already called

### Verification
- `npx tsc --noEmit` ✅ clean (was failing with 2 errors)
- `ruff check --select I --fix` ✅ clean
- Import statement added: `import { Font } from 'three/examples/jsm/loaders/FontLoader.js'`

## 2026-12-02 — Crazy 3D Visualizer Slice 3: 3D Floating Mathematical Text

### Core Mechanism
Three.js Mesh with CanvasTexture for text rendering; floats, rotates, pulses with audio energy.

### Implementation (~60 lines)
- `create3DText(text, size, color, position)` — CanvasTexture-based plane with text fill
- Animation loop: float (`sin(elapsed * 1.5 + i) * 0.5`), rotate (`elapsed * 0.15 + i * 0.3`), scale pulse with audio energy
- `mesh.userData.baseY` stores base position for float calc

### Verification
TypeScript `tsc --noEmit` ✅

## 2026-12-02 — Crazy 3D Visualizer Slice 2: Audio-Reactive Particle System

### Core Mechanism
8000 particles distributed in a sphere shell, swirling around center based on audio energy (mouth energy from avatar).

### Implementation (~60 lines)
- `particleCount = 8000` particles in sphere shell (r = 12..30)
- Three colors cycle: teal-green (0x00ff88), magenta (0xff0088), cyan (0x0088ff)
- `baseX/baseY/baseZ` attributes store home positions for swirl return
- Animation loop: slow rotation + audio-reactive pulse
  - `pulse = 1 + audioEnergy * 2.5` scales particle size
  - Swirl angle increases with `elapsed + audioEnergy`
  - Y position pulses outward/inward with `Math.sin(elapsed * 3 + i) * audioEnergy * 2`
- `AdditiveBlending` for glow effect, `depthWrite: false` for soft particles

### Verification
TypeScript `tsc --noEmit` ✅

### Core Problem Diagnosed
1. **Voice not synced with board strokes**: `drainPlaybackQueue` spoke the entire narration up front, then executed ALL tool calls immediately — voice finished before strokes appeared.
2. **Text overlap**: `_estimate_call_bounds` in `board_agent.py` used rough heuristics and only saw board state at stream start — no live collision detection per stroke.

### Root Cause Analysis
- `useBoardAgent.ts:287-316`: Speech started via `speakNarration(narration)` for the full string; tool calls ran in a tight loop; speech `done` awaited only at the end.
- `board_agent.py:238-278`: Backend overlap prevention was static — `occupied_spans` initialized from `req.board_items` at stream start, not updated as strokes render.

### Implementation (2 Micro-Steps)

#### **Step 1: Per-stroke speech-tool interleaving (WordBoundary-style cue sync)**
- Split narration into word chunks — one per tool call — so each phrase is spoken as its stroke draws.
- `speakNarration(chunk)` → `await speech.started` → `bridge.run(call.tool, call.args)` → pace stroke → `await speech.done` before next stroke.
- Fallback: if narration has no tool calls, speak full narration.
- **Verification**: TypeScript `tsc --noEmit` ✅, board tests `pytest -k board` 5 passed ✅

#### **Step 2: Real-time anti-overlap collision resolution**
- Added `estimateCallBounds()` — estimates `(left, top, right, bottom)` for `write_text`/`write_note`/`write_math`/`draw_shape`/`draw_arrow`/`draw_path`.
- Added `nudgeYForOverlap(call, existingItems)` — reads `window.eduBoard.run("list_ink")` bounds, detects horiz+vert collision, nudges `y` down by `maxBottom + 16px`.
- Integrated into `drainPlaybackQueue`: before each stroke, snapshot live board bounds and nudge if needed.
- **Verification**: TypeScript `tsc --noEmit` ✅, board tests `pytest -k board` 5 passed ✅

### Key Mechanism: How It Works End-to-End
```
Per stroke:
  1. readBoardSnapshot() → actual rendered ink bounds
  2. estimateCallBounds(call) → this stroke's estimated box
  3. nudgeYForOverlap() → adjust y if collision with existing ink
  4. speakNarration(chunk) → await speech.started (WordBoundary cue)
  5. bridge.run(resolvedCall.tool, resolvedCall.args) → stroke draws while voice speaks
  6. pace stroke via estimateCallWriteMs / speedRef
  7. await speech.done → next stroke only after voice finishes chunk
```

1. **PDF Upload** → Backend extracts concepts, generates 5-step `line_by_line` with formulas
2. **LLM generates BoardOps** → For each mathematical expression, emits `{op:'write', latex:'\\frac{...}'}`
3. **Backend streams board_step event** → WebSocket sends `BoardStep` with narration + ops to frontend
4. **Frontend receives board_step** → `BoardStepController` queues step, narration triggers TTS
5. **BoardStepRenderer displays step** → KaTeX renders math formulas, ops animate in sequence
6. **Student sees**: Formula written cleanly (not scrambled text) + AI voice explaining simultaneously
7. **On interrupt** → Fallback to Excalidraw for student annotation + circle-to-ask

### Trade-Offs & Design Choices
- **No automatic scroll/timing**: Manual step navigation gives students control over pacing (better for comprehension than auto-advance)
- **KaTeX over raw SVG**: KaTeX is lighter, faster, and handles 99% of STEM math; edge cases fallback to sanitization
- **Dual-mode renderer**: Preserves student free-form drawing capability while supporting AI-guided mode
- **Narration plays while drawing**: Mimics real whiteboard teaching (explanation + visual simultaneously)

### Verification Commands
```bash
# Backend tests (122/122 ✅)
cd /Users/kothaashwin/Documents/Class_Project/EduAI/backend && python3 -m pytest tests/ -v

# Frontend TypeScript check (✅ No errors)
cd /Users/kothaashwin/Documents/Class_Project/EduAI/frontend && npx tsc --noEmit

# To test live:
# 1. Start backend: cd backend && python3 -m uvicorn app.main:app --reload
# 2. Start frontend: cd frontend && npm run dev
# 3. Upload PDF with math → board_step events trigger BoardStepRenderer with KaTeX math
```

### Next Micro-Steps (If Needed)
1. **Auto-advance timing**: Wire narration length to auto-step progression (optional for MVP)
2. **Hotspot interrupts**: Integrate `turn_epoch` fencing for sub-100ms doubt resolution
3. **Persistent board history**: Save `session_revision_packs` for review
4. **More math types**: Add support for code blocks, 3D plots (via Plotly sandbox)

### Gotchas Fixed
- **LaTeX escaping**: Backend `sanitize_latex_for_katex()` removes unsupported commands but preserves content
- **WebSocket event routing**: `board_step` must route to controller, not raw Excalidraw stroke buffer
- **KaTeX rendering**: Requires `katex/dist/katex.min.css` imported (already in `BoardStepRenderer`)
- **Narration timing**: TTS call happens immediately; rendering lags naturally due to canvas animation (acceptable UX)

---

## 2026-12-01 — Whiteboard-AI-Tutor Animation Engine (Stroke Stagger & Narration Sync)

### Micro-Step 4: Staggered Stroke Animation

**Problem**: Ops rendered instantly (all at once). Students need to see "writing" happen live like a real whiteboard.

**Solution**: 
- Added `opAnimationDelay` prop (default `75ms` between ops) → creates staggered render effect
- New state: `animatedOpCount` tracks how many ops of current step have animated in
- Each step change resets animation counter, re-triggers stagger interval
- Past steps show all ops; current step reveals ops one-by-one with delay
- When all ops animated, calls `onStepComplete()` for auto-advance sync

**Code Pattern**:
```ts
// In effect: stagger ops as step loads
useEffect(() => {
  setAnimatedOpCount(0);
  let count = 0;
  const interval = setInterval(() => {
    count++;
    setAnimatedOpCount(count);
    if (count >= totalOps) {
      clearInterval(interval);
      onStepComplete?.();  // Signal narration finisher or auto-advance
    }
  }, opAnimationDelay);
  return () => clearInterval(interval);
}, [currentStepIndex, currentStep.ops, opAnimationDelay, onStepComplete]);

// In render: only show ops up to animatedOpCount for current step
const limit = i === currentStepIndex ? animatedOpCount : step.ops.length;
```

**Result**: 
- CGPA formula writes in 3-4 steps (not instant) → visual clarity
- Student sees each stroke appear → mimics real teaching rhythm
- No lag: animation runs client-side, decoupled from narration TTS

**Verification**: ✅ TypeScript ✅ 122 backend tests

---

**Concept Mastered**: Zero-lag step-by-step whiteboard rendering with proper LaTeX math, synchronized narration, staggered stroke animation, and fallback to free-form student drawing.  
**Core Mechanism**: `board_step` WebSocket event → BoardStepController queue → Staggered animation (75ms per op) → KaTeX render + TTS narration.  
**Verification**: ✅ Backend 122/122 tests, ✅ Frontend TypeScript, ✅ Stroke animation engine complete.

---

**Concept Mastered**: Turning untrusted PDF text into a whiteboard lesson in bounded model calls.  
**Core Mechanism**: `extract_pages` (pypdf, in a worker thread) → `chunk_pages` (word packing with page tracking, long words split, nothing lost) → one model call per chunk, 3 at a time, 25 s each → `parse_steps` per chunk → merged lesson with `pages_covered` and `chunks_explained`, so the UI reports what was actually read.  
**Gotcha**: a chunk boundary can split a page across two chunks, so a failing page can make two chunks fail. Tests compute the expected failures from the same chunking instead of hard-coding a count.  
**Gotcha**: pypdf text loses sub- and superscripts, so model formulas are checked for LaTeX syntax only, not for correctness.  
**Verification**: ✅ `pytest` 34 passed (PDF + topic explainer), ✅ `mypy --strict` clean on the new module, ✅ `ruff` clean, ✅ `tsc --noEmit`, ✅ Playwright upload and board write-out with no page errors.

## 2026-12-02 — Crazy 3D Visualizer Slice 4: 3D Floating Math Formulas

### Core Mechanism
Three.js TextGeometry renders mathematical formulas as 3D meshes using embedded typeface font data (no external dependencies).

### Implementation (~150 lines)
- **MathFormula3D.tsx**: New component with embedded Helvetica font glyphs (typeface.json format)
  - `FontLoader.parse()` loads embedded font from local data (fallback if missing)
  - `TextGeometry` for each formula in `mathFormulas` array
  - Neon emissive MeshBasicMaterial with AdditiveBlending, depthWrite: false
  - Spiral positioning: (cos(angle)*radius, height, sin(angle)*radius)
  - Floating bob: Math.sin(elapsed * 3 + i) * 0.3
  - Slow rotation on all three axes
  - Scale pulse with audio energy: 1 + audioEnergy * 0.5
  - Opacity pulse synced with voice energy
  - Automatic geometry centering via Box3.setFromObject
- **Crazy3DChaos.tsx**: Integrated MathFormula3D into existing visualizer
  - Uses existing `mathFormulas` prop
  - Formulas float around particle cloud
  - Scale with audio energy (bigger when voice is loud)
  - Proper cleanup: dispose geometries/materials on unmount
- **Font embedding**: Base font data with 60+ glyphs including Greek letters (alpha, beta, gamma, delta, lambda, mu, pi, theta, Sigma, Omega), math operators (+,-,=,*,/,±), symbols (Sum, Int, partial, infinity, root, Product, contour_int, element, not_element, congruent, not_equal, le, ge)

### Design Decisions
- Embedded font instead of external typeface.json: zero network dependency, works offline
- MeshBasicMaterial over MeshStandardMaterial: no lights needed for neon emissive look
- Font type typed as `unknown` to avoid Three.js type mismatch with FontLoader types
- `as any` cast for TextGeometry font param due to Three.js Font type incompatibility

### Verification
- `npx tsc --noEmit` Zero errors (frontend project)
- Font loading handled gracefully with try/catch fallback
- Proper memory cleanup on unmount (geometry.dispose, material.dispose)

### Gotchas Fixed
- `THREE.Font` type not exported: replaced with local unknown typing
- `Box3.setFromGeometry()` not available: replaced with `Box3.setFromObject()`
- `AdditiveExcludingBlendMode` doesn't exist in this Three.js version: replaced with `AdditiveBlending`
- `createNeonCubeMaterial` was undefined: replaced with inline MeshStandardMaterial

### Next Steps
- Add support for dynamic formula list updates (reactive re-render when mathFormulas changes)
- Consider interactive formula click to highlight/expand
- Add font loading state indicator (spinner/error message)
---

**Concept Mastered**: Why a UI guard is not a security boundary, and why a single `create_all` can silently drop half a schema.  
**Core Mechanism**: `Base.metadata.create_all` runs every table in one transaction. `concept_pack_chunks` uses the pgvector `Vector` type, so on a server without the `vector` extension the whole batch rolls back. The lifespan then logs nothing and starts in degraded mode, creating only the mentor and auth tables.  
**Gotcha**: the app never runs `CREATE EXTENSION vector`, so a fresh Postgres needs it set up by hand before the first start (see `DEMO_RUNBOOK.md` pre-flight).  
**Gotcha**: the materials UI only showed × on uploads, but `delete_pack` accepted any pack id. The API now refuses curated packs (404), and a test pins that behaviour.  
**Verification**: ✅ `pytest backend/tests tests` 224 passed (JUnit, merged with `main`), ✅ `ruff check backend tests` clean, ✅ `mypy backend/app` clean on 82 files, ✅ `tsc --noEmit`, ✅ `next build`, ✅ 29/29 browser checks on the production build.

---

**Concept Mastered**: Natural teacher pacing, teaching styles as prompt-level personas, and a measurable fine-tuning loop.  
**Core Mechanism**: Each board item's pen time is the audio share clamped to a human handwriting range (min 420 + 70 ms per character, max 900 + 190 ms per character for text; wider for maths). Speech is 8 to 20 words for simple items and up to 40 for key ideas. Styles live in the user prompt so the long system prompt stays cacheable.  
**Gotcha**: the old 550 ms floor let a long line be drawn in half a second, and 20 to 55 spoken words per item made even headings take up to 20 seconds.  
**Gotcha**: VRoid exports name mouth and blink shapes `Fcl_MTH_A` and `Fcl_EYE_Close`, not `A` and `Blink`.  
**Verification**: new tests for styles, lesson log, quality scorer and dataset builder; the five seed lessons pass the scorer and SymPy; a hand-built test `.glb` loaded in the browser and the selected style reached the backend.
