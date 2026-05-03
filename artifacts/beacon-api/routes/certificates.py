from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, HTTPException

import signing
from db import get_session
from models import DeathCertificate

router = APIRouter(prefix="/v1/certificates", tags=["certificates"])


def _cert_response(cert: DeathCertificate) -> dict[str, Any]:
    body = json.loads(cert.body_json)
    return {
        **body,
        "signature": cert.signature,
    }


@router.get("/{cert_id}")
def get_certificate(cert_id: str) -> dict[str, Any]:
    with get_session() as session:
        cert = session.get(DeathCertificate, cert_id)
        if cert is None:
            raise HTTPException(status_code=404, detail="Certificate not found")
        return _cert_response(cert)


@router.post("/{cert_id}/verify")
def verify_certificate(cert_id: str) -> dict[str, Any]:
    with get_session() as session:
        cert = session.get(DeathCertificate, cert_id)
        if cert is None:
            raise HTTPException(status_code=404, detail="Certificate not found")

        body = json.loads(cert.body_json)
        valid = signing.verify_body(body, cert.signature)
        reason = "Signature verified successfully" if valid else "Signature verification failed"
        return {"valid": valid, "reason": reason}
