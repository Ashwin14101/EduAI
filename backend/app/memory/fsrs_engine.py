"""MIT-licensed FSRS spaced-repetition flashcard engine fallback stub."""

from __future__ import annotations

import datetime
import json
import sys
from pathlib import Path
from typing import Any
from uuid import uuid4

_PERSIST_PATH = Path(__file__).resolve().parents[2] / "data" / "fsrs_flashcards.json"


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
_LOADED_FROM_DISK = False


def _ensure_loaded() -> None:
    global _LOADED_FROM_DISK
    if _LOADED_FROM_DISK or "pytest" in sys.modules:
        return
    _LOADED_FROM_DISK = True
    if not _PERSIST_PATH.exists():
        return
    try:
        raw = json.loads(_PERSIST_PATH.read_text(encoding="utf-8"))
        if not isinstance(raw, list):
            return
        for row in raw[-400:]:
            if not isinstance(row, dict) or not row.get("id"):
                continue
            card = Card()
            card.reps = int(row.get("reps", 0))
            card.stability = float(row.get("stability", 2.5))
            due_str = row.get("due")
            if isinstance(due_str, str):
                try:
                    card.due = datetime.datetime.fromisoformat(due_str)
                except ValueError:
                    pass
            cid = str(row["id"])
            _CARDS_STORE[cid] = {
                "id": cid,
                "deck_id": str(row.get("deck_id", "default")),
                "pack_id": row.get("pack_id"),
                "topic": str(row.get("topic", "General")),
                "front": str(row.get("front", "")),
                "back": str(row.get("back", "")),
                "hint": str(row.get("hint", "")),
                "formula_latex": str(row.get("formula_latex", "")),
                "card_obj": card,
                "created_at": str(row.get("created_at", datetime.datetime.now(datetime.timezone.utc).isoformat())),
            }
    except Exception:
        pass


def _persist_to_disk() -> None:
    if "pytest" in sys.modules:
        return
    try:
        _PERSIST_PATH.parent.mkdir(parents=True, exist_ok=True)
        serializable = []
        for cid, c in list(_CARDS_STORE.items())[-400:]:
            obj: Card = c["card_obj"]
            serializable.append(
                {
                    "id": cid,
                    "deck_id": c["deck_id"],
                    "pack_id": c.get("pack_id"),
                    "topic": c["topic"],
                    "front": c["front"],
                    "back": c["back"],
                    "hint": c.get("hint", ""),
                    "formula_latex": c.get("formula_latex", ""),
                    "reps": obj.reps,
                    "stability": obj.stability,
                    "due": obj.due.isoformat(),
                    "created_at": c.get("created_at", ""),
                }
            )
        _PERSIST_PATH.write_text(json.dumps(serializable, ensure_ascii=False, indent=2), encoding="utf-8")
    except Exception:
        pass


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
    _ensure_loaded()
    norm_topic = topic.strip().lower()
    norm_front = front.strip().lower()
    for existing_id, existing in _CARDS_STORE.items():
        if str(existing.get("topic", "")).strip().lower() == norm_topic and str(existing.get("front", "")).strip().lower() == norm_front:
            existing["back"] = back
            existing["hint"] = hint or existing.get("hint", "")
            existing["formula_latex"] = formula_latex or existing.get("formula_latex", "")
            if pack_id is not None:
                existing["pack_id"] = pack_id
            obj: Card = existing["card_obj"]
            _persist_to_disk()
            return {
                "card_id": existing_id,
                "deck_id": existing["deck_id"],
                "pack_id": existing.get("pack_id"),
                "topic": existing["topic"],
                "front": existing["front"],
                "back": existing["back"],
                "hint": existing["hint"],
                "formula_latex": existing["formula_latex"],
                "state": "Saved",
                "stability": float(obj.stability),
                "difficulty": float(obj.difficulty),
                "reps": int(obj.reps),
                "lapses": int(obj.lapses),
                "due": obj.due.isoformat(),
            }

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
    _persist_to_disk()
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
        "stability": float(card.stability),
        "difficulty": float(card.difficulty),
        "reps": int(card.reps),
        "lapses": int(card.lapses),
        "due": card.due.isoformat(),
    }


def list_flashcards(deck_id: str | None = None, topic: str | None = None) -> list[dict[str, Any]]:
    _ensure_loaded()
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
            "state": "Review" if obj.reps > 0 else "New",
            "stability": float(obj.stability),
            "difficulty": float(obj.difficulty),
            "reps": int(obj.reps),
            "lapses": int(obj.lapses),
            "due": obj.due.isoformat(),
        })
    return out


def review_flashcard(card_id: str, rating: int) -> dict[str, Any]:
    _ensure_loaded()
    if card_id not in _CARDS_STORE:
        raise KeyError(f"Card {card_id} not found")
    c = _CARDS_STORE[card_id]
    card: Card = c["card_obj"]
    now = datetime.datetime.now(datetime.timezone.utc)
    updated_card, _ = _SCHEDULER.review_card(card, rating, now)
    c["card_obj"] = updated_card
    _persist_to_disk()
    rating_label_map = {1: "Again", 2: "Hard", 3: "Good", 4: "Easy"}
    return {
        "card_id": card_id,
        "deck_id": c["deck_id"],
        "pack_id": c.get("pack_id"),
        "topic": c["topic"],
        "front": c["front"],
        "back": c["back"],
        "hint": c.get("hint", ""),
        "formula_latex": c.get("formula_latex", ""),
        "state": "Review",
        "reps": int(updated_card.reps),
        "lapses": int(updated_card.lapses),
        "difficulty": float(updated_card.difficulty),
        "due": updated_card.due.isoformat(),
        "status": "reviewed",
        "last_rating": rating_label_map.get(rating, "Good"),
        "stability": float(updated_card.stability),
    }
