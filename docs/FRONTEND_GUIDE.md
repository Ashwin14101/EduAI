# EduAI Frontend Learning Guide — From Zero to 3D + Excalidraw + Next.js

> **Who this guide is for:** You already understand Python/FastAPI basics (`BaseModel`, routes, functions, `pytest`). This guide translates **TypeScript, React, Next.js, Three.js 3D graphics, Excalidraw, and Frontend-to-Backend APIs** into plain English using **real lines of code from your EduAI project**.

---

## 1. The Big Picture (How Everything Connects)

When you open EduAI in a browser, four pieces work together:

```mermaid
flowchart LR
    U["Student Browser<br/>(HTML + CSS + React JS)"] -->|"1. Renders 3D WebGL"| T["Three.js Scene<br/>(EduScene3D.tsx)"]
    U -->|"2. Renders Chalkboard"| E["Excalidraw Canvas<br/>(EduWhiteboard.tsx)"]
    U -->|"3. HTTP fetch() JSON"| F["FastAPI Backend<br/>(port 8000)"]
    F -->|"4. Returns AI Hints / Board State"| U
```

### Your Exact `frontend/` File Map

| File | Role in Plain English |
| :--- | :--- |
| `package.json` | Like Python's `pyproject.toml` — lists npm libraries (`next`, `react`, `three`, `katex`, `@excalidraw/excalidraw`) and scripts (`build`, `typecheck`). |
| `tsconfig.json` | TypeScript compiler rules (`strict: true`, and `@/*` shortcut pointing to `./src/*`). |
| `next.config.mjs` | Next.js framework settings (`distDir` isolation so dev and production builds never overwrite each other). |
| `src/app/globals.css` | Global colors (`--bg`, `--accent`), typography (`--font-mono`, `--font-serif`), card hover animations, and scanline styling. |
| `src/app/layout.tsx` | The **outer picture frame** shared across every page (`<nav>` bar at top, `<footer>` at bottom). |
| `src/app/page.tsx` | Home page (`/`) — assembles the Mode Switcher, 6-Act Timeline, 3D Loss Explorer, Chalkboard, and Personalization Panel. |
| `src/app/materials/page.tsx` | Materials page (`/materials`) — Concept Packs and PDF upload UI. |
| `src/app/about/page.tsx` | About page (`/about`) — BKT, Thompson Sampling, and architecture overview. |
| `src/app/settings/page.tsx` | Settings page (`/settings`) — Feature flags and DB/Redis topology cards. |
| `src/components/3d/EduScene3D.tsx` | Interactive Three.js 3D math surface (`Paraboloid`, `Saddle Point`, `Multi-modal`), live gradient arrow, descent particle, and confetti. |
| `src/components/board/EduWhiteboard.tsx` | Dark-themed Excalidraw MIT canvas + KaTeX pinned formula + Mermaid diagram injector + Circle-to-Ask interrupt bar. |
| `src/components/personalization/PersonalizationPanel.tsx` | Connects student preferences (`learningStyle`, `analogyDomain`, `masteryScore`) to FastAPI personalization routes. |

---

## 2. Layer 1: TypeScript (Python Type Hints, Enforced Early)

JavaScript by itself lets you pass a string where a number is expected, and only crashes later when a student clicks a button. **TypeScript = JavaScript + strict type checking before the website ever runs.**

### A. Union Types (`|`) — Exact Allowed Choices
Instead of allowing *any* arbitrary string (where a typo like `"3D"` breaks an `if` check), TypeScript locks variables to an exact list:

```typescript
// From src/app/page.tsx (line 22)
type WorkspaceMode = "3d" | "chalkboard" | "split";

// From src/components/3d/EduScene3D.tsx (line 10)
export type SurfaceType = "elliptical" | "saddle" | "multimodal";
```
If you try `setWorkspaceMode("2d")`, `tsc --noEmit` catches the typo immediately in your editor.

### B. Interfaces (`interface`) — Like Python's Pydantic `BaseModel`
In FastAPI you write `class FeedbackRequest(BaseModel):` to define a JSON contract. In TypeScript you write an `interface`:

```typescript
// From src/app/page.tsx (lines 25-32)
interface ActInfo {
  id: ActId;
  title: string;
  subtitle: string;
  latexAnchor: string;
  provenance: string;
  description: string;
}
```

