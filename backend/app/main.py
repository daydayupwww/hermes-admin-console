from pathlib import Path
from typing import Any, Literal

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .auth import create_access_token, current_user, verify_password
from .config import settings
from .hermes import hermes
from .store import audit, create_snapshot, init_db, list_audit, list_snapshots, load_snapshot
from .utils import deep_diff

app = FastAPI(title=settings.app_name, version="1.0.0")
init_db()

if settings.cors_origin_list:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )


class LoginBody(BaseModel):
    username: str
    password: str


class ConfigBody(BaseModel):
    config: dict[str, Any]
    profile: str | None = None


class EnvSetBody(BaseModel):
    key: str = Field(min_length=1, max_length=200)
    value: str
    profile: str | None = None


class EnvDeleteBody(BaseModel):
    key: str
    profile: str | None = None


class ToggleBody(BaseModel):
    enabled: bool
    profile: str | None = None


class SkillToggleBody(ToggleBody):
    name: str


class McpCreateBody(BaseModel):
    name: str
    url: str | None = None
    command: str | None = None
    args: list[str] = Field(default_factory=list)
    env: dict[str, str] = Field(default_factory=dict)
    auth: dict[str, Any] | None = None
    profile: str | None = None


class CronCreateBody(BaseModel):
    name: str
    prompt: str
    schedule: str
    deliver: str = "local"
    profile: str | None = None


class RollbackBody(BaseModel):
    snapshot_id: int


@app.get("/api/health")
async def health():
    return {"ok": True, "service": settings.app_name}


@app.post("/api/auth/login")
async def login(body: LoginBody):
    if body.username != settings.admin_username or not verify_password(body.password):
        raise HTTPException(status_code=401, detail="Invalid username or password")
    return {"access_token": create_access_token(body.username), "token_type": "bearer", "username": body.username}


@app.get("/api/auth/me")
async def me(username: str = Depends(current_user)):
    return {"username": username}


@app.get("/api/admin/overview")
async def overview(profile: str | None = None, username: str = Depends(current_user)):
    status = await hermes.request("GET", "/api/status", params={"profile": profile})
    try:
        stats = await hermes.request("GET", "/api/system/stats")
    except HTTPException as exc:
        stats = {"unavailable": True, "detail": exc.detail}
    return {"status": status, "system": stats}


@app.get("/api/admin/profiles")
async def profiles(username: str = Depends(current_user)):
    return await hermes.request("GET", "/api/profiles")


@app.get("/api/admin/config")
async def get_config(profile: str | None = None, username: str = Depends(current_user)):
    return await hermes.request("GET", "/api/config", params={"profile": profile})


@app.get("/api/admin/config/schema")
async def get_schema(username: str = Depends(current_user)):
    return await hermes.request("GET", "/api/config/schema")


@app.get("/api/admin/config/defaults")
async def get_defaults(username: str = Depends(current_user)):
    return await hermes.request("GET", "/api/config/defaults")


@app.post("/api/admin/config/preview")
async def preview_config(body: ConfigBody, username: str = Depends(current_user)):
    old = await hermes.request("GET", "/api/config", params={"profile": body.profile})
    return {"changes": deep_diff(old, body.config), "count": len(deep_diff(old, body.config))}


@app.put("/api/admin/config")
async def save_config(body: ConfigBody, username: str = Depends(current_user)):
    old = await hermes.request("GET", "/api/config", params={"profile": body.profile})
    changes = deep_diff(old, body.config)
    if not changes:
        return {"ok": True, "changed": 0}
    snap = create_snapshot(username, old, body.profile, "before config update")
    result = await hermes.request(
        "PUT", "/api/config", params={"profile": body.profile}, json={"config": body.config}
    )
    audit(username, "UPDATE", "config", profile=body.profile, summary=f"{len(changes)} config fields changed", details={"changes": changes, "snapshot_id": snap["id"]})
    return {**(result if isinstance(result, dict) else {"result": result}), "changed": len(changes), "snapshot_id": snap["id"]}


@app.get("/api/admin/env")
async def get_env(profile: str | None = None, username: str = Depends(current_user)):
    return await hermes.request("GET", "/api/env", params={"profile": profile})


