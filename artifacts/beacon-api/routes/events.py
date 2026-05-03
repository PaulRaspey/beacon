from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from sqlalchemy import select

from db import get_session
from models import Agent, DeathCertificate, Heartbeat

router = APIRouter(prefix="/v1/events", tags=["events"])


@router.get("/recent")
def recent_events(limit: int = 20) -> dict[str, Any]:
    events: list[dict[str, Any]] = []

    with get_session() as session:
        # Recent heartbeats
        hbs = list(
            session.execute(
                select(Heartbeat, Agent)
                .join(Agent, Heartbeat.agent_id == Agent.id)
                .order_by(Heartbeat.received_at.desc())
                .limit(limit)
            ).all()
        )
        for hb, agent in hbs:
            events.append({
                "type": "heartbeat",
                "agent_id": agent.id,
                "agent_name": agent.name,
                "timestamp": hb.received_at.isoformat(),
            })

        # Recent registrations
        agents = list(
            session.execute(
                select(Agent).order_by(Agent.registered_at.desc()).limit(limit)
            ).scalars()
        )
        for agent in agents:
            events.append({
                "type": "registered",
                "agent_id": agent.id,
                "agent_name": agent.name,
                "timestamp": agent.registered_at.isoformat(),
            })

        # Recent deaths
        certs = list(
            session.execute(
                select(DeathCertificate, Agent)
                .join(Agent, DeathCertificate.agent_id == Agent.id)
                .order_by(DeathCertificate.issued_at.desc())
                .limit(limit)
            ).all()
        )
        for cert, agent in certs:
            events.append({
                "type": "death",
                "agent_id": agent.id,
                "agent_name": agent.name,
                "timestamp": cert.issued_at.isoformat(),
                "certificate_id": cert.id,
            })

    # Sort all events by timestamp descending
    events.sort(key=lambda e: e["timestamp"], reverse=True)
    return {"events": events[:limit]}
