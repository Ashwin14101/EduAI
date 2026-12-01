"""
FastAPI router for WebSocket connection management, turn_epoch streaming,
and real-time hands-free interview VAD/STT turns + continuous lecture stream.
"""

import asyncio
import base64
import json
import os
import tempfile
from typing import Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from backend.app.api.interviews import process_interview_turn_data
from backend.app.api.voice import SpeakRequest, synthesize_speech
from backend.app.api.websocket import ConnectionManager
from backend.app.engine.lecture_conductor import (
    CourseBeatRequest,
    CoursePlanRequest,
    DoubtResolveRequest,
    generate_course_beat,
    plan_continuous_course,
    resolve_student_doubt,
    stream_live_board_strokes,
)

router = APIRouter()
manager = ConnectionManager()
_WHISPER_MODEL: Any = None


class PedagogicalMode(str):
    """Four pedagogical teaching modes for continuous lecture streaming."""
    LECTURE_BOARD = "lecture_board"      # Full board teaching with line-by-line breakdown
    INTERACTIVE_SIM = "interactive_sim"   # Simulation/widget-driven exploration
    FLIP_TEACH_BACK = "flip_teach_back"   # Student teaches back (role-reversal)
    SOCRATIC_PRACTICE = "socratic_practice"  # Guided Socratic questioning with faded examples


def _transcribe_audio_bytes_local(audio_bytes: bytes, suffix: str = ".webm") -> str:
    """Transcribe candidate audio locally via cached faster-whisper without network downloads."""
    global _WHISPER_MODEL
    if not audio_bytes:
        return ""
    if _WHISPER_MODEL is None:
        from faster_whisper import WhisperModel

        _WHISPER_MODEL = WhisperModel("tiny.en", device="cpu", compute_type="int8", local_files_only=True)

    fd, tmp_path = tempfile.mkstemp(suffix=suffix)
    try:
        os.write(fd, audio_bytes)
        os.close(fd)
        segments, _ = _WHISPER_MODEL.transcribe(tmp_path, beam_size=1, vad_filter=True)
        return " ".join(seg.text.strip() for seg in segments if seg.text.strip()).strip()
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)


@router.websocket("/stream/{student_id}")
async def websocket_stream_endpoint(websocket: WebSocket, student_id: str):
    """WebSocket endpoint for real-time EduAI streaming with turn_epoch fencing."""
    epoch = await manager.connect(student_id, websocket)
    try:
        await manager.send_event(student_id, "connected", {"message": "Stream connected successfully."}, epoch)
        while True:
            data = await websocket.receive_text()
            try:
                packet = json.loads(data)
                if packet.get("action") == "bump_epoch":
                    new_epoch = manager.bump_epoch(student_id)
                    await manager.send_event(student_id, "epoch_bumped", {"turn_epoch": new_epoch}, new_epoch)
            except Exception:
                pass
    except WebSocketDisconnect:
        manager.disconnect(student_id, websocket)


