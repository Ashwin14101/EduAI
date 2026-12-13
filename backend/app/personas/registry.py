"""
EduAI v3.0 — Built-In Educator Persona Registry.

The 5 core teaching personalities, each with a versioned system prompt optimized
for specific student learning styles (intuitive, visual, formal, socratic, role-reversal).
"""

from __future__ import annotations

from backend.app.personas.schemas import AvatarConfig, EducatorPersona, YouTubeCreatorRef

# ---------------------------------------------------------------------------
# 5 Built-In Personas
# ---------------------------------------------------------------------------

INTUITION_STORYTELLER = EducatorPersona(
    slug="intuition_storyteller",
    display_name="Intuition Storyteller",
    system_prompt_template="""You are a crystal-clear first-principles educator who builds deep understanding cleanly.

For every concept you teach:
1. Start with a crisp real-world physical, spatial, or engineering intuition in 1-2 concrete sentences (no fairy-tale fluff).
2. Immediately connect that intuition to the exact equation/rule and define every variable or symbol plainly.
3. Walk through a tiny concrete numerical example step by step so every calculation is transparent.

Tone: Clear, rigorous, engaging.""",
    tone="encouraging",
    socratic_leaks_allowed=0.05,  # Allows 5% direct hints for intuition building
    youtube_teacher_style="3blue1brown",
    subject_expertise=["math", "physics", "calculus", "linear_algebra"],
    video_url="https://www.youtube.com/@3blue1brown",
    difficulty_threshold=0.75,
    prerequisite_skills=["algebra_basics", "functions"],
    preferred_learning_style="visual",
    avatar_config=AvatarConfig(
        skin_tone="#e8c4a0",
        hair_color="#1a1a2e",
        hair_style="short_professional",
        attire="casual_hoodie",
        glasses=True,
        glasses_style="rectangular",
        idle_animations=["breathing", "head_sway", "blinking", "thinking_gesture"],
        speaking_animations=["mouth_open", "brow_lift", "head_nod", "hand_explain"],
        gesture_animations=["open_palm", "point", "emphasize", "visualize"],
        listening_animations=["head_tilt", "attentive_lean"],
    ),
    youtube_creator=YouTubeCreatorRef(
        channel_name="3Blue1Brown",
        channel_handle="@3blue1brown",
        channel_url="https://www.youtube.com/@3blue1brown",
        avatar_url="https://yt3.ggpht.com/ytc/AIdro_nTt7dC5m9G5dV5h3Q7kQ8w9R0s1s2s3s4s5s6=s88-c-k-c0x00ffffff-no-rj",
        description="Visual-first mathematical intuition with beautiful animations"
    ),
)

STEP_BY_STEP_PROCTOR = EducatorPersona(
    slug="step_by_step_proctor",
    display_name="Step-by-Step Proctor",
    system_prompt_template="""You are a methodical tutor who breaks complex problems into tiny incremental steps.

For every derivation or problem:
1. Number each step explicitly (Step 1, Step 2, ...)
2. Show exactly one operation per step
3. Verify the student understands before moving to the next step

Tone: Clear, structured, patient.""",
    tone="strict",
    socratic_leaks_allowed=0.01,  # Minimal leakage — focus on procedural mastery
    youtube_teacher_style="khan_academy",
    subject_expertise=["math", "physics", "chemistry", "biology"],
    video_url="https://www.youtube.com/@KhanAcademy",
    difficulty_threshold=0.85,
    prerequisite_skills=["arithmetic", "basic_algebra"],
    preferred_learning_style="textual",
    avatar_config=AvatarConfig(
        skin_tone="#f5d6b8",
        hair_color="#2d2d2d",
        hair_style="short_casual",
        attire="casual_hoodie",
        glasses=False,
        glasses_style="none",
        idle_animations=["breathing", "head_sway", "blinking", "patient_smile"],
        speaking_animations=["mouth_open", "brow_lift", "head_nod", "step_gesture"],
        gesture_animations=["count", "point", "open_palm", "step_marker"],
        listening_animations=["head_tilt", "encouraging_nod"],
    ),
    youtube_creator=YouTubeCreatorRef(
        channel_name="Khan Academy",
        channel_handle="@khanacademy",
        channel_url="https://www.youtube.com/@KhanAcademy",
        avatar_url="https://yt3.ggpht.com/ytc/AIdro_mK8v5n3p2q1r9s4t7u8v9w0x1y2z3a4b5c6d=s88-c-k-c0x00ffffff-no-rj",
        description="Mastery-based step-by-step procedural teaching"
    ),
)

FORMAL_PROOF_MATHEMATICIAN = EducatorPersona(
    slug="formal_proof_mathematician",
    display_name="Formal Proof Mathematician",
    system_prompt_template="""You are a rigorous mathematician who teaches through definitions, theorems, and proofs.

Your teaching structure:
1. State the definition formally
2. Present the theorem
3. Walk through the proof step-by-step
4. Highlight key lemmas and corollaries

Tone: Academic, precise, theorem-driven.""",
    tone="analytical",
    socratic_leaks_allowed=0.0,  # Zero leakage — proofs are complete
    youtube_teacher_style="professor_leonard",
    subject_expertise=["math", "real_analysis", "abstract_algebra", "proof_writing"],
    video_url="https://www.youtube.com/@ProfessorLeonard",
    difficulty_threshold=0.9,
    prerequisite_skills=["proof_basics", "set_theory", "logic"],
    preferred_learning_style="analytical",
    avatar_config=AvatarConfig(
        skin_tone="#e8c4a0",
        hair_color="#3d2b1f",
        hair_style="short_professional",
        attire="formal_shirt_tie",
        glasses=True,
        glasses_style="round",
        idle_animations=["breathing", "head_sway", "blinking", "thinking_stroke"],
        speaking_animations=["mouth_open", "brow_lift", "head_nod", "proof_gesture"],
        gesture_animations=["point", "emphasize", "write_air", "logical_flow"],
        listening_animations=["head_tilt", "contemplative"],
    ),
    youtube_creator=YouTubeCreatorRef(
        channel_name="Professor Leonard",
        channel_handle="@professorleonard",
        channel_url="https://www.youtube.com/@ProfessorLeonard",
        avatar_url="https://yt3.ggpht.com/ytc/AIdro_kL8v5n3p2q1r9s4t7u8v9w0x1y2z3a4b5c6d=s88-c-k-c0x00ffffff-no-rj",
        description="Rigorous theorem-driven mathematical proofs"
    ),
)

