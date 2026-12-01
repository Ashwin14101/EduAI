# Research Analysis 04 — Pedagogy Evidence, LangGraph Orchestration, Oral Viva & Compliance

*Source: Research Subagent Track 4 (verified via live web search on 2026-11-19).*

## 1. Key Findings
- **Empirical Pedagogy Evidence:**
  - **Kestin et al. (2025, *Scientific Reports*, Vol. 15, `10.1038/s41598-025-97652-6`):** Randomized crossover trial ($N=194$, Harvard PS2): scaffolded AI tutor produced **>2x median learning gains** in ~49 min median time vs active-learning class.
  - **Bastani et al. (2025, *PNAS*, Vol. 122, No. 26, `10.1073/pnas.2422633122`):** Field experiment (~1,000 high school maths students): unrestricted GPT Base boosted practice by +48% yet caused a **17% drop** on unassisted exam scores; guarded hint-only GPT Tutor (+127% practice) prevented post-removal harm.
  - **Pardos & Bhandari (2024, *PLOS ONE*, `10.1371/journal.pone.0304013`):** RCT ($N=274$): raw ChatGPT hints failed **32%** of quality checks; verification/self-consistency dropped Algebra errors near **0%** (Statistics 13%).
- **Answer-Withholding Supervisor & Oral Viva Papers (2025–2026):**
  - `arXiv:2608.12292` (*Yusuf Pisan, Aug 2026*): Non-LLM policy core enforcing a help ladder + deterministic solution strippers + per-turn contract judge.
  - `arXiv:2512.03501` (*SocraticAI, Dec 2025*): Grounded Socratic decomposition + query validation + usage limits.
  - `arXiv:2603.18221` (*Ipeirotis & Rizakos, NYU Stern*): Voice AI oral exams + council-of-3-LLMs grading at `<$1`/exam.
  - `arXiv:2511.05530` (*Church, Drake, Harris, 2025*): *Viva Voce* Simulator ingesting student work, running dynamic oral probes, and outputting transcripts + authorship confidence for human graders.
- **Orchestration & Streaming Stack:**
  - `langchain-ai/langgraph` `StateGraph` compiled with `AsyncPostgresSaver` (`config={"configurable": {"thread_id": ...}}`).
  - FastAPI `StreamingResponse(..., media_type="text/event-stream")` consuming `graph.astream(..., stream_mode=["messages", "updates"])` or `astream_events(..., version="v2")`; Next.js consumes SSE via `fetch` + `ReadableStream`.
  - `from langfuse.langchain import CallbackHandler` (**requires `langfuse>=3.3.3`** to avoid async stream buffering bugs) + explicit `get_client().flush()` at generator end.
- **Regulatory Compliance (India DPDP 2025 & EU AI Act):**
  - **India DPDP Rules, 2025:** Notified Nov 13–14, 2025 (MeitY); 18-month rollout ends **May 13, 2027**; Section 9 violations carry penalties up to **₹200 crore**.
    - Sec 2(f): Child = `<18` years (includes Class 11–12 and 17-year-old college freshers).
    - Sec 9(1) & Rule 10: **Verifiable Parental Consent (VPC)** via reliable ID records or virtual token (e.g., DigiLocker).
    - Sec 9(2)–9(3): Prohibits detrimental processing, **tracking, behavioral monitoring**, and targeted ads for children.
    - Fourth Schedule: Exempts *educational institutions* solely for core educational/LMS/safety tasks—does **not** automatically flow down to standalone commercial EdTech SaaS apps.
  - **EU AI Act (Reg (EU) 2024/1689, Art. 5(1)(f)):** Active **Feb 2, 2025**; bans AI inferring emotions from biometric data (facial expressions, vocal stress, gaze, keystroke dynamics) in education (fines up to €35M / 7% global turnover).

## 2. Verified Citations
- Kestin et al. (2025): https://doi.org/10.1038/s41598-025-97652-6
- Bastani et al. (2025): https://doi.org/10.1073/pnas.2422633122
- Pardos & Bhandari (2024): https://doi.org/10.1371/journal.pone.0304013
- Socratic Supervisor (`arXiv:2608.12292`): https://arxiv.org/abs/2608.12292
- SocraticAI (`arXiv:2512.03501`): https://arxiv.org/abs/2512.03501
- Voice AI Oral Assessments (`arXiv:2603.18221`): https://arxiv.org/abs/2603.18221
- Viva Voce Simulator (`arXiv:2511.05530`): https://arxiv.org/abs/2511.05530
- PEARL (`arXiv:2605.29582`) & HeuristicEdu (`arXiv:2607.22996`): https://arxiv.org/abs/2605.29582 | https://arxiv.org/abs/2607.22996
- LangGraph & Langfuse Docs: https://github.com/langchain-ai/langgraph | https://langfuse.com/docs/integrations/langgraph
- MeitY DPDP Portal: https://www.meity.gov.in

## 3. Architecture Decisions & Legal Open Questions
- **Decisions:**
  1. Model mentor loop as a deterministic `LangGraph` state machine (`AsyncPostgresSaver`) with a non-LLM Supervisor gate (`arXiv:2608.12292`) and `langfuse>=3.3.3` tracing.
  2. Enforce a hard ban on facial/vocal/gaze emotion inference; keep integrity signals strictly semantic (viva rubric + twin result) and advisory-only for human teachers.
  3. Age-gate `<18` users at onboarding; scope institutional pilots under B2B Data Processor agreements and require VPC for direct minors.
- **Unresolved Legal Questions (Review Before Commercial Launch, Week 15):**
  1. Whether external EdTech SaaS pilots can rely on a school's Fourth Schedule umbrella strictly as a Data Processor or require per-student Rule 10 DigiLocker VPC.
  2. Exact boundary between Fourth Schedule "educational activities" and Sec 9(3) "behavioral monitoring" for cross-session telemetry/personalization ahead of May 13, 2027.
