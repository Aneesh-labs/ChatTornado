import os
import sys
if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
from pathlib import Path
from dotenv import load_dotenv

_BACKEND_DIR = Path(__file__).resolve().parent
load_dotenv(_BACKEND_DIR / ".env", override=False)
load_dotenv(_BACKEND_DIR.parent / ".env", override=False)
from message_routes import router as message_router

from fastapi import FastAPI, Request, Response, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from database import Base, engine, run_migrations

# Import models so SQLAlchemy can discover them
import models

from auth_routes import router as auth_router, limiter
from user_routes import router as user_router
from websocket_routes import router as websocket_router
from upload_routes import router as upload_router
from connection_routes import router as connection_router
from slowapi.errors import RateLimitExceeded
from slowapi import _rate_limit_exceeded_handler

# ============================================================================
# Create Database Tables
# ============================================================================

Base.metadata.create_all(bind=engine)
run_migrations()

from contextlib import asynccontextmanager
import asyncio
from scheduler_service import background_scheduler_worker
from null_north_routes import null_north_tick_worker

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Launch persistent Future Messages & NULL//NORTH dimension workers
    scheduler_task = asyncio.create_task(background_scheduler_worker())
    null_north_task = asyncio.create_task(null_north_tick_worker())
    yield
    # Shutdown: Cleanly cancel background workers
    scheduler_task.cancel()
    null_north_task.cancel()
    for t in (scheduler_task, null_north_task):
        try:
            await t
        except asyncio.CancelledError:
            pass

# ============================================================================
# FastAPI App
# ============================================================================

app = FastAPI(
    title="ChatTornado Backend",
    version="2.0.0",
    lifespan=lifespan
)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

from fastapi.responses import JSONResponse
from auth import decode_token

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    print(f"[UNHANDLED SERVER ERROR] {request.method} {request.url.path}: {exc}")
    import traceback
    traceback.print_exc()
    debug_mode = os.getenv("DEBUG", "false").lower() == "true"
    detail = f"Internal Server Error: {str(exc)}" if debug_mode else "Internal Server Error"
    return JSONResponse(
        status_code=500,
        content={"detail": detail},
        headers={
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "*",
            "Access-Control-Allow-Methods": "*",
        },
    )

# ============================================================================
# CORS
# ============================================================================

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ============================================================================
# Security Headers & Request Logger Middleware
# ============================================================================

@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()")
    return response

@app.middleware("http")
async def log_requests_middleware(request: Request, call_next):
    origin = request.headers.get("origin", "no-origin")
    method = request.method
    path = request.url.path
    query = str(request.url.query)
    print(f"[HTTP INCOMING] {method} {path}?{query} | Origin: {origin} | Client: {request.client}")
    response = await call_next(request)
    print(f"[HTTP OUTGOING] {method} {path} -> Status {response.status_code} | CORS Origin: {response.headers.get('access-control-allow-origin')}")
    return response

# ============================================================================
# Email Verification Middleware
# ============================================================================

@app.middleware("http")
async def email_verification_middleware(request, call_next):
    allowed_paths = [
        "/", "/health", "/login", "/signup", "/refresh", "/verify",
        "/verify-email", "/resend-verification", "/docs", "/openapi.json"
    ]
    path = request.url.path
    
    if path in allowed_paths or path.startswith("/uploads/") or path.startswith("/api/tor"):
        return await call_next(request)
        
    # Attempt to extract token from query params or Auth header
    token = request.query_params.get("token")
    if not token:
        auth_header = request.headers.get("Authorization")
        if auth_header and auth_header.startswith("Bearer "):
            token = auth_header.split(" ")[1]
            
    if token:
        payload = decode_token(token)
        if payload and payload.get("email_verified") is False:
            # We found a valid token but the user is explicitly unverified.
            # Block them from accessing this protected route.
            return JSONResponse(
                status_code=403, 
                content={"detail": "Email not verified. Please verify your email to perform this action."}
            )
            
    return await call_next(request)

# ============================================================================
# Routers
# ============================================================================

from admin_routes import router as admin_router
from ai_routes import router as ai_router
from block_routes import router as block_router
from status_routes import router as status_router
from group_routes import router as group_router
from report_routes import router as report_router
from announcement_routes import router as announcement_router
from admin_dashboard_routes import router as admin_dashboard_router
from dna_routes import router as dna_router
from branch_routes import router as branch_router
from future_message_routes import router as future_message_router
from tor_routes import router as tor_router
from null_north_routes import router as null_north_router
from vortex.vault_routes import router as vortex_vault_router
from vortex.group_vault_routes import router as vortex_group_vault_router
from vortex.admin_routes import router as vortex_admin_router

