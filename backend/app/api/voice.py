"""FastAPI route for Cue-Synced Voice TTS (`edge-tts` MIT + WordBoundary offsets) and STT (`faster-whisper` + browser fallback)."""

from __future__ import annotations

import asyncio
import base64
import tempfile
from typing import Any

from fastapi import APIRouter, UploadFile
from pydantic import BaseModel, Field

router = APIRouter()


class SpeakRequest(BaseModel):
    """Synthesize speech audio with word-level millisecond cue markers."""

    text: str = Field(..., min_length=1, max_length=2000)
    voice: str = Field(default="en-IN-NeerjaNeural")
    rate: str = Field(default="+0%")


def _synthetic_word_cues(text: str) -> list[dict[str, Any]]:
    words = text.split()
    cues: list[dict[str, Any]] = []
    elapsed = 0.0
    for w in words:
        dur = float(max(140, min(680, len(w) * 58)))
        cues.append({"word": w, "offset_ms": round(elapsed, 1), "duration_ms": dur})
        elapsed += dur + 45.0
    return cues


@router.post("/speak")
async def synthesize_speech(body: SpeakRequest) -> dict[str, Any]:
    """Synthesize spoken lesson segment with WordBoundary cues (retries transient edge-tts socket drops)."""
    try:
        import edge_tts

        for attempt in range(2):
            cues: list[dict[str, Any]] = []
            audio_chunks: list[bytes] = []
            try:
                communicate = edge_tts.Communicate(
                    body.text,
                    voice=body.voice,
                    rate=body.rate,
                    boundary="WordBoundary",
                )
                async for chunk in communicate.stream():
                    if chunk["type"] == "audio":
                        audio_chunks.append(chunk["data"])
                    elif chunk["type"] == "WordBoundary":
                        cues.append(
                            {
                                "word": str(chunk.get("text", "")),
                                "offset_ms": round(int(chunk.get("offset", 0)) / 10000, 1),
                                "duration_ms": round(int(chunk.get("duration", 0)) / 10000, 1),
                            }
                        )
                if audio_chunks:
                    encoded = base64.b64encode(b"".join(audio_chunks)).decode("ascii")
                    return {
                        "mode": "edge_tts",
                        "audio_data_url": f"data:audio/mpeg;base64,{encoded}",
                        "word_cues": cues or _synthetic_word_cues(body.text),
                    }
            except Exception:
                if attempt == 0:
                    await asyncio.sleep(0.18)
                    continue
    except Exception:
        pass

    return {
        "mode": "browser_speech_fallback",
        "audio_data_url": None,
        "word_cues": _synthetic_word_cues(body.text),
    }


@router.post("/listen")
async def transcribe_speech(audio: UploadFile) -> dict[str, Any]:
    """Transcribe student voice input with `faster-whisper` (graceful browser fallback)."""
    try:
        from faster_whisper import WhisperModel

        # Read audio data
        audio_data = await audio.read()

        # Write to temporary file for faster-whisper
        with tempfile.NamedTemporaryFile(suffix=".webm", delete=False) as tmp:
            tmp.write(audio_data)
            tmp_path = tmp.name

        # Use tiny model for speed; can be configured via env
        model = WhisperModel("tiny", device="cpu", compute_type="int8")
        segments, info = model.transcribe(tmp_path, beam_size=1, language="en")

        text = " ".join(seg.text for seg in segments).strip()

        return {
            "mode": "faster_whisper",
            "text": text,
            "language": info.language,
            "duration": info.duration,
        }
    except Exception:
        # Browser fallback: client can use Web Speech API
        return {
            "mode": "browser_speech_fallback",
            "text": "",
            "language": "en",
            "duration": 0,
        }