### C. Optional Props (`?`) and Function Types
```typescript
// From src/components/3d/EduScene3D.tsx (lines 12-16)
export interface EduScene3DProps {
  initialSurface?: SurfaceType; // '?' means optional — defaults to "elliptical" if omitted
  initialLr?: number;           // Optional — defaults to 0.25
  onStepComplete?: (stats: { step: number; loss: number; gradNorm: number; converged: boolean }) => void;
}
```
- `void` means *"this callback function performs an action (updating telemetry) and returns nothing."*

### D. Path Aliases (`@/...`)
In `tsconfig.json` (lines 25–29): `"@/*": ["./src/*"]`.
That is why `src/app/page.tsx` can cleanly write:
```typescript
import { EduScene3D } from "@/components/3d/EduScene3D";
```
instead of ugly relative paths like `../../components/3d/EduScene3D`.

---

## 3. Layer 2: React (Components, Props & The 4 Hooks)

### A. Components & JSX
In React, **a component is just a TypeScript function whose name starts with a Capital Letter and returns HTML-like UI (JSX)**.
```tsx
// Parent (page.tsx) passes data IN via attributes called "Props":
<EduWhiteboard
  sessionId="session-gradient-descent"
  pinnedLatex={pinnedLatex}
  height={workspaceMode === "split" ? "560px" : "640px"}
/>
```
**Golden Rule of React Data Flow:**
- **Props flow DOWN** from parent (`page.tsx`) to child (`EduWhiteboard`). A child should never mutate its own props directly.
- **Callbacks flow UP**: When `PersonalizationPanel` loads a new formula, it calls `onApplyFormula?.(generated.anchorFormula)`, which tells `page.tsx` to update `pinnedLatex`, which then flows back down into `EduWhiteboard`!

### B. The 4 React Hooks Used in EduAI

Hooks are special functions starting with `use` that give components memory and lifecycle powers:

| Hook | Mental Model | Real EduAI Example | Why We Need It |
| :--- | :--- | :--- | :--- |
| **`useState`** | **Visible Memory** (redraws UI when changed) | `const [learningRate, setLearningRate] = useState<number>(0.25);` | Moving the slider updates `learningRate` and forces React to redraw the number + KaTeX formula on screen. |
| **`useRef`** | **Silent Storage Box** (does NOT redraw UI) | `const cameraRef = useRef<THREE.PerspectiveCamera \| null>(null);` | At 60 frames/sec in 3D, you do **not** want React re-rendering the entire HTML DOM every millisecond. `useRef` holds Three.js objects & the DOM `<div ref={mountRef}>` silently. |
| **`useEffect`** | **On-Load / Cleanup Trigger** | Fetching `/health` once on mount (`page.tsx:103`), or creating & destroying the WebGL canvas (`EduScene3D.tsx:136`). | The return function `return () => { renderer.dispose(); }` cleans up GPU memory when you switch tabs! |
| **`useCallback`** | **Stable Function Cache** | `const evaluateLoss = useCallback(..., []);` | Prevents React from re-creating helper functions on every render and triggering unnecessary `useEffect` loops. |

---

## 4. Layer 3: Next.js App Router (`layout.tsx`, Server vs Client, `{ ssr: false }`)

React alone is just UI components. **Next.js** adds routing, page frames, fast bundling, and server rendering.

### A. Folder-Based Routing (`src/app/`)
Every `page.tsx` file automatically becomes a URL route:
- `src/app/page.tsx` $\rightarrow$ `http://localhost:3005/`
- `src/app/materials/page.tsx` $\rightarrow$ `http://localhost:3005/materials`
- `src/app/about/page.tsx` $\rightarrow$ `http://localhost:3005/about`
- `src/app/settings/page.tsx` $\rightarrow$ `http://localhost:3005/settings`

Meanwhile, `src/app/layout.tsx` wraps **all** of them with `<nav>` and `<footer>`, placing whichever page you visit inside `{children}`.

### B. Server Components vs `"use client"` (Crucial!)
In Next.js 15 App Router, **every file is a Server Component by default**:

1. **Server Components** (`layout.tsx`, `materials/page.tsx`, `settings/page.tsx`):
   - Run in Node.js (can render super fast static HTML).
   - **Cannot** use `useState`, `useEffect`, `onClick`, `window`, or `<canvas>`.
2. **Client Components** (`"use client";` on line 1 of `page.tsx`, `EduScene3D.tsx`, `EduWhiteboard.tsx`, `PersonalizationPanel.tsx`):
   - Sent as JavaScript to run inside the student's browser.
   - Required whenever you need clicks, sliders, `window.location.hostname`, Three.js, or Excalidraw.

