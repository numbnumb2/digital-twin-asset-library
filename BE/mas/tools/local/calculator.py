"""calculator — 数学计算工具"""
from __future__ import annotations
from typing import Any, Dict
from mas.tools.base import BaseTool

class Calculator(BaseTool):
    tool_id = "calculator"
    tool_name = "Calculator"
    description = "Evaluate mathematical expressions safely. Args: {expression}."
    async def execute(self, params: Dict[str, Any]) -> Any:
        expr = params.get("expression", "")
        try:
            allowed = set("0123456789+-*/.() ")
            if not all(c in allowed for c in expr): return {"error": "Unsafe expression", "expression": expr}
            return {"result": eval(expr), "expression": expr}
        except Exception as e: return {"error": str(e), "expression": expr}
