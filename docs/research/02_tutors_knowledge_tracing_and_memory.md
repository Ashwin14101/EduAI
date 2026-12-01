# Research Analysis 02 — Open-Source AI Tutors, Knowledge Tracing & Learner Memory

*Source: Research Subagent Track 2 (verified via live web search on 2026-11-19).*

## 1. Key Findings
- **Open-Source AI Tutors:**
  - `HKUDS/DeepTutor` (Apache-2.0, ~60k+ stars) uses a Python backend + TS/React UI with an inspectable 3-tier memory (**L1 raw interaction trace -> L2 session summary -> L3 mastery profile**) plus GraphRAG/LightRAG & MCP tools.
  - `Open-TutorAi/open-tutor-ai-CE` (BSD-3-Clause, ~118 stars) pairs FastAPI + SvelteKit + Ollama local LLMs + Docker Compose GPU overlays + onboarding hooks.
  - `Li-Evan/BloomTutor` (MIT, ~310 stars) implements a compact Socratic "2 Sigma" adaptive tutor loop.
  - `YANGWU001/TASA` (`arXiv:2511.15163`, AAAI 2026 Workshop) integrates cognitive forgetting curves with KT mastery (`LPKT`/`DKT`/`AKT`) for math tutoring, **but carries a non-OSI research-only notice** (study methodology only; do not copy code).
  - Neither `StepTutor` nor a "Menon Lab `DeepTutor`" resolved to a verified mainstream repo/paper.
- **Knowledge Tracing Libraries & Datasets:**
  - `pykt-team/pykt-toolkit` (MIT, ~450+ stars) is the active PyTorch DLKT standard (`examples/data_preprocess.py` + 15+ neural KT models: `DKT`, `DKT+`, `DKT-Forget`, `DKVMN`, `SAKT`, `SAINT`, `AKT`, `simpleKT`, `GKT`, `IEKT`).
  - `CAHLR/pyBKT` (MIT, ~250+ stars, `arXiv:2105.00385`) exposes `Model(seed=42).fit(...)` with a C++/Eigen E-step (~0.54s), **but** `setup.py` catches compilation errors with a bare `except:` and silently falls back to pure Python (`~550x` slower). Under modern `pip`/`uv` isolated builds on Python 3.12 / NumPy 2.x, it also hits `ValueError: setting an array element with a sequence` in `EM_fit.py`.
  - `seewoo5/KT` (~90 stars, ~0.80–0.81 AUC on `ASSISTments2009`) is **archived** with no root license.
  - `ASSISTments 2009-2010` Skill Builder (~4,217 students, ~346,860 interactions, 123 skills) has a permissive **CC BY 4.0** Figshare mirror (`doi:10.6084/m9.figshare.25309000`), whereas `EdNet` (784,309 students, ~131.4M interactions) is **CC BY-NC 4.0** (non-commercial restriction).
- **Learner Memory & Name Collision:**
  - `mem0ai/mem0` (Apache-2.0) runs hybrid vector + BM25 + graph memory with LLM fact lifecycle (`ADD`/`UPDATE`/`DELETE`/`NOOP`) over PostgreSQL `pgvector`. It complements—not replaces—relational BKT mastery tables.
  - **Name Collision (`arXiv:2510.04648`, AAAI 2026 Workshop):** *"EduPersona: Benchmarking Subjective Ability Boundaries of Virtual Student Agents"* (Buyuan Zhu et al.) benchmarks **simulated student agents** (10 Big Five personas, 1,308 dialogue rounds). Our student-facing verified tutor must brand as **EduPersona Maths Mentor** and disambiguate explicitly.

## 2. Verified Resource Table
| Resource | URL | Type | License / Status | Integration Decision |
| :--- | :--- | :--- | :--- | :--- |
| HKUDS/DeepTutor | https://github.com/HKUDS/DeepTutor | Tutor Framework | Apache-2.0 / Active | Study L1/L2/L3 memory architecture. |
| TASA (`arXiv:2511.15163`) | https://github.com/YANGWU001/TASA | Research Prototype | Research-only (non-OSI) | Study forgetting + KT prompt fusion only. |
| Open TutorAI CE | https://github.com/Open-TutorAi/open-tutor-ai-CE | Tutor App | BSD-3-Clause / Active | Study FastAPI + Ollama + onboarding UX. |
| BloomTutor | https://github.com/Li-Evan/BloomTutor | Socratic Tutor | MIT / Active | Study Socratic prompt loop. |
| pykt-toolkit | https://github.com/pykt-team/pykt-toolkit | DLKT Library | MIT / Active (PyPI) | Integrate for offline `ASSISTments 2009` AUC evals. |
| CAHLR/pyBKT | https://github.com/CAHLR/pyBKT | BKT Library | MIT / Semi-active | **Avoid in runtime**; replace with `<60`-line native BKT. |
| seewoo5/KT | https://github.com/seewoo5/KT | PyTorch KT | No license / Archived | **Avoid** (superseded by `pykt-toolkit`). |
| ASSISTments 2009–2010 | https://doi.org/10.6084/m9.figshare.25309000 | KT Dataset | CC BY 4.0 mirror | Integrate for KT validation. |
| EdNet | https://github.com/riiid/ednet | KT Dataset | CC BY-NC 4.0 | Avoid for commercial tracks. |
| mem0ai/mem0 | https://github.com/mem0ai/mem0 | Agent Memory | Apache-2.0 / Active | Integrate for episodic/style preferences only. |
| EduPersona (`2510.04648`) | https://arxiv.org/abs/2510.04648 | Benchmark | AAAI 2026 Workshop | Cite & differentiate clearly. |

## 3. Architecture Decisions
- Write a clean, inspectable **4-parameter BKT + exponential time-decay** updater directly in Python/NumPy (`<60` lines) backed by PostgreSQL tables.
- Use `pykt-toolkit` strictly offline in `backend/evals/` to benchmark against `DKT`/`AKT`/`simpleKT` on `ASSISTments 2009`.
- Use `mem0` (`pgvector`) only for conversational preferences (`"prefers brief Hinglish intuition"`), never for numerical skill mastery or mistake counts.
