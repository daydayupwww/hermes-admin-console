import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .config import settings

DB_PATH = settings.data_dir / "admin.db"
SNAPSHOT_DIR = settings.data_dir / "snapshots"
SNAPSHOT_DIR.mkdir(parents=True, exist_ok=True)


def _conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with _conn() as c:
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS audit_log (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              at TEXT NOT NULL,
              username TEXT NOT NULL,
              action TEXT NOT NULL,
              target TEXT NOT NULL,
              profile TEXT,
              summary TEXT,
              details_json TEXT
            )
            """
        )
        c.execute(
            """
            CREATE TABLE IF NOT EXISTS snapshots (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              at TEXT NOT NULL,
              username TEXT NOT NULL,
              profile TEXT,
              reason TEXT,
              file_path TEXT NOT NULL
            )
            """
        )


def audit(username: str, action: str, target: str, *, profile: str | None = None, summary: str = "", details: Any = None) -> None:
    at = datetime.now(timezone.utc).isoformat()
    payload = json.dumps(details, ensure_ascii=False, default=str) if details is not None else None
    with _conn() as c:
        c.execute(
            "INSERT INTO audit_log(at, username, action, target, profile, summary, details_json) VALUES(?,?,?,?,?,?,?)",
            (at, username, action, target, profile, summary, payload),
        )


def list_audit(limit: int = 200) -> list[dict[str, Any]]:
    limit = min(max(limit, 1), 1000)
    with _conn() as c:
        rows = c.execute("SELECT * FROM audit_log ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
    out = []
    for row in rows:
        d = dict(row)
        if d.get("details_json"):
            try:
                d["details"] = json.loads(d.pop("details_json"))
            except Exception:
                pass
        else:
            d.pop("details_json", None)
        out.append(d)
    return out


def create_snapshot(username: str, config: dict[str, Any], profile: str | None, reason: str) -> dict[str, Any]:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    safe_profile = (profile or "default").replace("/", "_")
    path = SNAPSHOT_DIR / f"{stamp}-{safe_profile}.json"
    path.write_text(json.dumps(config, ensure_ascii=False, indent=2), encoding="utf-8")
    at = datetime.now(timezone.utc).isoformat()
    with _conn() as c:
        cur = c.execute(
            "INSERT INTO snapshots(at, username, profile, reason, file_path) VALUES(?,?,?,?,?)",
            (at, username, profile, reason, str(path)),
        )
        snapshot_id = cur.lastrowid
    return {"id": snapshot_id, "at": at, "profile": profile, "reason": reason, "file_path": str(path)}


def list_snapshots(limit: int = 100) -> list[dict[str, Any]]:
    with _conn() as c:
        rows = c.execute("SELECT * FROM snapshots ORDER BY id DESC LIMIT ?", (min(max(limit, 1), 500),)).fetchall()
    return [dict(r) for r in rows]


def load_snapshot(snapshot_id: int) -> tuple[dict[str, Any], dict[str, Any]]:
    with _conn() as c:
        row = c.execute("SELECT * FROM snapshots WHERE id = ?", (snapshot_id,)).fetchone()
    if not row:
        raise KeyError(snapshot_id)
    meta = dict(row)
    path = Path(meta["file_path"])
    return meta, json.loads(path.read_text(encoding="utf-8"))