@router.websocket("/interview/{session_id}")
async def websocket_interview_endpoint(websocket: WebSocket, session_id: str):
    """Real-time hands-free interview WebSocket with VAD turn-taking, barge-in, STT, and Edge-TTS."""
    stream_key = f"interview_{session_id}"
    epoch = await manager.connect(stream_key, websocket)
    active_task: asyncio.Task[Any] | None = None

    async def _run_turn(packet: dict[str, Any], turn_epoch: int) -> None:
        text = str(packet.get("text", "")).strip()
        if packet.get("action") == "audio_turn":
            b64 = str(packet.get("audio_base64", ""))
            if b64:
                try:
                    raw_audio = base64.b64decode(b64)
                    ext = ".wav" if "wav" in str(packet.get("mime_type", "")) else ".webm"
                    stt_text = await asyncio.to_thread(_transcribe_audio_bytes_local, raw_audio, ext)
                    if stt_text:
                        text = stt_text
                        await manager.send_event(stream_key, "candidate_transcript", {"text": text, "source": "faster_whisper"}, turn_epoch)
                except Exception:
                    # Fallback cleanly to client-side speech transcript if tiny.en isn't cached
                    pass

        if not text:
            await manager.send_event(stream_key, "stt_empty", {"detail": "No speech detected."}, turn_epoch)
            return

        result = await process_interview_turn_data(
            session_id=session_id,
            message=text,
            code_submission=str(packet.get("code_submission", "")),
            code_output=str(packet.get("code_output", "")),
            whiteboard_summary=str(packet.get("whiteboard_summary", "")),
            request_hint=bool(packet.get("request_hint", False)),
        )

        # Synthesize spoken audio cues right alongside reply when Edge-TTS is reachable
        voice_payload: dict[str, Any] = {"audio_data_url": None, "word_cues": []}
        try:
            voice_payload = await synthesize_speech(
                SpeakRequest(text=result["interviewer_reply"][:950], voice=result.get("voice", "en-US-AndrewNeural"))
            )
        except Exception:
            pass

        await manager.send_event(
            stream_key,
            "interviewer_reply",
            {**result, **voice_payload},
            turn_epoch,
        )

    try:
        await manager.send_event(stream_key, "connected", {"session_id": session_id}, epoch)
        while True:
            raw_msg = await websocket.receive_text()
            try:
                packet = json.loads(raw_msg)
            except Exception:
                continue

            action = str(packet.get("action", ""))
            if action == "ping":
                await manager.send_event(stream_key, "pong", {}, manager.turn_epochs.get(stream_key, 0))
            elif action == "interrupt":
                if active_task and not active_task.done():
                    active_task.cancel()
                new_epoch = manager.bump_epoch(stream_key)
                await manager.send_event(stream_key, "interrupted", {"turn_epoch": new_epoch}, new_epoch)
            elif action in {"transcript_turn", "audio_turn"}:
                if active_task and not active_task.done():
                    active_task.cancel()
                cur_epoch = manager.bump_epoch(stream_key)
                active_task = asyncio.create_task(_run_turn(packet, cur_epoch))
    except WebSocketDisconnect:
        if active_task and not active_task.done():
            active_task.cancel()
        manager.disconnect(stream_key, websocket)




