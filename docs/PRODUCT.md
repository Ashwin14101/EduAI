# EduAI: product design

## One line

**An AI teacher that teaches on a handwritten board, out loud, in the teaching style the student chooses,
from the student's own notes, and checks its own maths.**

## Who it is for

| Buyer | Their problem | What EduAI gives them |
|---|---|---|
| **Students** (school, university, exam prep) | Chat answers are walls of text; videos cannot answer their own question. | A lesson on their exact question, written step by step and explained aloud, with a follow-up any time. |
| **Coaching centres and tutors** | Good teachers are expensive and cannot repeat a lesson 50 times. | The same board lesson in five teaching styles, grounded in the centre's own notes. |
| **Colleges** | Students study from PDFs and slides alone. | Upload the course PDF; EduAI teaches it on the board and cites the page. |

## What makes it different

1. **It teaches like a teacher, not a chatbot.** The board fills top to bottom one idea at a time: an underlined
   heading, short points, indented working, a boxed answer, and a plot or flow diagram. The teacher explains each
   item in its own words while the pen writes at a believable handwriting speed.
2. **Five teaching styles.** Patient teacher, Exam coach, Socratic guide, Storyteller and Professor. Each changes
   how the lesson is taught (order, questions, rigour, exam focus) and has its own voice.
3. **Checked maths.** Working lines are checked with SymPy in a sandboxed process; a ✓ appears on verified steps.
4. **Your notes, your syllabus.** Upload a PDF or notes; lessons are grounded in them, in reading order.
5. **A live class, not a single answer.** One click starts a multi-part lecture down the same sheet; students can
   interrupt with a question, jump between parts, and save the board as a PDF.
6. **Your own avatar and model.** Drop in a designed 3D avatar (`.glb`) and, when ready, a fine-tuned model of your own
   (see `docs/TRAINING_GUIDE.md`).

## Competitors (researched 2026-12-16, from vendor pages and app listings; claims not independently verified)

AI whiteboard tutors that talk while they write are now a crowded category.

| Product | What it offers | Gap EduAI targets |
|---|---|---|
| [Dudely](https://dudely.co/) | Draws and narrates each step, checks understanding; free 3 questions/day, Pro $12.99/month ([pricing](https://dudely.co/pricing)); App Store rating 1.0 from 1 review at the time | No symbolic maths verification advertised; no teaching from your own notes |
| [ChalkLearn](https://getchalklearn.com/) | Live whiteboard, interrupt any time, "go slower" | A competitor's comparison rates student drawing as not supported |
| [Tutezy (Vacademy)](https://tutezy.ai/) | Lessons from an institute's PDFs and slides, cloned voice, avatar, per-minute credits | English and Hindi only; institute-focused |
| [OpenMAIC](https://www.aiagentslist.io/agents/openmaic) | Free, MIT-licensed AI classroom from a Tsinghua group | No accounts or LMS integration; 10 API generations/day |
| [DeepTutors](https://play.google.com/store/apps/details?id=com.rhuta.deeptutors) | Switchable Socratic, Feynman and Exam Coach styles | Chat-based, not a board |
| Others: [Solvely](https://solvely.ai/ai-tutor), [AcadAI](https://acadai.app/features/ai-whiteboard-tutor/), [HeyPapin](https://www.heypapin.com/), [StudyPrime](https://studyprime.ai/blog/ai-whiteboard-tutors) | Whiteboard tutors that explain aloud | Same core idea |

**Positioning:** "draws and talks" alone no longer stands out. EduAI should lead with what this research did not
find advertised together: **maths checked by SymPy on the board and in the quiz**, **teaching from your own notes
with page references**, **five teaching styles with their own voices**, and **your own fine-tuned teacher model**.

## Feature status (what is built and checked today)

| Feature | Status | How it was checked |
|---|---|---|
| Board lessons with layout engine (no overlaps) | Built | Unit and property tests (Hypothesis), browser run with a stand-in model |
| One spoken explanation per board item | Built | Unit tests; browser run |
| Human handwriting speed, synced to the voice | Built | Code review and type checks; **not timed with real audio in this sandbox** |
| Five teaching styles with their own voices | Built | Unit tests; browser run (style sent with each request, remembered per browser) |
| SymPy-verified maths ticks | Built | Unit tests; browser run |
| Check my understanding: 3 questions per lesson, maths answers graded by SymPy equivalence | Built | 12 unit tests; browser run ("2" accepted for x = 2, wrong answers caught with the reason) |
| Re-teach chips: explain another way, go slower and simpler | Built | Browser checks |
| Notes upload and grounded lessons | Built | Browser run; excerpt reaches the model with page markers |
| Multi-part live lecture, outline, Save as PDF | Built | Browser checks |
| Designed 3D avatar (`.glb`) with voice-driven mouth and blinks | Built | Browser run with a test model (load and framing); **lip movement not checked without audio** |
| Training tools: dataset builder, quality scorer, model evaluator, lesson log | Built | Unit tests on the five seed lessons |
| Goals, streak, weekly reflection, exam planner, roadmaps, mock interviews | Built, secondary | Browser run; folded under "More" in the sidebar |

What has **not** been verified: lesson quality with a real production model (all browser runs used a stand-in model
that returns fixed lessons), real voice timing, and PDF page-cited search (needs pgvector).

## Proposed packaging (a starting point, not market-tested)

| Plan | For | Includes |
|---|---|---|
| **Free** | Students trying it | A small number of board lessons per day, two teaching styles, no uploads |
| **Student Pro** | Regular learners | Unlimited lessons and lectures, all five styles, notes upload, Save as PDF |
| **Institution** | Coaching centres, colleges | Their own notes library for all students, branded avatar and voice, a fine-tuned model, admin data controls |

Pricing should be set from real usage costs (model calls per lesson, speech, hosting) and a small pilot with real
students. Measure cost per lesson with the lesson log before choosing a price.

## Before you charge money (the honest gap list)

1. **Billing and accounts.** Login exists; payments, plans and usage limits do not. Add them only once a pilot
   proves students come back (the project rules keep billing out of the MVP).
2. **Security.** The notes delete endpoints are unauthenticated. Lock every write endpoint to the logged-in user
   before any public launch.
3. **Production hosting.** Postgres with pgvector, a model endpoint with a service agreement, HTTPS, backups and
   monitoring.
4. **Privacy and consent.** Under-18 users need verifiable parental consent (DPDP 2025); disclose the lesson log;
   no emotion inference from face or voice (EU AI Act Art. 5(1)(f)).
5. **Licences.** The model, voice, avatar and any fonts must allow commercial use.
6. **Quality evidence.** Run `eval_board_model` on your production model for every subject you sell, and run a
   small pilot where students rate lessons. Publish only numbers you measured.

## Roadmap (by value and effort)

1. **Now:** pilot with 10 to 20 students on the five styles; collect lessons with the log; fix the weakest subject.
2. **Next:** fine-tune a 7B to 8B teacher model on reviewed lessons; ship a designed avatar per style.
3. **Then:** accounts with usage limits and payments; institution notes libraries; teacher dashboard.
4. **Later:** voice questions from the student (speech-to-text is partly built), Hindi and other Indian languages,
   handwriting input from the student's own notebook photo.