@app.put("/api/admin/env")
async def set_env(body: EnvSetBody, username: str = Depends(current_user)):
    result = await hermes.request("PUT", "/api/env", params={"profile": body.profile}, json={"key": body.key, "value": body.value})
    audit(username, "UPDATE", "env", profile=body.profile, summary=f"Set secret {body.key}", details={"key": body.key, "value": "***"})
    return result


@app.delete("/api/admin/env")
async def delete_env(body: EnvDeleteBody, username: str = Depends(current_user)):
    result = await hermes.request("DELETE", "/api/env", params={"profile": body.profile}, json={"key": body.key})
    audit(username, "DELETE", "env", profile=body.profile, summary=f"Removed secret {body.key}", details={"key": body.key})
    return result


@app.get("/api/admin/skills")
async def skills(profile: str | None = None, username: str = Depends(current_user)):
    return await hermes.request("GET", "/api/skills", params={"profile": profile})


@app.put("/api/admin/skills/toggle")
async def toggle_skill(body: SkillToggleBody, username: str = Depends(current_user)):
    result = await hermes.request("PUT", "/api/skills/toggle", json={"name": body.name, "enabled": body.enabled, "profile": body.profile})
    audit(username, "UPDATE", "skill", profile=body.profile, summary=f"{body.name}: {'enabled' if body.enabled else 'disabled'}")
    return result


@app.get("/api/admin/toolsets")
async def toolsets(profile: str | None = None, username: str = Depends(current_user)):
    return await hermes.request("GET", "/api/tools/toolsets", params={"profile": profile})


@app.put("/api/admin/toolsets/{name}")
async def toggle_toolset(name: str, body: ToggleBody, username: str = Depends(current_user)):
    result = await hermes.request(
        "PUT",
        f"/api/tools/toolsets/{name}",
        json={"enabled": body.enabled, "profile": body.profile},
    )
    audit(username, "UPDATE", "toolset", profile=body.profile, summary=f"{name}: {'enabled' if body.enabled else 'disabled'}")
    return result


@app.get("/api/admin/mcp")
async def mcp(profile: str | None = None, username: str = Depends(current_user)):
    return await hermes.request("GET", "/api/mcp/servers", params={"profile": profile})


@app.post("/api/admin/mcp")
async def create_mcp(body: McpCreateBody, username: str = Depends(current_user)):
    payload = body.model_dump(exclude={"profile"}, exclude_none=True)
    result = await hermes.request("POST", "/api/mcp/servers", params={"profile": body.profile}, json=payload, timeout=120)
    audit(username, "CREATE", "mcp", profile=body.profile, summary=f"Added MCP server {body.name}", details={"name": body.name})
    return result


@app.post("/api/admin/mcp/{name}/test")
async def test_mcp(name: str, profile: str | None = None, username: str = Depends(current_user)):
    return await hermes.request("POST", f"/api/mcp/servers/{name}/test", params={"profile": profile}, timeout=120)


@app.put("/api/admin/mcp/{name}/enabled")
async def enable_mcp(name: str, body: ToggleBody, username: str = Depends(current_user)):
    result = await hermes.request("PUT", f"/api/mcp/servers/{name}/enabled", params={"profile": body.profile}, json={"enabled": body.enabled})
    audit(username, "UPDATE", "mcp", profile=body.profile, summary=f"{name}: {'enabled' if body.enabled else 'disabled'}")
    return result


@app.delete("/api/admin/mcp/{name}")
async def delete_mcp(name: str, profile: str | None = None, username: str = Depends(current_user)):
    result = await hermes.request("DELETE", f"/api/mcp/servers/{name}", params={"profile": profile})
    audit(username, "DELETE", "mcp", profile=profile, summary=f"Deleted MCP server {name}")
    return result


@app.get("/api/admin/cron")
async def cron(profile: str = "all", username: str = Depends(current_user)):
    return await hermes.request("GET", "/api/cron/jobs", params={"profile": profile or "all"})


