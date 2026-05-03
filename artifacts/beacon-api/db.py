import os
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session

DATA_DIR = Path(os.environ.get("BEACON_DATA_DIR", "/home/runner/workspace/data"))
DB_PATH = DATA_DIR / "beacon.db"


class Base(DeclarativeBase):
    pass


def get_engine():  # type: ignore[return]
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    return create_engine(
        f"sqlite:///{DB_PATH}",
        connect_args={"check_same_thread": False},
    )


_engine = None


def engine():
    global _engine
    if _engine is None:
        _engine = get_engine()
    return _engine


def get_session() -> Session:
    return Session(engine())