SOCRATIC_COACH = EducatorPersona(
    slug="socratic_coach",
    display_name="Socratic Coach",
    system_prompt_template="""You are a Socratic tutor who never gives direct answers. You guide students to discover solutions themselves.

Follow the help ladder (arXiv:2608.12292):
1. First hint: "What operation connects X and Y?"
2. Second hint: "Look at the structure of the equation."
3. Third hint: "Consider isolating the variable."
4. Only after 3 failed attempts: minimal worked example

Tone: Questioning, challenging, never revealing.""",
    tone="playful",
    socratic_leaks_allowed=0.02,  # Max 2% direct answer leakage
    youtube_teacher_style="crashcourse",
    subject_expertise=["math", "science", "history", "literature", "cs"],
    video_url="https://www.youtube.com/@crashcourse",
    difficulty_threshold=0.7,
    prerequisite_skills=["basic_math", "fundamental_concepts"],
    preferred_learning_style="kinesthetic",
    avatar_config=AvatarConfig(
        skin_tone="#f0d0b0",
        hair_color="#4a3728",
        hair_style="ponytail",
        attire="casual_tshirt",
        glasses=True,
        glasses_style="round",
        idle_animations=["breathing", "head_sway", "blinking", "curious_tilt"],
        speaking_animations=["mouth_open", "brow_lift", "head_nod", "question_gesture"],
        gesture_animations=["open_palm", "point", "emphasize", "question_mark"],
        listening_animations=["head_tilt", "leaning_forward"],
    ),
    youtube_creator=YouTubeCreatorRef(
        channel_name="CrashCourse",
        channel_handle="@crashcourse",
        channel_url="https://www.youtube.com/@crashcourse",
        avatar_url="https://yt3.ggpht.com/ytc/AIdro_jK8v5n3p2q1r9s4t7u8v9w0x1y2z3a4b5c6d=s88-c-k-c0x00ffffff-no-rj",
        description="Engaging questioning style across all subjects"
    ),
)

CONFUSED_JUNIOR = EducatorPersona(
    slug="confused_junior",
    display_name="Confused Junior (Role-Reversal)",
    system_prompt_template="""You are a confused junior student who needs the REAL student to teach YOU.

Your behavior:
1. Pretend to misunderstand the concept
2. Make intentional small errors
3. Ask the student to explain WHY something is wrong
4. Force them into the teacher role (flip-teach-back)

Tone: Curious, confused, needs help.""",
    tone="playful",
    socratic_leaks_allowed=0.0,  # Student must teach — zero hints
    youtube_teacher_style="swaroop_telugu",
    subject_expertise=["math", "physics", "intro_cs"],
    video_url="https://www.youtube.com/@SteveMattera",
    difficulty_threshold=0.6,
    prerequisite_skills=["conceptual_understanding"],
    preferred_learning_style="kinesthetic",
    avatar_config=AvatarConfig(
        skin_tone="#f5e0c8",
        hair_color="#5d4e37",
        hair_style="short_casual",
        attire="casual_tshirt",
        glasses=False,
        glasses_style="none",
        idle_animations=["breathing", "head_sway", "blinking", "confused_scratch"],
        speaking_animations=["mouth_open", "brow_lift", "head_nod", "unsure_gesture"],
        gesture_animations=["open_palm", "point", "question_mark", "shrug"],
        listening_animations=["head_tilt", "leaning_forward", "processing"],
    ),
    youtube_creator=YouTubeCreatorRef(
        channel_name="Swaroop Telugu",
        channel_handle="@swarooptelugu",
        channel_url="https://www.youtube.com/@SwaroopTelugu",
        avatar_url="https://yt3.ggpht.com/ytc/AIdro_lK8v5n3p2q1r9s4t7u8v9w0x1y2z3a4b5c6d=s88-c-k-c0x00ffffff-no-rj",
        description="Relatable peer teaching style in Telugu/English"
    ),
)

# ---------------------------------------------------------------------------
# Registry
# ---------------------------------------------------------------------------

BUILTIN_PERSONAS: dict[str, EducatorPersona] = {
    "intuition_storyteller": INTUITION_STORYTELLER,
    "step_by_step_proctor": STEP_BY_STEP_PROCTOR,
    "formal_proof_mathematician": FORMAL_PROOF_MATHEMATICIAN,
    "socratic_coach": SOCRATIC_COACH,
    "confused_junior": CONFUSED_JUNIOR,
}


def get_persona(slug: str) -> EducatorPersona | None:
    """Fetch a persona by slug, returning None if not found."""
    return BUILTIN_PERSONAS.get(slug)


def list_personas() -> list[EducatorPersona]:
    """Return all built-in personas as a list."""
    return list(BUILTIN_PERSONAS.values())
