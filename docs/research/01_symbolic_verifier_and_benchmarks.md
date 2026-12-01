# Research Analysis 01 — Symbolic Math Verification, Parsers & Step-Error Benchmarks

*Source: Research Subagent Track 1 (verified via live web search on 2026-11-19).*

## 1. Key Findings
- **SymPy vs. Math-Verify Security & Parsing:**
  - SymPy's `sympify()` and `parse_expr()` execute Python `eval()` internally—making raw student text an RCE vector (`__import__('os')...`) even with partially scoped `local_dict`/`global_dict`. SymPy 1.13 removed `sympify()`'s arbitrary-object `__repr__` string fallback (deprecated in 1.6).
  - SymPy's `parse_latex()` has two backends: `backend="antlr"` (default, forgiving on partial strings like `x -`) and `backend="lark"` (strict, raises `UnexpectedEOF`, detects ambiguity).
  - `huggingface/Math-Verify` (Apache-2.0) pairs `latex2sympy2_extended` (MIT, ANTLR4) with answer extraction (`\boxed{...}`), domain normalization (sets, intervals, matrices, flipped inequalities), and `SIGALRM`-based `math_verify.utils.timeout`.
- **3-Stage Symbolic Equivalence Pipeline:**
  1. **Canonicalization:** Extract target spans, normalize LaTeX quirks (`\frac13` -> `1/3`), and parse into a SymPy AST (`==` checks structural equality only, so `(x+1)**2 != x**2 + 2*x + 1`).
  2. **Equivalence Testing:** Prove identity via `simplify(a - b) == 0` (exact algebraic reduction, which can hang on complex trig/calculus) or `a.equals(b)` (difference + derivative constancy check + random high-precision point evaluation over `.free_symbols`), with `.subs().evalf()` / `lambdify` numeric fallbacks.
  3. **Subprocess Sandboxing:** Because ANTLR/SymPy simplification can hang or OOM and `SIGALRM` fails outside Unix main threads (and does not stop RCE), execute parsing/CAS inside a low-privilege `multiprocessing` worker with strict character/AST whitelists, memory caps, and wall-clock timeouts.
- **Stepwise Error Benchmarks:**
  - `VtG` (EMNLP 2024, `arXiv:2407.09136`): 1,002 teacher-annotated reasoning chains establishing the *verify-then-generate* tutoring pattern.
  - `PRM800K` (`openai/prm800k`, MIT): ~800k step labels (`+1`, `0`, `-1`) in `.jsonl` (Phase 1 multi-branch + `human_completion`; Phase 2 active-learning singleton completions).
  - `LeanTutor` (AAAI-26, `arXiv:2506.08321`): Autoformalizer -> Proof-Checker -> Next-Step -> NL Hint on PeanoBench (371 proofs); Lean is too heavy for Class 11–12 JEE.
  - `ProcessBench` (ACL 2025, `arXiv:2412.06559`, 3,400 cases) & `VerifyBench` (ICLR 2026, MIT): standardize step-error localization and reference-based verifier benchmarking.

## 2. Verified Resource Table
| Resource | Type | License / Status | Exact Verified URL / ID | Integration / Study Note |
| :--- | :--- | :--- | :--- | :--- |
| HuggingFace Math-Verify | Symbolic Verifier | Apache-2.0 (Active) | https://github.com/huggingface/Math-Verify | Primary drop-in verifier + `timeout` wrapper. |
| latex2sympy2_extended | LaTeX->SymPy Parser | MIT (Active, ANTLR4) | https://github.com/huggingface/latex2sympy2_extended | Powers `Math-Verify` without `eval()`. |
| latex2sympy2 | LaTeX->SymPy Parser | MIT (`OrangeX4` fork) | https://github.com/OrangeX4/latex2sympy | Upstream ANTLR4 grammar (`augustt198/latex2sympy` archived). |
| Verify-then-Generate (VtG) | Paper + Dataset + Code | CC BY-SA 4.0 (EMNLP 2024) | https://github.com/eth-lre/verify-then-generate | Blueprint for verify-before-remediate tutoring. |
| PRM800K | Step-Label Dataset | MIT (`openai/prm800k`) | `openai/prm800k` (GitHub) | Schema template for our 150-problem JEE error set. |
| VerifyBench | Verifier Benchmark | MIT (ICLR 2026) | https://github.com/ZJU-REAL/VerifyBench | Includes `VerifyBench-Hard` disagreement cases. |
| ProcessBench | Step-Error Benchmark | No root `LICENSE` observed (ACL 2025) | https://github.com/QwenLM/ProcessBench | 3,400 competition error-localization trajectories. |
| LeanTutor / PeanoFormalizer | Paper + Project | AAAI-26 (`arXiv:2506.08321`) | https://leantutor.org / https://github.com/manooshree/PeanoFormalizer | Conceptual pipeline reference only. |
| CompassVerifier / Safe | 2025 Verifiers | Apache-2.0 / ACL 2025 | `OpenCompass/CompassVerifier`; `liuchengwucn/Safe` | Study LLM-as-verifier & Lean 4 step verification. |

## 3. Architecture Decisions & Unresolved Gaps
- **Decisions:** Integrate `Math-Verify` inside an isolated `multiprocessing` worker; never expose `sympify()`/`parse_expr()` to student text; pair symbolic verification with custom **step-transition rules** (`diff()`, `integrate()`, `+C`, $\hat{i},\hat{j},\hat{k}$ vectors) because `Math-Verify` tests pairwise equivalence ($a=b$), not calculus transitions ($t \to t+1$).
- **Unresolved Issues to Test Locally (Week 2–3):**
  1. `Math-Verify` handling of indefinite integral `+ C`, definite limits, and $\hat{i}, \hat{j}, \hat{k}$ vector basis notation.
  2. Manual license check for `QwenLM/ProcessBench` before any redistribution (no root `LICENSE` file observed).
