"""MIT-licensed FSRS spaced-repetition flashcard engine fallback stub."""

from __future__ import annotations

import datetime
from typing import Any
from uuid import uuid4


class Rating:
    Again = 1
    Hard = 2
    Good = 3
    Easy = 4

class Card:
    def __init__(self):
        self.due = datetime.datetime.now(datetime.timezone.utc)
        self.stability = 2.5
        self.difficulty = 5.0
        self.reps = 0
        self.lapses = 0
        self.state = 0

class Scheduler:
    def review_card(self, card: Card, rating: int, now: datetime.datetime):
        card.reps += 1
        card.stability *= (1.2 if rating >= 3 else 0.8)
        card.due = now + datetime.timedelta(days=1 if rating >= 3 else 0.1)
        return card, {}

_SCHEDULER = Scheduler()

_RATING_MAP = {
    1: Rating.Again,
    2: Rating.Hard,
    3: Rating.Good,
    4: Rating.Easy,
}

_CARDS_STORE: dict[str, dict[str, Any]] = {}


def create_flashcard(
    *,
    topic: str,
    front: str,
    back: str,
    hint: str = "",
    formula_latex: str = "",
    deck_id: str = "default",
    pack_id: str | None = None,
) -> dict[str, Any]:
    card_id = f"card_{uuid4().hex[:8]}"
    card = Card()
    _CARDS_STORE[card_id] = {
        "id": card_id,
        "deck_id": deck_id,
        "pack_id": pack_id,
        "topic": topic,
        "front": front,
        "back": back,
        "hint": hint,
        "formula_latex": formula_latex,
        "card_obj": card,
        "created_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    }
    return {
        "card_id": card_id,
        "deck_id": deck_id,
        "pack_id": pack_id,
        "topic": topic,
        "front": front,
        "back": back,
        "hint": hint,
        "formula_latex": formula_latex,
        "state": "New",
        "due": card.due.isoformat(),
    }


def list_flashcards(deck_id: str | None = None, topic: str | None = None) -> list[dict[str, Any]]:
    out = []
    topic_q = topic.strip().lower() if topic else None
    for cid, c in _CARDS_STORE.items():
        if deck_id and c["deck_id"] != deck_id:
            continue
        if topic_q and topic_q not in str(c["topic"]).lower():
            continue
        obj: Card = c["card_obj"]
        out.append({
            "card_id": cid,
            "deck_id": c["deck_id"],
            "pack_id": c.get("pack_id"),
            "topic": c["topic"],
            "front": c["front"],
            "back": c["back"],
            "hint": c.get("hint", ""),
            "formula_latex": c.get("formula_latex", ""),
            "reps": obj.reps,
            "due": obj.due.isoformat(),
        })
    return out


def review_flashcard(card_id: str, rating: int) -> dict[str, Any]:
    if card_id not in _CARDS_STORE:
        raise KeyError(f"Card {card_id} not found")
    c = _CARDS_STORE[card_id]
    card: Card = c["card_obj"]
    now = datetime.datetime.now(datetime.timezone.utc)
    updated_card, _ = _SCHEDULER.review_card(card, rating, now)
    c["card_obj"] = updated_card
    rating_label_map = {1: "Again", 2: "Hard", 3: "Good", 4: "Easy"}
    return {
        "card_id": card_id,
        "reps": updated_card.reps,
        "due": updated_card.due.isoformat(),
        "status": "reviewed",
        "last_rating": rating_label_map.get(rating, "Good"),
        "stability": updated_card.stability,
    }
