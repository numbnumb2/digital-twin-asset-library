"""web_fetch — 网页内容抓取工具"""
from __future__ import annotations
from typing import Any, Dict
from mas.tools.base import BaseTool

class WebFetchTool(BaseTool):
    tool_id = "web_fetch"
    tool_name = "Web Fetch"
    description = "Fetch and extract text content from a URL. Args: {url}. Returns page text."
    async def execute(self, params: Dict[str, Any]) -> Any:
        url = params.get("url", "") or params.get("input", "")
        if not url: return {"error": "No URL provided"}
        self._logger.info(f"Fetching: {url}")
        try:
            import httpx, re as _re
            headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
            async with httpx.AsyncClient(timeout=30, follow_redirects=True) as client:
                resp = await client.get(url, headers=headers); resp.raise_for_status(); content = resp.text
            text = _re.sub(r"<script[^>]*>.*?</script>", "", content, flags=_re.DOTALL)
            text = _re.sub(r"<style[^>]*>.*?</style>", "", text, flags=_re.DOTALL)
            text = _re.sub(r"<[^>]+>", " ", text); text = _re.sub(r"\s+", " ", text).strip()
            return {"url": url, "content": text[:3000], "length": len(text), "status_code": resp.status_code, "status": "ok"}
        except Exception as e:
            self._logger.error(f"Web fetch failed: {e}"); return {"error": str(e), "url": url}

    def get_schema(self) -> dict:
        return {
            "name": self.tool_id,
            "description": "抓取目标网页文本内容",
            "parameters": {
                "type": "object",
                "properties": {
                    "url": {"type": "string", "description": "目标网页URL"}
                },
                "required": ["url"]
            }
        }
