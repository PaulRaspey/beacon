from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter
from sqlalchemy import func, select

import signing
from db import get_session
from models import Agent, DeathCertificate

router = APIRouter(tags=["server"])

_start_time = time.time()


@router.get("/v1/server/public-key")
def public_key() -> dict[str, Any]:
    return {"public_key": signing.get_public_key_b64()}


@router.get("/v1/health")
def health() -> dict[str, Any]:
    uptime = int(time.time() - _start_time)
    with get_session() as session:
        total = session.execute(select(func.count(Agent.id))).scalar_one()
        alive_count = session.execute(
            select(func.count(Agent.id)).where(Agent.status == "alive")
        ).scalar_one()
        degraded_count = session.execute(
            select(func.count(Agent.id)).where(Agent.status == "degraded")
        ).scalar_one()
        dead_count = session.execute(
            select(func.count(Agent.id)).where(Agent.status == "dead")
        ).scalar_one()
        cert_count = session.execute(select(func.count(DeathCertificate.id))).scalar_one()

    return {
        "status": "ok",
        "uptime_seconds": uptime,
        "agents_total": total,
        "alive_count": alive_count,
        "degraded_count": degraded_count,
        "dead_count": dead_count,
        "certificates_issued": cert_count,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
