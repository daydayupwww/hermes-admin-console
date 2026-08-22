import re
from typing import Any
from urllib.parse import urlencode

import httpx
from fastapi import HTTPException

from .config import settings


_TOKEN_RE = re.compile(r'window\.__HERMES_SESSION_TOKEN__\s*=\s*["\']([^"\']+)["\']')
_SESSION_HEADER = "X-Hermes-Session-Token"


class HermesClient:
    def __init__(self) -> None:
        self._session_token: str | None = None

    def _url(self, path: str, params: dict[str, Any] | None = None) -> str:
        base = settings.hermes_api_base_url.rstrip("/")
        path = "/" + path.lstrip("/")
        if params:
            clean = {k: v for k, v in params.items() if v not in (None, "")}
            if clean:
                return f"{base}{path}?{urlencode(clean, doseq=True)}"
        return f"{base}{path}"

    async def _discover_loopback_token(self, client: httpx.AsyncClient) -> str | None:
        """Read the ephemeral token injected into the Hermes dashboard HTML.

        Current Hermes loopback dashboard protects /api/* with
        X-Hermes-Session-Token. The token is injected into GET / and can
        rotate whenever Hermes Dashboard restarts.
        """
        try:
            response = await client.get(self._url("/"), headers={"Accept": "text/html"})
            response.raise_for_status()
        except httpx.HTTPError:
            return None

        match = _TOKEN_RE.search(response.text)
        if not match:
            return None

        self._session_token = match.group(1)
        return self._session_token

    def _headers(self, token: str | None = None) -> dict[str, str]:
        headers = {"Accept": "application/json"}
        session_token = token or self._session_token
        if session_token:
            headers[_SESSION_HEADER] = session_token
        return headers

    async def request(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        json: Any = None,
        timeout: float | None = None,
    ) -> Any:
        request_timeout = timeout or settings.hermes_api_timeout_seconds

        try:
            async with httpx.AsyncClient(timeout=request_timeout) as client:
                # Discover the current loopback session token lazily.
                if not self._session_token:
                    await self._discover_loopback_token(client)

                resp = await client.request(
                    method,
                    self._url(path, params),
                    json=json,
                    headers=self._headers(),
                )

                # Hermes rotates its ephemeral dashboard token on restart.
                # Refresh from GET / and retry exactly once on 401.
                if resp.status_code == 401:
                    old_token = self._session_token
                    self._session_token = None
                    new_token = await self._discover_loopback_token(client)

                    if new_token and new_token != old_token:
                        resp = await client.request(
                            method,
                            self._url(path, params),
                            json=json,
                            headers=self._headers(new_token),
                        )
        except httpx.RequestError as exc:
            raise HTTPException(
                status_code=502,
                detail=f"Cannot reach Hermes Dashboard API: {exc}",
            )

        content_type = resp.headers.get("content-type", "")
        try:
            body = resp.json() if "json" in content_type else {"text": resp.text}
        except Exception:
            body = {"text": resp.text}

        if resp.status_code >= 400:
            detail = body.get("detail") if isinstance(body, dict) else None
            raise HTTPException(status_code=resp.status_code, detail=detail or body)

        return body


hermes = HermesClient()
