"""
Unit tests for WebSocket ConnectionManager and turn_epoch fencing.
"""

import pytest

from backend.app.api.websocket import ConnectionManager


class MockWebSocket:
    def __init__(self):
        self.accepted = False
        self.sent_messages = []

    async def accept(self):
        self.accepted = True

    async def send_text(self, text: str):
        self.sent_messages.append(text)


@pytest.mark.asyncio
async def test_connection_manager_fencing():
    manager = ConnectionManager()
    ws = MockWebSocket()
    student_id = "test_student_99"

    epoch = await manager.connect(student_id, ws)  # type: ignore
    assert ws.accepted is True
    assert epoch == 0

    # Send event with current epoch
    await manager.send_event(student_id, "token", {"text": "Hello"}, epoch=0)
    assert len(ws.sent_messages) == 1

    # Bump epoch
    new_epoch = manager.bump_epoch(student_id)
    assert new_epoch == 1

    # Try sending with old epoch (should be dropped due to fencing)
    await manager.send_event(student_id, "token", {"text": "Stale"}, epoch=0)
    assert len(ws.sent_messages) == 1  # count unchanged

    # Send with new epoch
    await manager.send_event(student_id, "token", {"text": "Fresh"}, epoch=1)
    assert len(ws.sent_messages) == 2
