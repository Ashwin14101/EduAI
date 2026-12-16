"""Evaluate any OpenAI-compatible model as the EduAI board teacher.

Sends the app's real system prompt and user prompt for each test case, then scores every reply with
`lesson_quality.score_lesson`. Run it on the base model and on your fine-tuned model with the same
cases to see whether training helped.

Test cases (JSONL): {"prompt": "...", "level": "beginner", "teaching_style": "socratic"}

Usage:
    python -m backend.training.eval_board_model --base-url http://127.0.0.1:8001/v1 --model my-teacher \
        --cases backend/training/data/eval_cases.jsonl --report report.json
The API key, if the server needs one, is read from the environment variable named by --api-key-env.
"""

from __future__ import annotations

import argparse
import json
import os
import time
from pathlib import Path
from typing import Any

import httpx

from backend.app.explainer.board_agent import SYSTEM_PROMPT, BoardAgentRequest, build_agent_user_prompt
from backend.training.lesson_quality import score_lesson


def ask(client: httpx.Client, base_url: str, model: str, api_key: str, case: dict[str, Any], timeout_s: float) -> tuple[str, float]:
    req = BoardAgentRequest(
        prompt=str(case["prompt"]),
        level=case.get("level", "beginner"),
        teaching_style=str(case.get("teaching_style", "patient")),
    )
    body = {
        "model": model,
        "temperature": 0.35,
        "max_tokens": 3800,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": build_agent_user_prompt(req)},
        ],
    }
    headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
    started = time.perf_counter()
    res = client.post(f"{base_url.rstrip('/')}/chat/completions", json=body, headers=headers, timeout=timeout_s)
    res.raise_for_status()
    elapsed = time.perf_counter() - started
    content = res.json()["choices"][0]["message"]["content"]
    return str(content), elapsed


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base-url", required=True)
    ap.add_argument("--model", required=True)
    ap.add_argument("--cases", type=Path, required=True)
    ap.add_argument("--report", type=Path, default=Path("board_eval_report.json"))
    ap.add_argument("--api-key-env", default="OMNIROUTE_API_KEY")
    ap.add_argument("--timeout", type=float, default=120.0)
    args = ap.parse_args()

    cases = [json.loads(line) for line in args.cases.read_text(encoding="utf-8").splitlines() if line.strip()]
    api_key = os.environ.get(args.api_key_env, "")
    rows: list[dict[str, Any]] = []
    with httpx.Client() as client:
        for case in cases:
            style = str(case.get("teaching_style", "patient"))
            try:
                reply, seconds = ask(client, args.base_url, args.model, api_key, case, args.timeout)
                quality = score_lesson(reply, style).to_dict()
            except (httpx.HTTPError, KeyError, ValueError) as exc:
                reply, seconds, quality = "", 0.0, {"passed": False, "score": 0.0, "problems": [f"request failed: {exc}"]}
            rows.append({"case": case, "seconds": round(seconds, 2), "quality": quality, "reply": reply})
            print(f"{'PASS' if quality['passed'] else 'FAIL'}  score={quality['score']:.2f}  {seconds:5.1f}s  [{style}] {case['prompt'][:60]}")

    passed = sum(1 for r in rows if r["quality"]["passed"])
    mean_score = round(sum(float(r["quality"]["score"]) for r in rows) / max(1, len(rows)), 3)
    summary = {"model": args.model, "cases": len(rows), "passed": passed, "mean_score": mean_score}
    args.report.write_text(json.dumps({"summary": summary, "rows": rows}, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\n{passed}/{len(rows)} passed, mean score {mean_score}. Report: {args.report}")


if __name__ == "__main__":
    main()
