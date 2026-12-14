"""Keyword retrieval over the passages of the materials a student selected.

Pure functions only (no I/O) so ranking can be tested directly. Ranking is lexical:
each passage is scored by how many distinct content words it shares with the question,
with heading matches weighted higher than body matches. This needs no embeddings and no
pgvector, so it works in every deployment.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

TOKEN_RE = re.compile(r"[a-z0-9]+")
STOPWORDS: frozenset[str] = frozenset(
    """a an and are as at be but by can do does for from how i in is it its me my of on or
    so that the their them then there these this to was we what when where which who why
    will with you your about explain tell give show please""".split()
)
HEADING_WEIGHT = 2.0
MIN_SCORE = 1.0

# Document-level / summary words that ask about the selected material as a whole
OVERVIEW_QUERY_WORDS: frozenset[str] = frozenset(
    """summary summarize summarise overview notes note document pdf file files material
    materials topic topics main key points point formula formulas equation equations
    covered page pages all everything teach chapter chapters details detail important
     takeaways takeaway concept concepts definition definitions exam quiz questions""".split()
)


@dataclass(frozen=True)
class Passage:
    """One chunk of one material, with the citation data the UI needs."""

    material_id: str
    material_title: str
    chunk_id: str
    page: int
    heading: str
    text: str


@dataclass(frozen=True)
class ScoredPassage:
    passage: Passage
    score: float


def content_tokens(text: str) -> set[str]:
    """Lower-case word tokens with stopwords and single characters removed."""
    return {tok for tok in TOKEN_RE.findall(text.lower()) if len(tok) > 1 and tok not in STOPWORDS}


def _stem_overlap_count(q_tokens: set[str], doc_tokens: set[str]) -> float:
    """Count exact token hits plus 5+-char shared-stem morphological matches."""
    if not q_tokens or not doc_tokens:
        return 0.0
    exact = q_tokens & doc_tokens
    score = float(len(exact))
    rem_q = [q for q in (q_tokens - exact) if len(q) >= 5]
    if rem_q:
        doc_long = [d for d in doc_tokens if len(d) >= 5]
        for q in rem_q:
            q_root = q[:5]
            if any(d.startswith(q_root) or q.startswith(d[:5]) for d in doc_long):
                score += 0.75
    return score


def score_passage(question_tokens: set[str], passage: Passage) -> float:
    """Weighted count of question words found in the passage's heading and body."""
    if not question_tokens:
        return 0.0
    heading_hits = _stem_overlap_count(question_tokens, content_tokens(passage.heading))
    body_hits = _stem_overlap_count(question_tokens, content_tokens(passage.text))
    title_hits = _stem_overlap_count(question_tokens, content_tokens(passage.material_title))
    return HEADING_WEIGHT * heading_hits + body_hits + (0.6 * title_hits)


def is_overview_question(question: str) -> bool:
    """True when the student asks a broad summary/formula/overview question about their selected notes."""
    raw_words = set(TOKEN_RE.findall(question.lower()))
    return bool(raw_words & OVERVIEW_QUERY_WORDS)


def rank_passages(question: str, passages: list[Passage], top_k: int = 4) -> list[ScoredPassage]:
    """Return up to ``top_k`` passages that share at least ``MIN_SCORE`` with the question.

    When the student asks a broad summary/overview question about their selected notes and no
    single keyword hits, return the leading passages of the selected material so the tutor can
    summarize them accurately instead of falsely reporting 'no match'.
    """
    if top_k < 1:
        raise ValueError("top_k must be at least 1")
    question_tokens = content_tokens(question)
    scored = [
        ScoredPassage(passage=p, score=score_passage(question_tokens, p))
        for p in passages
    ]
    matches = [s for s in scored if s.score >= MIN_SCORE]
    matches.sort(key=lambda s: -s.score)  # stable sort keeps original order on ties
    if matches:
        return matches[:top_k]
    if passages and is_overview_question(question):
        return [ScoredPassage(passage=p, score=1.0) for p in passages[:top_k]]
    return []
