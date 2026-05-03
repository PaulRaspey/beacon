import secrets
import hashlib


def new_agent_id() -> str:
    return "agt_" + secrets.token_hex(8)


def new_cert_id() -> str:
    return "cert_" + secrets.token_hex(8)


def new_api_key() -> str:
    return "bk_" + secrets.token_urlsafe(24)


def hash_api_key(api_key: str) -> str:
    return hashlib.sha256(api_key.encode()).hexdigest()
