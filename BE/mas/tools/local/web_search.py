"""web_search — 网络搜索工具 (DuckDuckGo / Bing 多引擎降级)"""
from __future__ import annotations
import asyncio
import logging
import random
from typing import Any, Dict, Optional
from mas.tools.base import BaseTool

class WebSearchTool(BaseTool):
    tool_id = "web_search"
    tool_name = "Web Search"
    description = (
        "Search the web for information. "
        "Args: {\"query\": \"search terms\", \"max_results\": 10}. "
        "Returns: {results: [{title, url, snippet}], count, engine}."
    )
    _search_semaphore: Optional[asyncio.Semaphore] = None
    _search_counter: int = 0

    @classmethod
    def _get_semaphore(cls) -> asyncio.Semaphore:
        if cls._search_semaphore is None:
            cls._search_semaphore = asyncio.Semaphore(2)
        return cls._search_semaphore

    async def execute(self, params: Dict[str, Any]) -> Any:
        query = params.get("query", "") or params.get("input", "") or params.get("q", "")
        max_results = int(params.get("max_results", 10))
        if not query:
            return {"error": "No search query provided", "results": [], "count": 0}
        WebSearchTool._search_counter += 1
        my_order = WebSearchTool._search_counter
        stagger = min(random.uniform(0.5, 2.0) * my_order, 5.0)
        sem = self._get_semaphore()
        self._logger.info(f"Web search: query='{query}' (pos={my_order}, stagger={stagger:.1f}s)")
        await asyncio.sleep(stagger)
        async with sem:
            return await self._do_search(query, max_results)

    async def _do_search(self, query: str, max_results: int) -> Dict[str, Any]:
        engines = [("bing", self._search_bing), ("bing_cn", self._search_bing_cn), ("duckduckgo", self._search_ddg)]
        last_error = ""
        errors_detail: list = []
        for idx, (engine_name, search_fn) in enumerate(engines):
            if idx > 0:
                await asyncio.sleep(1.0)
            try:
                results = await search_fn(query, max_results)
                if results:
                    return {"query": query, "results": results[:max_results],
                            "count": len(results[:max_results]), "engine": engine_name, "status": "ok"}
                last_error = f"{engine_name}: returned 0 results"
                errors_detail.append(last_error)
            except Exception as e:
                err_type = type(e).__name__
                err_msg = str(e)[:150] or "(no details)"
                last_error = f"{engine_name}: {err_type}: {err_msg}"
                errors_detail.append(last_error)
                self._logger.warning(f"Search engine {engine_name} failed: {err_type}: {err_msg}")
        return {
            "error": f"⚠ 网络搜索工具不可用。全部 {len(engines)} 个搜索引擎均失败。",
            "errors_detail": errors_detail,
            "suggestion": "搜索工具当前无法使用，请不要继续重试。请直接使用你自身的知识来完成任务，在 [output]: 后输出结果。",
            "query": query, "results": [], "count": 0,
            "engines_tried": [e[0] for e in engines],
        }

    async def _search_bing(self, query: str, max_results: int) -> list:
        import httpx, re as _re, html as _html, urllib.parse as _urlparse
        headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36", "Accept-Language": "en-US,en;q=0.9"}
        url = f"https://www.bing.com/search?q={_urlparse.quote_plus(query)}&count={max_results}"
        async with httpx.AsyncClient(timeout=15, follow_redirects=True) as client:
            resp = await client.get(url, headers=headers); resp.raise_for_status(); body = resp.text
        results = []
        for block in _re.findall(r'<li class="b_algo">(.*?)</li>', body, _re.DOTALL)[:max_results]:
            m = _re.search(r'<a\s+href="(https?://[^"]+)"[^>]*>(.*?)</a>', block, _re.DOTALL)
            if not m: continue
            title = _html.unescape(_re.sub(r"<[^>]+>", "", m.group(2)).strip())
            sm = _re.search(r'<p[^>]*>(.*?)</p>', block, _re.DOTALL)
            snippet = _html.unescape(_re.sub(r"<[^>]+>", "", sm.group(1)).strip()) if sm else ""
            if m.group(1) and title: results.append({"title": title, "url": m.group(1), "snippet": snippet[:200]})
        return results

    async def _search_bing_cn(self, query: str, max_results: int) -> list:
        import httpx, re as _re, html as _html, urllib.parse as _urlparse
        headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36", "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"}
        url = f"https://cn.bing.com/search?q={_urlparse.quote_plus(query)}&count={max_results}"
        async with httpx.AsyncClient(timeout=15, follow_redirects=True) as client:
            resp = await client.get(url, headers=headers); resp.raise_for_status(); body = resp.text
        results = []
        for block in _re.findall(r'<li class="b_algo">(.*?)</li>', body, _re.DOTALL)[:max_results]:
            m = _re.search(r'<a\s+href="(https?://[^"]+)"[^>]*>(.*?)</a>', block, _re.DOTALL)
            if not m: continue
            title = _html.unescape(_re.sub(r"<[^>]+>", "", m.group(2)).strip())
            sm = _re.search(r'<p[^>]*>(.*?)</p>', block, _re.DOTALL)
            snippet = _html.unescape(_re.sub(r"<[^>]+>", "", sm.group(1)).strip()) if sm else ""
            if m.group(1) and title: results.append({"title": title, "url": m.group(1), "snippet": snippet[:200]})
        return results

    async def _search_ddg(self, query: str, max_results: int) -> list:
        import httpx, re as _re, html as _html
        headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
        async with httpx.AsyncClient(timeout=15, follow_redirects=True) as client:
            resp = await client.post("https://html.duckduckgo.com/html/", data={"q": query, "b": ""}, headers=headers)
            resp.raise_for_status(); body = resp.text
        results = []
        for href, th, sh in _re.findall(r'<a rel="nofollow" class="result__a" href="([^"]+)"[^>]*>(.*?)</a>.*?<a class="result__snippet"[^>]*>(.*?)</a>', body, _re.DOTALL)[:max_results]:
            title = _html.unescape(_re.sub(r"<[^>]+>", "", th).strip())
            snippet = _html.unescape(_re.sub(r"<[^>]+>", "", sh).strip())
            if "uddg=" in href:
                import urllib.parse; href = urllib.parse.parse_qs(urllib.parse.urlparse(href).query).get("uddg", [href])[0]
            if href and title: results.append({"title": title, "url": href, "snippet": snippet[:200]})
        return results

    def get_schema(self) -> dict:
        return {
            "name": self.tool_id,
            "description": "联网搜索引擎，获取相关网页摘要",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "搜索关键词"},
                    "max_results": {"type": "integer", "description": "最大返回结果数 (默认5)"}
                },
                "required": ["query"]
            }
        }
