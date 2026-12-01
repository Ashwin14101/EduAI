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


def score_passage(question_tokens: set[str], passage: Passage) -> float:
    """Weighted count of question words found in the passage's heading and body."""
    if not question_tokens:
        return 0.0
    heading_hits = len(question_tokens & content_tokens(passage.heading))
    body_hits = len(question_tokens & content_tokens(passage.text))
    return HEADING_WEIGHT * heading_hits + body_hits


def rank_passages(question: str, passages: list[Passage], top_k: int = 4) -> list[ScoredPassage]:
    """Return up to ``top_k`` passages that share at least ``MIN_SCORE`` with the question.

    Ties are broken by original order so the result is deterministic.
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
    return matches[:top_k]
