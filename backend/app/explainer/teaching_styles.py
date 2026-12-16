"""Teaching styles for the board: the same teacher, five ways of teaching.

A style changes HOW a lesson is taught (order, emphasis, questions, rigour), never the board format.
Styles go into the user prompt, not the system prompt, so the long system prompt stays identical
across requests and the model server can reuse its cached prefix.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass

DEFAULT_STYLE = "patient"


@dataclass(frozen=True)
class TeachingStyle:
    slug: str
    name: str
    tagline: str
    voice: str  # edge-tts voice name; the frontend falls back to browser speech if it is unavailable
    prompt: str

    def public(self) -> dict[str, str]:
        data = asdict(self)
        data.pop("prompt")
        return data


STYLES: dict[str, TeachingStyle] = {
    "patient": TeachingStyle(
        slug="patient",
        name="Patient teacher",
        tagline="Slow and clear, everyday words, one small example",
        voice="en-US-AndrewNeural",
        prompt=(
            "Go gently. Use everyday words and small friendly numbers. After each new idea, say one short sentence "
            "that checks understanding (\"So far, so good: ...\"). Work exactly one example slowly, then recap in one boxed line."
        ),
    ),
    "exam": TeachingStyle(
        slug="exam",
        name="Exam coach",
        tagline="What scores marks: method, formula, traps, practice",
        voice="en-GB-RyanNeural",
        prompt=(
            "Teach for the exam. Show the standard method an examiner expects, step by step, and box the formula to "
            "remember as an answer block. Add a subheading \"Common trap\" with the mistake that loses marks. End with a "
            "subheading \"Practice\" and one exam-style question for the student to try; do not solve it."
        ),
    ),
    "socratic": TeachingStyle(
        slug="socratic",
        name="Socratic guide",
        tagline="Asks you guiding questions before each step",
        voice="en-US-AvaNeural",
        prompt=(
            "Teach by guiding questions. Before each key step, ask the student a short question in your speech and give "
            "them a moment (\"Pause and think: what should we do with the minus sign?\"), then show the step and say why. "
            "Write each guiding question as a subheading starting with \"Q:\". Finish with a similar problem for the "
            "student to try on their own; do not solve it."
        ),
    ),
    "story": TeachingStyle(
        slug="story",
        name="Storyteller",
        tagline="Real-world story first, pictures before formulas",
        voice="en-IN-PrabhatNeural",
        prompt=(
            "Start from one vivid real-world story or analogy and keep coming back to it. Prefer a flow diagram or a plot "
            "to dense algebra. Introduce a formula only after the picture is clear, and say how each symbol maps back to "
            "the story."
        ),
    ),
    "rigorous": TeachingStyle(
        slug="rigorous",
        name="Professor",
        tagline="Precise definitions, assumptions and reasoning",
        voice="en-US-BrianNeural",
        prompt=(
            "Be precise. State definitions and assumptions exactly, use correct terminology, state the rule or theorem "
            "exactly, give a short justification or proof sketch, then one example. Name edge cases where the rule fails."
        ),
    ),
}


def get_style(slug: str | None) -> TeachingStyle:
    """Return the requested style, or the default for an unknown or empty slug."""
    return STYLES.get((slug or "").strip().lower(), STYLES[DEFAULT_STYLE])


def list_styles() -> list[dict[str, str]]:
    return [style.public() for style in STYLES.values()]