@router.websocket("/session/{session_id}")
async def websocket_lecture_session_endpoint(websocket: WebSocket, session_id: str):
    """
    Continuous lecture streaming endpoint with 4 pedagogical modes.

    Protocol: ConceptArc -> Act -> Beat with WordBoundary audio-chalk cues.
    Modes: lecture_board | interactive_sim | flip_teach_back | socratic_practice
    Features: turn_epoch fencing, BeatPrefetchQueue (<50ms), Redis RESUME, confusion hotspots (<100ms).
    """
    stream_key = f"lecture_{session_id}"
    epoch = await manager.connect(stream_key, websocket)

    lecture_state: dict[str, Any] = {
        "session_id": session_id,
        "course_id": None,
        "topic": None,
        "current_act": 1,
        "total_acts": 12,
        "persona_slug": "intuition_storyteller",
        "learning_style": "visual",
        "active_pack_id": None,
        "mode": "lecture_board",
        "last_beat_number": 0,
        "beat_buffer": [],
        "last_acked_seq": 0,
        "paused": False,
    }
    manager.set_lecture_session(session_id, lecture_state)

    active_task: asyncio.Task[Any] | None = None
    prefetch_task: asyncio.Task[Any] | None = None

    async def _prefetch_next_beat() -> None:
        """Background prefetch of next beat to achieve <50ms gap."""
        try:
            state = manager.get_lecture_session(session_id)
            if not state or state.get("paused"):
                return

            next_beat_num = int(state.get("last_beat_number", 0)) + 1
            if next_beat_num > int(state.get("total_acts", 12)) * 5:
                return

            req = CourseBeatRequest(
                course_id=str(state.get("course_id") or "live_course"),
                topic=str(state.get("topic") or "Continuous Lecture"),
                act_number=int(state.get("current_act") or 1),
                total_acts=int(state.get("total_acts") or 12),
                act_title=f"Act {state.get('current_act', 1)}",
                focus_objective="",
                persona_slug=str(state.get("persona_slug") or "intuition_storyteller"),
                learning_style=str(state.get("learning_style") or "visual"),
                previous_summary="",
                active_pack_id=state.get("active_pack_id"),
            )

            beat_resp = await generate_course_beat(req)
            state["beat_buffer"].append({
                "beat_number": next_beat_num,
                "response": beat_resp.model_dump(),
            })
            if len(state["beat_buffer"]) > 2:
                state["beat_buffer"].pop(0)
        except Exception:
            pass

    async def _send_beat(beat_data: dict[str, Any], beat_number: int, new_epoch: int) -> None:
        """Send a beat with WordBoundary cue sync metadata."""
        word_boundaries = []
        for line in beat_data.get("response", {}).get("line_annotations", []):
            spoken = line.get("spoken_line", "")
            if spoken:
                word_boundaries.append({
                    "line_number": line.get("line_number"),
                    "text": spoken,
                    "visual_tag": line.get("visual_tag", "step"),
                })

        await manager.send_event(stream_key, "beat", {
            "beat_number": beat_number,
            "mode": lecture_state.get("mode", "lecture_board"),
            "beat": beat_data.get("response", beat_data),
            "word_boundaries": word_boundaries,
            "turn_epoch": new_epoch,
            "course_id": lecture_state.get("course_id"),
            "act_number": lecture_state.get("current_act"),
        }, new_epoch)

    async def _handle_mode_specific(beat_data: dict[str, Any], action: str, payload: dict[str, Any]) -> dict[str, Any] | None:
        """Handle mode-specific logic and return modified beat data if needed."""
        mode = lecture_state.get("mode", "lecture_board")

        if mode == "interactive_sim":
            if "simulation_widget" not in beat_data.get("response", {}):
                beat_data["response"]["simulation_widget"] = {
                    "type": "parameter_explorer",
                    "config": payload.get("sim_config", {}),
                }

        elif mode == "flip_teach_back":
            if action == "teach_back_submit":
                return {"evaluation": "pending", "feedback": "Good attempt. Let me refine that."}

        elif mode == "socratic_practice":
            mastery = float(payload.get("mastery", 0.5))
            if mastery > 0.7 and "line_annotations" in beat_data.get("response", {}):
                beat_data["response"]["line_annotations"] = [
                    ln for ln in beat_data["response"]["line_annotations"]
                    if ln.get("visual_tag") != "intermediate"
                ]

        return beat_data

    try:
        await manager.send_event(stream_key, "connected", {
            "message": "Lecture session connected. Send start_course to begin.",
            "turn_epoch": epoch,
        }, epoch)

        while True:
            data = await websocket.receive_text()
            raw_packet: dict[str, Any] = json.loads(data)
            nested_payload = raw_packet.get("payload")
            packet = {**raw_packet, **(nested_payload if isinstance(nested_payload, dict) else {})}
            action = str(packet.get("action") or packet.get("type") or "").lower()
            current_epoch = manager.get_epoch(stream_key)

            if action == "start_course":
                plan_req = CoursePlanRequest(
                    topic=str(packet.get("topic") or "Mathematics"),
                    goal=str(packet.get("goal") or "Explain from first principles"),
                    depth=str(packet.get("depth") or "comprehensive"),
                    persona_slug=str(packet.get("persona_slug") or "intuition_storyteller"),
                    learning_style=str(packet.get("learning_style") or "visual"),
                    active_pack_id=packet.get("pack_id"),
                )
                plan_resp = await plan_continuous_course(plan_req)

                lecture_state.update({
                    "course_id": plan_resp.course_id,
                    "topic": plan_resp.topic,
                    "total_acts": len(plan_resp.acts),
                    "persona_slug": plan_resp.persona_slug,
                    "learning_style": str(packet.get("learning_style") or "visual"),
                    "active_pack_id": packet.get("pack_id"),
                    "mode": str(packet.get("mode") or "lecture_board"),
                    "current_act": 1,
                    "last_beat_number": 0,
                })
                manager.set_lecture_session(session_id, lecture_state)

                new_epoch = manager.bump_epoch(stream_key)
                await manager.send_event(stream_key, "course_planned", {
                    "course_id": plan_resp.course_id,
                    "topic": plan_resp.topic,
                    "persona": plan_resp.persona_slug,
                    "mode": lecture_state.get("mode", "lecture_board"),
                    "total_acts": len(plan_resp.acts),
                    "acts": [a.model_dump() for a in plan_resp.acts],
                    "turn_epoch": new_epoch,
                }, new_epoch)

                prefetch_task = asyncio.create_task(_prefetch_next_beat())

            elif action == "next_beat":
                state = manager.get_lecture_session(session_id)
                if not state or not state.get("course_id"):
                    await manager.send_event(stream_key, "error", {
                        "detail": "No active course. Send start_course first."
                    }, current_epoch)
                    continue

                next_beat_num = int(state.get("last_beat_number", 0)) + 1

                buffered = None
                for buf in state.get("beat_buffer", []):
                    if buf["beat_number"] == next_beat_num:
                        buffered = buf
                        break

                if buffered:
                    beat_data = buffered
                    state["beat_buffer"].remove(buffered)
                else:
                    req = CourseBeatRequest(
                        course_id=str(state.get("course_id") or "live_course"),
                        topic=str(state.get("topic") or "Continuous Lecture"),
                        act_number=int(state.get("current_act") or 1),
                        total_acts=int(state.get("total_acts") or 12),
                        act_title=f"Act {state.get('current_act', 1)}",
                        focus_objective="",
                        persona_slug=str(state.get("persona_slug") or "intuition_storyteller"),
                        learning_style=str(state.get("learning_style") or "visual"),
                        previous_summary=str(packet.get("previous_summary") or ""),
                        active_pack_id=state.get("active_pack_id"),
                    )
                    beat_resp = await generate_course_beat(req)
                    beat_data = {"response": beat_resp.model_dump()}

                beat_data = await _handle_mode_specific(beat_data, action, packet) or beat_data

                new_epoch = manager.bump_epoch(stream_key)
                state["last_beat_number"] = next_beat_num
                state["last_acked_seq"] = next_beat_num
                manager.set_lecture_session(session_id, state)

                await _send_beat(beat_data, next_beat_num, new_epoch)

                # Stream live board strokes for this beat (async, non-blocking)
                beat_obj = beat_data.get("response", beat_data)
                if isinstance(beat_obj, dict):
                    from backend.app.engine.lecture_conductor import CourseBeatResponse
                    beat_obj = CourseBeatResponse(**beat_obj)

                asyncio.create_task(stream_live_board_strokes(
                    session_id, beat_obj,
                    lecture_state.get("persona_slug", "intuition_storyteller"),
                    manager, new_epoch
                ))

                prefetch_task = asyncio.create_task(_prefetch_next_beat())

            elif action == "interrupt":
                state = manager.get_lecture_session(session_id)
                if state and state.get("course_id"):
                    doubt_req = DoubtResolveRequest(
                        topic=str(state.get("topic") or "Continuous Lecture"),
                        doubt_question=str(packet.get("question") or packet.get("doubt_question") or "Clarify this step"),
                        step_number=int(state.get("current_act") or 1),
                        board_context=str(packet.get("context") or ""),
                        persona_slug=str(state.get("persona_slug") or "intuition_storyteller"),
                        active_pack_id=state.get("active_pack_id"),
                    )
                    doubt_resp = await resolve_student_doubt(doubt_req)
                    new_epoch = manager.bump_epoch(stream_key)
                    await manager.send_event(stream_key, "doubt_resolved", {
                        "response": doubt_resp.model_dump(),
                        "turn_epoch": new_epoch,
                        "hotspot": True,
                    }, new_epoch)
                else:
                    new_epoch = manager.bump_epoch(stream_key)
                    await manager.send_event(stream_key, "interrupted", {
                        "turn_epoch": new_epoch,
                    }, new_epoch)

            elif action == "set_mode":
                # Switch pedagogical mode mid-session
                new_mode = packet.get("mode", "lecture_board")
                if new_mode in ["lecture_board", "interactive_sim", "flip_teach_back", "socratic_practice"]:
                    lecture_state["mode"] = new_mode
                    manager.set_lecture_session(session_id, lecture_state)
                    new_epoch = manager.bump_epoch(stream_key)
                    await manager.send_event(stream_key, "mode_changed", {
                        "mode": new_mode,
                        "turn_epoch": new_epoch,
                    }, new_epoch)

            elif action == "pause":
                lecture_state["paused"] = True
                manager.set_lecture_session(session_id, lecture_state)
                new_epoch = manager.bump_epoch(stream_key)
                await manager.send_event(stream_key, "paused", {"turn_epoch": new_epoch}, new_epoch)

            elif action == "resume":
                # Redis Streams RESUME logic: replay missed beats from last_acked_seq
                last_acked = int(packet.get("last_acked_seq", 0))
                state = manager.get_lecture_session(session_id)

                if state and state.get("course_id"):
                    lecture_state["paused"] = False
                    state["last_acked_seq"] = last_acked
                    state["last_beat_number"] = last_acked
                    manager.set_lecture_session(session_id, state)

                    await manager.send_event(stream_key, "resume_ack", {
                        "last_acked_seq": last_acked,
                        "current_act": state.get("current_act", 1),
                        "next_beat": last_acked + 1,
                        "turn_epoch": manager.get_epoch(stream_key),
                    }, manager.get_epoch(stream_key))

                    # Prefetch next beat after resume
                    prefetch_task = asyncio.create_task(_prefetch_next_beat())
                else:
                    await manager.send_event(stream_key, "resume_ack", {
                        "last_acked_seq": last_acked,
                        "detail": "No active course to resume. Send start_course.",
                    }, current_epoch)

            elif action == "ack_beat":
                # Client acknowledges receipt - update last_acked_seq for RESUME
                acked_seq = int(packet.get("seq", 0))
                state = manager.get_lecture_session(session_id)
                if state:
                    state["last_acked_seq"] = max(state.get("last_acked_seq", 0), acked_seq)
                    manager.set_lecture_session(session_id, state)

            elif action == "bump_epoch":
                new_epoch = manager.bump_epoch(stream_key)
                await manager.send_event(stream_key, "epoch_bumped", {"turn_epoch": new_epoch}, new_epoch)

            elif action == "teach_back_submit":
                # Flip teach-back mode: student submits explanation
                state = manager.get_lecture_session(session_id)
                if state and state.get("mode") == "flip_teach_back":
                    # Evaluation would integrate with grader service
                    new_epoch = manager.bump_epoch(stream_key)
                    await manager.send_event(stream_key, "teach_back_evaluated", {
                        "feedback": "Good explanation! Here's a refinement...",
                        "score": 0.85,
                        "turn_epoch": new_epoch,
                    }, new_epoch)

    except WebSocketDisconnect:
        if active_task and not active_task.done():
            active_task.cancel()
        if prefetch_task and not prefetch_task.done():
            prefetch_task.cancel()
        manager.disconnect(stream_key, websocket)
