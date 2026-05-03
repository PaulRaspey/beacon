from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager
from typing import AsyncGenerator

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import reaper
import signing
from db import Base, engine
from routes import agents, certificates, events, server

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(name)s %(levelname)s %(message)s",
)
logger = logging.getLogger("beacon")

ISSUER_DEFAULT = "beacon.localhost"


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    # Init DB
    Base.metadata.create_all(engine())
    logger.info("Database tables created/verified")

    # Init signing keys
    signing.init_keys()
    logger.info("Ed25519 keypair ready — pubkey: %s…", signing.get_public_key_b64()[:16])

    # Start reaper
    issuer = os.environ.get("BEACON_ISSUER", ISSUER_DEFAULT)
    reaper.start(issuer)

    yield

    reaper.stop()
    logger.info("Beacon shutdown complete")


app = FastAPI(
    title="Beacon",
    description="UAHP-Beacon reference implementation — liveness tracking for AI agents",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(agents.router)
app.include_router(certificates.router)
app.include_router(server.router)
app.include_router(events.router)


@app.exception_handler(404)
async def not_found_handler(request: Request, exc: Exception) -> JSONResponse:
    return JSONResponse(status_code=404, content={"error": "not_found", "message": "Resource not found"})


@app.exception_handler(500)
async def server_error_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.error("Unhandled error on %s %s: %s", request.method, request.url.path, exc, exc_info=True)
    return JSONResponse(status_code=500, content={"error": "internal_error", "message": "Internal server error"})