app.include_router(auth_router)
app.include_router(user_router)
app.include_router(message_router)
app.include_router(websocket_router)
app.include_router(upload_router)
app.include_router(connection_router)
app.include_router(admin_router)
app.include_router(ai_router)
app.include_router(vortex_vault_router)
app.include_router(vortex_group_vault_router)
app.include_router(vortex_admin_router)
app.include_router(block_router)
app.include_router(status_router)
app.include_router(group_router)
app.include_router(report_router)
app.include_router(announcement_router)
app.include_router(admin_dashboard_router)
app.include_router(dna_router)
app.include_router(branch_router)
app.include_router(future_message_router)
app.include_router(tor_router)
app.include_router(null_north_router)

UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", Path(__file__).parent / "uploads"))
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

# ============================================================================
# Root
# ============================================================================

@app.get("/")
def root():
    return {
        "message": "Chat Tornado JWT Backend Online 🌪️"
    }

@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "version": app.version,
        "gemini_configured": bool(os.getenv("GEMINI_API_KEY", "").strip()),
        "openrouter_configured": bool(os.getenv("OPENROUTER_API_KEY", "").strip()),
        "live_api_version": "v1beta",
        "default_live_model": "gemini-live-1",
    }

from ai_routes import ai_chat_direct, AIChatRequest, get_current_user_id
from database import get_db
from sqlalchemy.orm import Session
from fastapi import Depends

@app.post("/ai/chat")
async def compat_ai_chat(
    req: AIChatRequest,
    user_id: int = Depends(get_current_user_id),
    db: Session = Depends(get_db)
):
    return await ai_chat_direct(req, user_id=user_id, db=db)

# ============================================================================
# Tor In-App Catch-All Proxy Handler
# Intercepts relative searches/actions (e.g. YouTube /results, /watch, etc.)
# ============================================================================
import urllib.parse
from fastapi import Request
from tor_routes import render_tor_page, get_active_proxy_origin

from fastapi import Response
from tor_daemon import get_tor_httpx_client

@app.api_route("/{full_path:path}", methods=["GET", "POST", "PUT", "DELETE", "HEAD", "OPTIONS"])
async def catchall_tor_proxy(request: Request, full_path: str):
    # Don't intercept API endpoints or uploaded files
    if full_path.startswith("api/") or full_path.startswith("uploads/") or full_path.startswith("ai/"):
        return JSONResponse(status_code=404, content={"detail": "Not Found"})

    # 1. Check Cookie first
    target_origin = request.cookies.get("tor_active_origin")
    if target_origin:
        target_origin = target_origin.strip('"\'')

    # 2. Check Referer fallback
    if not target_origin:
        referer = request.headers.get("referer", "")
        if "url=" in referer:
            try:
                parsed_ref = urllib.parse.urlparse(referer)
                ref_params = urllib.parse.parse_qs(parsed_ref.query)
                parent_url = ref_params.get("url", [None])[0]
                if parent_url:
                    parsed_parent = urllib.parse.urlparse(parent_url)
                    target_origin = f"{parsed_parent.scheme}://{parsed_parent.netloc}"
            except Exception:
                pass

    # 3. Server-side session/client registry fallback (handles partitioned iframe cookies)
    if not target_origin:
        client_host = request.client.host if request.client else None
        target_origin = get_active_proxy_origin(client_host)

    if target_origin:
        try:
            query_str = f"?{request.url.query}" if request.url.query else ""
            target_url = urllib.parse.urljoin(target_origin, f"/{full_path}{query_str}")
            if request.method == "GET":
                return await render_tor_page(request, url=target_url)
            else:
                async with get_tor_httpx_client(timeout=25.0) as client:
                    body = await request.body()
                    fwd_headers = {}
                    for k, v in request.headers.items():
                        if k.lower() not in ("host", "content-length", "cookie"):
                            fwd_headers[k] = v
                    target_host = urllib.parse.urlparse(target_url).netloc
                    fwd_headers["Host"] = target_host
                    fwd_headers["Origin"] = f"{urllib.parse.urlparse(target_url).scheme}://{target_host}"
                    fwd_headers["Referer"] = target_url

                    fwd_resp = await client.request(
                        method=request.method,
                        url=target_url,
                        content=body,
                        headers=fwd_headers
                    )
                    resp_headers = {
                        "Access-Control-Allow-Origin": "*",
                        "Access-Control-Allow-Methods": "*",
                        "Access-Control-Allow-Headers": "*"
                    }
                    return Response(
                        content=fwd_resp.content,
                        status_code=fwd_resp.status_code,
                        media_type=fwd_resp.headers.get("content-type", "application/json"),
                        headers=resp_headers
                    )
        except Exception as e:
            print(f"[CATCHALL TOR PROXY ERROR] {e}")

    return JSONResponse(status_code=404, content={"detail": "Not Found"})