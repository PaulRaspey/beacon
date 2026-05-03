from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select, func

from db import get_session
from ids import hash_api_key, new_agent_id, new_api_key
from models import Agent, Heartbeat

router = APIRouter(prefix="/v1/agents", tags=["agents"])


class RegisterRequest(BaseModel):
    name: str
    description: str | None = None
    heartbeat_interval_seconds: int = 30
    grace_period_seconds: int = 15
    metadata: dict[str, Any] = {}


class HeartbeatRequest(BaseModel):
    status_note: str | None = None
    metrics: dict[str, Any] | None = None


def _agent_status_response(agent: Agent, now: datetime) -> dict[str, Any]:
    if agent.last_heartbeat_at is None:
        seconds_since: float = (now - agent.registered_at).total_seconds()
    else:
        seconds_since = (now - agent.last_heartbeat_at).total_seconds()

    cert_url = f"/v1/certificates/{agent.death_certificate_id}" if agent.death_certificate_id else None

    return {
        "agent_id": agent.id,
        "name": agent.name,
        "description": agent.description,
        "status": agent.status,
        "last_heartbeat": agent.last_heartbeat_at.isoformat() if agent.last_heartbeat_at else None,
        "seconds_since_last": round(seconds_since, 2),
        "heartbeat_interval_seconds": agent.heartbeat_interval_seconds,
        "grace_period_seconds": agent.grace_period_seconds,
        "registered_at": agent.registered_at.isoformat(),
        "total_heartbeats": agent.total_heartbeats,
        "death_certificate_url": cert_url,
        "metadata": json.loads(agent.metadata_json),
    }


@router.post("/register")
def register_agent(req: RegisterRequest) -> dict[str, Any]:
    agent_id = new_agent_id()
    api_key = new_api_key()
    key_hash = hash_api_key(api_key)
    now = datetime.now(timezone.utc)

    agent = Agent(
        id=agent_id,
        api_key_hash=key_hash,
        name=req.name,
        description=req.description,
        heartbeat_interval_seconds=req.heartbeat_interval_seconds,
        grace_period_seconds=req.grace_period_seconds,
        metadata_json=json.dumps(req.metadata),
        registered_at=now,
        status="alive",
        total_heartbeats=0,
    )

    with get_session() as session:
        session.add(agent)
        session.commit()

    return {
        "agent_id": agent_id,
        "api_key": api_key,
        "registered_at": now.isoformat(),
        "status": "alive",
    }


@router.post("/{agent_id}/heartbeat")
def heartbeat(agent_id: str, request: Request, body: HeartbeatRequest | None = None) -> dict[str, Any]:
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer token")
    provided_key = auth[len("Bearer "):]

    with get_session() as session:
        agent = session.get(Agent, agent_id)
        if agent is None:
            raise HTTPException(status_code=404, detail="Agent not found")
        if agent.api_key_hash != hash_api_key(provided_key):
            raise HTTPException(status_code=401, detail="Invalid API key")
        if agent.status == "dead":
            raise HTTPException(status_code=409, detail="Agent is dead — heartbeats no longer accepted")

        now = datetime.now(timezone.utc)
        agent.last_heartbeat_at = now
        agent.total_heartbeats += 1
        agent.status = "alive"

        hb = Heartbeat(
            agent_id=agent_id,
            received_at=now,
            status_note=body.status_note if body else None,
            metrics_json=json.dumps(body.metrics) if body and body.metrics else None,
        )
        session.add(hb)
        session.commit()

        next_expected = now.timestamp() + agent.heartbeat_interval_seconds
        return {
            "received_at": now.isoformat(),
            "next_expected_by": datetime.fromtimestamp(next_expected, tz=timezone.utc).isoformat(),
        }


@router.get("/{agent_id}/status")
def agent_status(agent_id: str) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    with get_session() as session:
        agent = session.get(Agent, agent_id)
        if agent is None:
            raise HTTPException(status_code=404, detail="Agent not found")
        return _agent_status_response(agent, now)


@router.get("")
def list_agents(limit: int = 50, offset: int = 0) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    with get_session() as session:
        total = session.execute(select(func.count(Agent.id))).scalar_one()
        agents = list(
            session.execute(
                select(Agent).order_by(Agent.registered_at.desc()).limit(limit).offset(offset)
            ).scalars()
        )
        return {
            "agents": [_agent_status_response(a, now) for a in agents],
            "total": total,
            "limit": limit,
            "offset": offset,
        }