### C. Why `EduWhiteboard.tsx` Needs `dynamic(..., { ssr: false })`
Even on a `"use client"` file, Next.js pre-renders an initial HTML preview on Node.js during `next build` / first page request. Node.js has **no browser `window` or `document`**.
Libraries like `@excalidraw/excalidraw` expect browser globals immediately on import. Without protection, Next.js crashes with `ReferenceError: window is not defined`.

The fix in `EduWhiteboard.tsx` (lines 9–12):
```tsx
const Excalidraw = dynamic(
  async () => (await import("@excalidraw/excalidraw")).Excalidraw,
  { ssr: false } // Skip Node.js pre-render; load only inside the real browser!
);
```

---

## 5. Layer 4: How 3D Animation Works (`Three.js` in `EduScene3D.tsx`)

Think of Three.js like directing a movie in real time inside `mountRef`:

```mermaid
flowchart TD
    S["THREE.Scene<br/>(The 3D Stage)"] --> M["Surface Mesh<br/>(PlaneGeometry bent by J(θ) + vertexColors)"]
    S --> P["Yellow Sphere<br/>(Current θ_t)"]
    S --> A["Red ArrowHelper<br/>(Direction -∇J)"]
    S --> L["Yellow Trajectory Line<br/>(θ_0 → θ_1 → ... → θ_t)"]
    C["THREE.PerspectiveCamera<br/>(Spherical Orbit: radius, theta, phi)"] --> R["THREE.WebGLRenderer<br/>(Draws 60fps onto canvas)"]
    S --> R
```

### How Each Piece Works Step by Step:
1. **Building the Math Mountain (`buildSurfaceGeometry`)**:
   - Starts with a flat grid (`new THREE.PlaneGeometry(7, 7, 48, 48)` — 48×48 grid tiles) rotated flat onto the floor (`geometry.rotateX(-Math.PI / 2)`).
   - Loops through every grid vertex `(x, y)` and lifts its vertical height `z` using `evaluateLoss(x, y, surface)`:
     - `"elliptical"`: $J = 0.5(x^2 + 2.5y^2)$ (smooth bowl)
     - `"saddle"`: $J = 0.4(x^2 - y^2)$ (rises one way, drops the other)
     - `"multimodal"`: wavy double-well with local minima
   - Colors low valleys **cyan** (`#00d4b8`), mid-slopes **amber** (`#ffb700`), and high peaks **red** (`#ef4444`).
2. **Mouse Orbit Controls**:
   - `handleMouseDown` / `handleMouseMove` track pixel drag distance (`deltaX`, `deltaY`) and update spherical angles `(theta, phi)`.
   - `handleWheel` changes `radius` (zoom in/out).
   - `updateCameraPosition()` converts `(radius, theta, phi)` into `(x, y, z)` coordinates and calls `camera.lookAt(0, 0.5, 0)`.
3. **Gradient Descent Loop (`stepDescent`)**:
   - Computes gradient $(g_x, g_y) = \nabla J(\theta_t)$.
   - Applies $\theta_{t+1} = \theta_t - \eta \nabla J(\theta_t)$.
   - Updates `particleRef.current.position`, appends the point to `trajectoryLineRef`, points `gradArrowRef` along `(-gx, 0, -gy)`, and launches `confetti(...)` if $\|\nabla J\| < 0.06$!

---

## 6. Layer 5: How the Frontend Talks to FastAPI

Look at what happens when you click **"Generate Personalized Pack"** in `PersonalizationPanel.tsx`:

```mermaid
sequenceDiagram
    participant UI as Browser (PersonalizationPanel.tsx)
    participant CORS as FastAPI CORSMiddleware (main.py)
    participant API as POST /api/v1/personalization/materials
    participant Fallback as Local Try/Catch Fallback

    UI->>UI: resolveApiBase() reads window.location.hostname (:8000)
    UI->>CORS: POST JSON { subject, topic, subgoal, profile }
    alt Backend Online & Valid
        CORS->>API: Origin allowed by allow_origin_regex
        API-->>UI: 200 OK { title, personalized_hook, explanation_steps, key_formula_latex, difficulty_level }
        UI->>UI: Updates Material Card + updates Pinned KaTeX on Whiteboard
    else Backend Offline / OmniRoute Down
        UI->>Fallback: catch() triggers seamlessly
        Fallback-->>UI: Renders adaptive fallback card so UI never breaks
    end
```

