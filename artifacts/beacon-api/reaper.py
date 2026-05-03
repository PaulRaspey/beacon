from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone

from sqlalchemy import select

import signing
from db import get_session
from ids import new_cert_id
from models import Agent, DeathCertificate

logger = logging.getLogger("beacon.reaper")

_task: asyncio.Task | None = None  # type: ignore[type-arg]


def _compute_status(agent: Agent, now: datetime) -> str:
    if agent.last_heartbeat_at is None:
        seconds_since = (now - agent.registered_at).total_seconds()
    else:
        seconds_since = (now - agent.last_heartbeat_at).total_seconds()
    interval = agent.heartbeat_interval_seconds
    grace = agent.grace_period_seconds
    if seconds_since < interval:
        return "alive"
    elif seconds_since < interval + grace:
        return "degraded"
    else:
        return "dead"


def _issue_certificate(agent: Agent, now: datetime, issuer: str) -> DeathCertificate:
    cert_id = new_cert_id()
    lifetime = (now - agent.registered_at).total_seconds()
    body: dict = {  # type: ignore[type-arg]
        "certificate_id": cert_id,
        "agent_id": agent.id,
        "agent_name": agent.name,
        "time_of_registration": agent.registered_at.isoformat(),
        "time_of_death": now.isoformat(),
        "lifetime_seconds": int(lifetime),
        "total_heartbeats": agent.total_heartbeats,
        "last_heartbeat": agent.last_heartbeat_at.isoformat() if agent.last_heartbeat_at else None,
        "issuer": issuer,
        "issuer_public_key": signing.get_public_key_b64(),
        "spec_version": "uahp-beacon-v0.1",
    }
    body_json = json.dumps(body, sort_keys=True, separators=(",", ":"))
    signature = signing.sign_body(body)

    return DeathCertificate(
        id=cert_id,
        agent_id=agent.id,
        body_json=body_json,
        signature=signature,
        issued_at=now,
    )


async def _reaper_loop(issuer: str) -> None:
    while True:
        try:
            await asyncio.sleep(5)
            now = datetime.now(timezone.utc)
            with get_session() as session:
                stmt = select(Agent).where(Agent.status != "dead")
                agents = list(session.execute(stmt).scalars())
                for agent in agents:
                    new_status = _compute_status(agent, now)
                    if new_status == "dead" and agent.status != "dead":
                        cert = _issue_certificate(agent, now, issuer)
                        session.add(cert)
                        agent.death_certificate_id = cert.id
                        logger.info("Agent %s declared dead — cert %s issued", agent.id, cert.id)
                    if new_status != agent.status and new_status != "dead":
                        logger.info("Agent %s status: %s → %s", agent.id, agent.status, new_status)
                    if new_status != "dead":
                        agent.status = new_status
                    else:
                        agent.status = "dead"
                session.commit()
        except asyncio.CancelledError:
            break
        except Exception as exc:
            logger.error("Reaper loop error: %s", exc, exc_info=True)


def start(issuer: str) -> None:
    global _task
    _task = asyncio.create_task(_reaper_loop(issuer))
    logger.info("Reaper started")


def stop() -> None:
    global _task
    if _task is not None:
        _task.cancel()
        _task = None
