"""Redis cache layer for EduAI backend — Tier 0 ConceptPack warming (<5ms).

Uses `redis.asyncio` when Redis is reachable, backed by a fast in-process L0
dictionary fallback so Tier 0 reads stay <5ms and degrade gracefully when Redis
is offline during local dev or CI.
"""

from __future__ import annotations

import json
from typing import Any

from backend.app.core.config import settings

# Key schema — deterministic patterns, never change without migration plan
PACK_KEY = "pack:{pack_id}"
HOTSPOT_KEY = "hotspot:{act_id}"


class CacheLayer:
    """Tier 0 Redis + in-memory cache layer with graceful degradation."""

    def __init__(self, redis_url: str | None = None) -> None:
        self.redis_url = redis_url or settings.REDIS_URL
        self._l0_memory: dict[str, dict[str, Any]] = {}

    async def set_json(self, key: str, data: dict[str, Any], ttl: int = 86400) -> None:
        """Store JSON payload in in-memory L0 cache and Redis (best-effort)."""
        self._l0_memory[key] = data
        try:
            from redis.asyncio import from_url
            from redis.exceptions import RedisError

            client = from_url(self.redis_url, socket_connect_timeout=0.5)
            try:
                await client.setex(name=key, time=ttl, value=json.dumps(data))
            finally:
                await client.aclose()
        except (RedisError, OSError, ImportError):
            pass  # Graceful degradation: L0 in-memory cache remains active

    async def get_json(self, key: str) -> dict[str, Any] | None:
        """Read JSON from L0 cache first (<1ms), falling back to Redis."""
        if key in self._l0_memory:
            return self._l0_memory[key]
        try:
            from redis.asyncio import from_url
            from redis.exceptions import RedisError

            client = from_url(self.redis_url, socket_connect_timeout=0.5)
            try:
                raw = await client.get(key)
                if raw is not None:
                    parsed: dict[str, Any] = json.loads(raw)
                    self._l0_memory[key] = parsed
                    return parsed
            finally:
                await client.aclose()
        except (RedisError, OSError, ImportError):
            pass
        return None

    async def set_pack(self, pack_id: str, data: dict[str, Any], ttl: int = 86400) -> None:
        """Cache a ConceptPack under `pack:{pack_id}` with TTL."""
        await self.set_json(PACK_KEY.format(pack_id=pack_id), data, ttl=ttl)

    async def get_pack(self, pack_id: str) -> dict[str, Any] | None:
        """Retrieve a cached ConceptPack, or None if missing."""
        return await self.get_json(PACK_KEY.format(pack_id=pack_id))

    def forget(self, key: str) -> None:
        """Drop one key from the in-process L0 cache."""
        self._l0_memory.pop(key, None)

    async def delete_key(self, key: str) -> None:
        """Drop one key from both L0 memory and live Redis (best-effort)."""
        self._l0_memory.pop(key, None)
        try:
            from redis.asyncio import from_url
            from redis.exceptions import RedisError

            client = from_url(self.redis_url, socket_connect_timeout=0.5)
            try:
                await client.delete(key)
            finally:
                await client.aclose()
        except (RedisError, OSError, ImportError):
            pass

    def clear(self) -> None:
        """Clear in-process Tier 0 L0 cache dictionary."""
        self._l0_memory.clear()


# Singleton — imported by other modules; import never fails
cache = CacheLayer()
