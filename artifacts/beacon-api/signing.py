import base64
import json
import os
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import (
    Encoding,
    NoEncryption,
    PrivateFormat,
    PublicFormat,
    load_pem_private_key,
)

DATA_DIR = Path(os.environ.get("BEACON_DATA_DIR", "/home/runner/workspace/data"))
KEYS_DIR = DATA_DIR / "keys"
PRIVATE_KEY_PATH = KEYS_DIR / "server.pem"
PUBLIC_KEY_PATH = KEYS_DIR / "server.pub"

_private_key: Ed25519PrivateKey | None = None
_public_key_b64: str | None = None


def init_keys() -> None:
    global _private_key, _public_key_b64
    KEYS_DIR.mkdir(parents=True, exist_ok=True)

    if PRIVATE_KEY_PATH.exists():
        with open(PRIVATE_KEY_PATH, "rb") as f:
            _private_key = load_pem_private_key(f.read(), password=None)  # type: ignore[assignment]
    else:
        _private_key = Ed25519PrivateKey.generate()
        pem = _private_key.private_bytes(Encoding.PEM, PrivateFormat.PKCS8, NoEncryption())
        with open(PRIVATE_KEY_PATH, "wb") as f:
            f.write(pem)
        os.chmod(PRIVATE_KEY_PATH, 0o600)

    assert _private_key is not None
    pub_bytes = _private_key.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)
    _public_key_b64 = base64.b64encode(pub_bytes).decode()
    PUBLIC_KEY_PATH.write_text(_public_key_b64)


def get_public_key_b64() -> str:
    if _public_key_b64 is None:
        raise RuntimeError("Keys not initialized — call init_keys() first")
    return _public_key_b64


def canonical_json(body: dict) -> bytes:  # type: ignore[type-arg]
    return json.dumps(body, sort_keys=True, separators=(",", ":")).encode()


def sign_body(body: dict) -> str:  # type: ignore[type-arg]
    if _private_key is None:
        raise RuntimeError("Keys not initialized")
    sig = _private_key.sign(canonical_json(body))
    return base64.b64encode(sig).decode()


def verify_body(body: dict, signature_b64: str) -> bool:  # type: ignore[type-arg]
    if _private_key is None:
        raise RuntimeError("Keys not initialized")
    try:
        sig = base64.b64decode(signature_b64)
        _private_key.public_key().verify(sig, canonical_json(body))
        return True
    except Exception:
        return False