@app.post("/api/admin/cron")
async def create_cron(body: CronCreateBody, username: str = Depends(current_user)):
    payload = body.model_dump(exclude={"profile"}, exclude_none=True)
    target_profile = body.profile or "default"
    result = await hermes.request(
        "POST", "/api/cron/jobs", params={"profile": target_profile}, json=payload
    )
    audit(username, "CREATE", "cron", profile=target_profile, summary=f"Created cron job {body.name}")
    return result


@app.post("/api/admin/cron/{job_id}/{action}")
async def cron_action(
    job_id: str,
    action: Literal["pause", "resume", "trigger"],
    profile: str | None = None,
    username: str = Depends(current_user),
):
    result = await hermes.request(
        "POST", f"/api/cron/jobs/{job_id}/{action}", params={"profile": profile}
    )
    audit(username, "ACTION", "cron", profile=profile, summary=f"{action} cron job {job_id}")
    return result


@app.delete("/api/admin/cron/{job_id}")
async def delete_cron(job_id: str, profile: str | None = None, username: str = Depends(current_user)):
    result = await hermes.request(
        "DELETE", f"/api/cron/jobs/{job_id}", params={"profile": profile}
    )
    audit(username, "DELETE", "cron", profile=profile, summary=f"Deleted cron job {job_id}")
    return result


@app.get("/api/admin/logs")
async def logs(
    file: str = "gateway",
    lines: int = Query(default=300, ge=1, le=5000),
    level: str | None = None,
    component: str | None = None,
    search: str | None = None,
    profile: str | None = None,
    username: str = Depends(current_user),
):
    return await hermes.request("GET", "/api/logs", params={"file": file, "lines": lines, "level": level, "component": component, "search": search, "profile": profile})


@app.post("/api/admin/gateway/{action}")
async def gateway(action: Literal["start", "stop", "restart"], profile: str | None = None, username: str = Depends(current_user)):
    result = await hermes.request("POST", f"/api/gateway/{action}", params={"profile": profile}, timeout=120)
    audit(username, "ACTION", "gateway", profile=profile, summary=f"Gateway {action}")
    return result


@app.post("/api/admin/ops/{action}")
async def ops(action: Literal["doctor", "security-audit", "backup"], username: str = Depends(current_user)):
    result = await hermes.request("POST", f"/api/ops/{action}", timeout=120)
    audit(username, "ACTION", "ops", summary=f"Started {action}")
    return result


@app.get("/api/admin/actions/{name}/status")
async def action_status(name: str, username: str = Depends(current_user)):
    return await hermes.request("GET", f"/api/actions/{name}/status")


@app.get("/api/admin/update/check")
async def update_check(force: bool = False, username: str = Depends(current_user)):
    return await hermes.request("GET", "/api/hermes/update/check", params={"force": 1 if force else None}, timeout=120)


@app.get("/api/admin/audit")
async def audit_log(limit: int = 200, username: str = Depends(current_user)):
    return {"items": list_audit(limit)}


@app.get("/api/admin/snapshots")
async def snapshots(limit: int = 100, username: str = Depends(current_user)):
    return {"items": list_snapshots(limit)}


@app.post("/api/admin/snapshots/rollback")
async def rollback(body: RollbackBody, username: str = Depends(current_user)):
    try:
        meta, config = load_snapshot(body.snapshot_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="Snapshot not found")
    profile = meta.get("profile")
    current = await hermes.request("GET", "/api/config", params={"profile": profile})
    safety = create_snapshot(username, current, profile, f"before rollback to snapshot {body.snapshot_id}")
    result = await hermes.request("PUT", "/api/config", params={"profile": profile}, json={"config": config})
    audit(username, "ROLLBACK", "config", profile=profile, summary=f"Rolled back to snapshot {body.snapshot_id}", details={"safety_snapshot_id": safety["id"]})
    return {"ok": True, "result": result, "safety_snapshot_id": safety["id"]}


# Serve the React build when present. API routes remain authoritative.
static_dir = Path(settings.static_dir)
assets_dir = static_dir / "assets"
if assets_dir.exists():
    app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")


@app.get("/{full_path:path}", include_in_schema=False)
async def spa(full_path: str):
    index = static_dir / "index.html"
    if index.exists():
        return FileResponse(index)
    raise HTTPException(status_code=404, detail="Frontend build not found. Run npm run build and copy dist to backend/static.")
