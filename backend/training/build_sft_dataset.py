"""Build a chat-format fine-tuning dataset from approved board lessons.

Input: JSONL, one lesson per line:
    {"prompt": "Solve x^2-5x+6=0", "level": "beginner", "teaching_style": "exam", "lesson": {"steps": [...], ...}}
Output: JSONL in the OpenAI / Hugging Face chat format that TRL, Unsloth and most trainers accept:
    {"messages": [{"role": "system", ...}, {"role": "user", ...}, {"role": "assistant", ...}]}

The system and user messages are built with the SAME prompt code the app uses at runtime, so the
model learns exactly the input it will see in production. Lessons that fail the quality checks are
skipped and reported, so a bad example never reaches training.

Usage:
    python -m backend.training.build_sft_dataset --input lessons.jsonl --train train.jsonl --eval eval.jsonl
"""

from __future__ import annotations

import argparse
import json
import random
from pathlib import Path
from typing import Any

from backend.app.explainer.board_agent import SYSTEM_PROMPT, BoardAgentRequest, build_agent_user_prompt
from backend.app.explainer.teaching_styles import STYLES
from backend.training.lesson_quality import score_lesson


def to_chat_record(example: dict[str, Any]) -> dict[str, Any]:
    """Turn one approved lesson into a {"messages": [...]} training record."""
    req = BoardAgentRequest(
        prompt=str(example["prompt"]),
        level=example.get("level", "beginner"),
        teaching_style=str(example.get("teaching_style", "patient")),
        lecture_mode=bool(example.get("lecture_mode", False)),
        part_number=int(example.get("part_number", 1)),
    )
    assistant = json.dumps(example["lesson"], ensure_ascii=False)
    return {
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": build_agent_user_prompt(req, str(example.get("material", "")))},
            {"role": "assistant", "content": assistant},
        ],
        "meta": {"teaching_style": req.teaching_style, "level": req.level},
    }


def build(examples: list[dict[str, Any]], eval_fraction: float, seed: int) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[str]]:
    """Validate, convert and split. Returns (train, eval, rejection notes)."""
    kept: list[dict[str, Any]] = []
    rejected: list[str] = []
    for n, ex in enumerate(examples, start=1):
        if not isinstance(ex, dict) or "prompt" not in ex or not isinstance(ex.get("lesson"), dict):
            rejected.append(f"line {n}: needs 'prompt' and a 'lesson' object")
            continue
        style = str(ex.get("teaching_style", "patient"))
        if style not in STYLES:
            rejected.append(f"line {n}: unknown teaching_style {style!r}")
            continue
        quality = score_lesson(ex["lesson"], style)
        if not quality.passed:
            rejected.append(f"line {n}: {'; '.join(quality.problems) or 'failed quality checks'}")
            continue
        kept.append(to_chat_record(ex))
    rng = random.Random(seed)
    rng.shuffle(kept)
    n_eval = int(round(len(kept) * eval_fraction)) if len(kept) > 1 else 0
    return kept[n_eval:], kept[:n_eval], rejected


def _read_jsonl(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line:
            rows.append(json.loads(line))
    return rows


def _write_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        for row in rows:
            fh.write(json.dumps(row, ensure_ascii=False) + "\n")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--input", type=Path, required=True, help="approved lessons (JSONL)")
    ap.add_argument("--train", type=Path, required=True, help="output training file (JSONL)")
    ap.add_argument("--eval", type=Path, required=True, help="output held-out file (JSONL)")
    ap.add_argument("--eval-fraction", type=float, default=0.1)
    ap.add_argument("--seed", type=int, default=7)
    args = ap.parse_args()

    train, held_out, rejected = build(_read_jsonl(args.input), args.eval_fraction, args.seed)
    _write_jsonl(args.train, train)
    _write_jsonl(args.eval, held_out)
    print(f"train: {len(train)}  eval: {len(held_out)}  rejected: {len(rejected)}")
    for note in rejected:
        print("  rejected", note)


if __name__ == "__main__":
    main()
