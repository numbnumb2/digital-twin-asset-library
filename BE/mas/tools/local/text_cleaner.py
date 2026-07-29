"""text_cleaner — 文本清洗工具"""
from __future__ import annotations
import re
from typing import Any, Dict
from mas.tools.base import BaseTool

class TextCleaner(BaseTool):
    tool_id = "text_cleaner"
    tool_name = "Text Cleaner"
    description = "Clean and normalize text: remove extra whitespace, fix encoding. Args: {text}."
    async def execute(self, params: Dict[str, Any]) -> Any:
        text = params.get("text", ""); cleaned = re.sub(r'\s+', ' ', text).strip()
        return {"cleaned_text": cleaned, "original_length": len(text), "cleaned_length": len(cleaned)}