### Important Integration Lessons:
1. **Payload Contract Match**: FastAPI Pydantic models (`PersonalizedMaterialRequest`, `FeedbackRequest`) require exact nested JSON shapes (`profile: { student_id, preferred_lang, learning_style, analogy_domain, mastery_level }`). Any field mismatch returns `422 Unprocessable Entity`.
2. **Dynamic Host (`localhost` vs `127.0.0.1`)**: Never hardcode only `http://localhost:8000`. Using `window.location.hostname` guarantees requests match the exact hostname in your browser address bar, and `allow_origin_regex` in `backend/app/main.py` allows any localhost port (`3000`, `3005`, etc.).

---

## 7. Styling (`globals.css`) & CSS Variables

Instead of repeating hex colors everywhere, `src/app/globals.css` defines CSS variables inside `:root`:
- `--bg: #0a0a0b` (deep obsidian background)
- `--card: #18181b` (elevated card surface)
- `--accent: #ffb700` (amber highlight)
- `--font-mono`, `--font-serif`, `--font-sans`

**Animation classes built into `globals.css`:**
- `.reveal` + `.reveal-1`..`reveal-6`: Smooth staggered `fadeUp` entrance when switching pages.
- `.card:hover`: Top amber gradient bar (`transform: scaleX(1)`) + subtle `translateY(-4px)` lift.
- `@media (prefers-reduced-motion: reduce)`: Automatically disables heavy motion for accessibility.

---

## 8. Commands & Troubleshooting Cheat Sheet

### Essential Commands (Run inside `frontend/`)
| Command | What It Does | When to Run |
| :--- | :--- | :--- |
| `pnpm typecheck` (`tsc --noEmit`) | Checks all TypeScript types **without** creating build files. | Right after editing any `.ts` / `.tsx` file. |
| `NEXT_DIST_DIR=.next-prod pnpm build` | Compiles production JS/CSS bundles + verifies SSR into `.next-prod/`. | Before deploying or running `next start`. |
| `NEXT_DIST_DIR=.next-prod ./node_modules/.bin/next start -p 3005` | Serves the fast pre-built `.next-prod` app on port `3005`. | To preview the production website. |
| `pnpm dev` (`next dev`) | Starts hot-reloading development server into `.next/`. | When actively editing UI code (never run `next build` into the same folder while `next dev` is running!). |

### 4 Common Errors & Instant Fixes
1. **`ReferenceError: window is not defined`**
   - *Cause:* A browser-only library (Three.js canvas, Excalidraw) ran during Node.js server rendering.
   - *Fix:* Put `"use client";` at line 1, keep `window` / `document` inside `useEffect`, or wrap component with `dynamic(..., { ssr: false })`.
2. **`Cannot find module './164.js'` (`500 Internal Server Error`)**
   - *Cause:* `next dev` and `next build`/`next start` wrote into the same `.next/` folder simultaneously.
   - *Fix:* Use separate `distDir` (`NEXT_DIST_DIR=.next-prod` in `next.config.mjs`) or wipe `.next` (`rm -rf .next`) before rebuilding cleanly.
3. **`EADDRINUSE: address already in use :::3000`**
   - *Cause:* Another server is already listening on port `3000`.
   - *Fix:* Run on another free port (`-p 3005`) or stop the old server.
4. **Backend API returns `422` or CORS Error**
   - *Cause:* Frontend JSON keys don't match Pydantic fields, or browser origin port isn't in FastAPI `CORSMiddleware`.
   - *Fix:* Open Browser DevTools (`Cmd + Option + I`) $\to$ **Network** tab $\to$ inspect the exact failed request payload and response!

---

## 9. Recommended 3-Step Practice Exercises

1. **Beginner (TypeScript + Props):** Change the default active tab in `src/app/page.tsx` from `"split"` to `"3d"`, run `pnpm typecheck`, and verify zero errors.
2. **Intermediate (3D Math):** In `src/components/3d/EduScene3D.tsx`, inspect `evaluateLoss` and `evaluateGrad`. Try dragging Learning Rate $\eta$ to `0.95` on the Paraboloid surface and watch how step size affects convergence vs divergence.
3. **Full-Stack (Frontend $\leftrightarrow$ Backend):** Open DevTools Network tab, click **"Socratic Hint"** in `PersonalizationPanel`, and watch the JSON payload travel to `POST /api/v1/personalization/feedback` and return a personalized response.
