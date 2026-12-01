# Research Analysis 03 — Math UI, Handwritten OCR, Hinglish Voice & AI Avatar

*Source: Research Subagent Track 3 (verified via live web search on 2026-11-19).*

## 1. Key Findings
- **Math UI & Board Rendering:**
  - `MathLive` (`arnog/mathlive`, MIT) provides `<math-field>` web components exporting LaTeX/MathJSON + virtual math keyboards; must be loaded in Next.js as `'use client'` via `dynamic(..., { ssr: false })` or `useEffect` import.
  - `KaTeX` (`KaTeX/KaTeX`, MIT) renders synchronously on server or browser (`remark-math` + `rehype-katex` SSR avoids ~75 KB gzipped client JS, shipping only CSS + fonts).
  - `ManimCE` (`ManimCommunity/manim`, MIT) requires Python + FFmpeg + TeX Live + Cairo/Pango—cannot run inside Next.js serverless and requires an async Docker worker + Redis queue + object storage (keep as post-MVP stretch).
- **Handwritten Notebook Photo OCR -> LaTeX:**
  - Lightweight printed OCR models—`pix2tex` (`lukas-blecher/LaTeX-OCR`, MIT, ~60–67M params, ~0.88 BLEU on printed arXiv/im2latex) and `Texify` (`VikParuchuri/texify`, **GPLv3 code** / CC BY-SA 4.0 weights)—degrade sharply on messy handwriting, shadows, and lined paper.
  - Multimodal VLMs handle messy handwriting reliably: `Gemini 2.5 Flash` API (`\$0.30/1M` input tokens, zero GPU ops) for MVP, and `Qwen2.5-VL-7B-Instruct` (Apache-2.0, ~16–18 GB BF16 / ~4.4–6 GB 4-bit quantized, LoRA-tunable) for self-hosted/stretch OCR. Always pair OCR with an editable `MathLive` confirm step before verification.
- **Hinglish Voice (STT/TTS) & Real-Time Avatar:**
  - Stock `faster-whisper` (`SYSTRAN/faster-whisper`, MIT, ~3 GB `int8` / ~5–6 GB `fp16` VRAM for `large-v3`) suffers ~35%–60%+ WER/MER on intra-sentential Hinglish due to script collapse unless guided with `initial_prompt` or fine-tuned weights.
  - `Oriserve/Whisper-Hindi2Hinglish-Prime` (Apache-2.0, ~2B param `large-v3` fine-tuned on ~550 hrs noisy Indian Hindi/Hinglish audio) cuts Hinglish WER by ~39%–50% and can be converted to CTranslate2. `AI4Bharat/IndicWhisper` (MIT, ~13.6% avg Vistaar Hindi WER) excels at monolingual Indic speech, not code-switching.
  - For TTS: `edge-tts` (MIT, 0 VRAM, unofficial Microsoft Edge wrapper) gives strong casual Romanized Hinglish prosody for prototyping, while self-hosted `ai4bharat/indic-parler-tts` (Apache-2.0, ~4.2 GB FP32 / ~0.5–1 GB quantized) or `Kokoro-82M` (Apache-2.0, <1 GB VRAM, needs transliteration for Romanized Hinglish) avoids unofficial endpoint risk in production.
  - For Avatars: `LiveKit Agents` (Apache-2.0, `$0` Build Plan with 1k free agent mins/mo) orchestrates STT/LLM/TTS + WebRTC avatar plugins (`Tavus` `~$59/mo` Starter, `<600ms` target; `HeyGen LiveAvatar` LITE `$99/mo` Essential, `<300ms` frame target). Self-hosted `MuseTalk` (`TMElyralab/MuseTalk`, MIT, `arXiv:2410.10122`) runs 30+ FPS on V100/RTX 4090 via 256x256 latent inpainting (slow on 3–6 GB VRAM).

## 2. Verified Resource Table
| Component | Exact Verified URL | License | Runtime / Hardware |
| :--- | :--- | :--- | :--- |
| MathLive | https://github.com/arnog/mathlive | MIT | Browser (0 server GPU) |
| KaTeX | https://github.com/KaTeX/KaTeX | MIT | Browser or Node SSR |
| ManimCE | https://github.com/ManimCommunity/manim | MIT | Python Docker worker (FFmpeg + TeX Live) |
| pix2tex (LaTeX-OCR) | https://github.com/lukas-blecher/LaTeX-OCR | MIT | CPU / <4 GB VRAM (printed only) |
| Texify | https://github.com/VikParuchuri/texify | GPLv3 (code) | CPU / modest GPU (avoid GPLv3 risk) |
| Gemini 2.5 Flash | https://ai.google.dev/gemini-api/docs/pricing | Proprietary API | Cloud (`\$0.30/1M` input tokens) |
| Qwen2.5-VL-7B | https://github.com/QwenLM/Qwen2.5-VL | Apache-2.0 | ~4.4–6 GB 4-bit / ~16–18 GB BF16 VRAM |
| faster-whisper | https://github.com/SYSTRAN/faster-whisper | MIT | CPU `int8` or ~3–6 GB GPU VRAM |
| Whisper-Hindi2Hinglish-Prime | https://huggingface.co/Oriserve/Whisper-Hindi2Hinglish-Prime | Apache-2.0 | ~2B param GPU (CTranslate2-convertible) |
| AI4Bharat IndicWhisper | https://github.com/AI4Bharat/IndicWhisper | MIT | GPU (monolingual Indic) |
| edge-tts | https://github.com/rany2/edge-tts | MIT | 0 local VRAM (unofficial endpoint) |
| Indic Parler-TTS | https://github.com/ai4bharat/indic-parler-tts | Apache-2.0 | ~4.2 GB FP32 (~0.5–1 GB quantized) |
| Kokoro-82M | https://github.com/hexgrad/kokoro | Apache-2.0 | CPU (RTF ~0.57–0.78) or <1 GB VRAM |
| LiveKit Agents | https://github.com/livekit/agents | Apache-2.0 | Build `$0` (1k mins) + WebRTC |
| MuseTalk | https://github.com/TMElyralab/MuseTalk | MIT (`arXiv:2410.10122`) | V100 / RTX 3090–4090 (30+ FPS) |

## 3. Decisions & Open Gaps to Benchmark
- **MVP Choices:** `MathLive` (`ssr: false`) + `KaTeX` SSR + `Gemini 2.5 Flash` OCR with `MathLive` confirm UI + `faster-whisper` (upgraded with Hinglish prompt / `Oriserve/Whisper-Hindi2Hinglish-Prime`) + `edge-tts` (swap to `Indic Parler-TTS` before production SLA). Keep `LiveKit` + `Tavus`/`LiveAvatar` for Week 11 with a permanent voice-only mode.
- **Unresolved Benchmarks We Will Measure Ourselves:**
  1. Real Hinglish STEM WER (`"derivative nikaalo"`, `"chain rule"`) across `faster-whisper` vs `Whisper-Hindi2Hinglish-Prime` (Week 11).
  2. Notebook photo ExpRate on 100 real phone-camera JEE pages before student confirmation (Week 10).
  3. 30-minute session cost comparison (voice-only vs `Tavus`/`LiveAvatar` vs `Gemini Live`, Week 13).
