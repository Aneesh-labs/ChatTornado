"""Google Gemini Provider Adapter for VORTEX AI Orchestration Engine.
Supports flagship Gemini 3.8 Flash, 3.5 Flash, 3.1 Pro, streaming, vision, and REST fallbacks.
"""

import os
import re
import asyncio
import logging
from typing import List, Dict, Any, Optional, Callable
from .base import BaseAIProvider, ProviderCapabilities, AIRequest, AIResponse, TaskType

logger = logging.getLogger("chat_tornado.vortex.providers.gemini")

DEFAULT_GEMINI_MODELS = [
    "gemini-4-hydrogen",
    "gemini-helium",
    "gemini-4-neon",
    "gemini-4-carbon",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
]


class GeminiProvider(BaseAIProvider):
    def __init__(self):
        super().__init__("google_gemini")
        self._cached_models: Optional[List[Dict[str, Any]]] = None

    def _get_api_key(self) -> str:
        return (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip()

    def is_available(self) -> bool:
        return bool(self._get_api_key())

    def get_capabilities(self) -> ProviderCapabilities:
        return ProviderCapabilities(
            supports_text=True,
            supports_streaming=True,
            supports_vision=True,
            supports_tool_calling=True,
            supports_search_grounding=True,
            supports_json_schema=True,
            context_window_tokens=1000000,
            is_local=False,
            is_free_tier=True,
        )

    async def list_models(self, force_refresh: bool = False) -> List[Dict[str, Any]]:
        if self._cached_models and not force_refresh:
            return self._cached_models

        models = [
            {
                "id": "gemini-4-hydrogen",
                "name": "Gemini 4 Hydrogen",
                "provider": "Google",
                "tag": "Flagship • Next-Gen Reasoning & Speed",
                "badge": "Recommended",
                "description": "Google's flagship Gemini 4 Hydrogen model with 1M context, 65K output, multimodal understanding, and grounded search.",
                "context_length": 1048576,
                "pricing": {"is_free": True}
            },
            {
                "id": "gemini-helium",
                "name": "Gemini Helium",
                "provider": "Google",
                "tag": "Fast • Token-Efficient Default",
                "badge": "Balanced",
                "description": "Google's fast, token-efficient model for everyday chat, coding, and agentic workflows with 1M context.",
                "context_length": 1048576,
                "pricing": {"is_free": True}
            },
            {
                "id": "gemini-4-neon",
                "name": "Gemini 4 Neon",
                "provider": "Google",
                "tag": "Frontier Speed & Intelligence",
                "badge": "Frontier",
                "description": "Frontier-level intelligence with fast end-to-end task completion and 1M context.",
                "context_length": 1048576,
                "pricing": {"is_free": True}
            },
            {
                "id": "gemini-4-carbon",
                "name": "Gemini 4 Carbon",
                "provider": "Google",
                "tag": "Deepest Reasoning & Coding",
                "badge": "Deep Reasoning",
                "description": "Google's strongest reasoning model for complex engineering, proofs, and architecture reviews.",
                "context_length": 1048576,
                "pricing": {"is_free": True}
            },
            {
                "id": "gemini-3.5-flash-lite",
                "name": "Gemini 3.5 Flash Lite",
                "provider": "Google",
                "tag": "High-Throughput Fallback",
                "badge": "Fast Fallback",
                "description": "Ultra-fast, low-cost model optimized for instant replies and zero-lag fallbacks.",
                "context_length": 1048576,
                "pricing": {"is_free": True}
            },
            {
                "id": "gemini-3.1-flash-lite",
                "name": "Gemini 3.1 Flash Lite",
                "provider": "Google",
                "tag": "Lightweight Instant Tier",
                "badge": "Ultra-Light",
                "description": "Cost-efficient, high-frequency fallback tier ensuring uninterrupted replies.",
                "context_length": 1000000,
                "pricing": {"is_free": True}
            }
        ]
        self._cached_models = models
        return models

    def _extract_chunk_text(self, chunk: Any) -> str:
        if not chunk:
            return ""
        try:
            if getattr(chunk, "text", None):
                return str(chunk.text)
        except Exception:
            pass
        try:
            candidates = getattr(chunk, "candidates", None) or []
            if candidates:
                content = getattr(candidates[0], "content", None)
                if content:
                    parts = getattr(content, "parts", None) or []
                    collected = [str(getattr(p, "text", "")) for p in parts if getattr(p, "text", None)]
                    if collected:
                        return "".join(collected)
        except Exception:
            pass
        return ""

    async def generate_text(self, request: AIRequest) -> AIResponse:
        api_key = self._get_api_key()
        if not api_key:
            return AIResponse(
                text="⚡ Google Gemini API key is not configured. Add GEMINI_API_KEY to backend/.env or your host environment.",
                model_used="none",
                provider=self.name,
                success=False,
                error_message="GEMINI_API_KEY missing"
            )

        from google import genai
        from google.genai import types

        from ai_service import normalize_gemini_model
        client = genai.Client(api_key=api_key)
        normalized = normalize_gemini_model(request.preferred_model)
        preferred = normalized if normalized in DEFAULT_GEMINI_MODELS else "gemini-4-hydrogen"
        models_to_try = [preferred] + [m for m in DEFAULT_GEMINI_MODELS if m != preferred]

        # Prepare alternating contents
        contents = []
        for h in request.chat_history[-10:]:
            role = "user" if h.get("role") == "user" or h.get("is_user") else "model"
            txt = (h.get("text") or "").strip()
            if txt:
                contents.append(types.Content(role=role, parts=[types.Part.from_text(text=txt)]))

        user_parts = [types.Part.from_text(text=request.prompt)]
        contents.append(types.Content(role="user", parts=user_parts))

        for model_name in models_to_try:
            try:
                gen_config = types.GenerateContentConfig(
                    system_instruction=request.system_prompt or None,
                    temperature=request.temperature,
                    max_output_tokens=request.max_tokens,
                )
                response = await asyncio.wait_for(
                    client.aio.models.generate_content(
                        model=model_name,
                        contents=contents,
                        config=gen_config
                    ),
                    timeout=25.0
                )
                if response and response.text:
                    return AIResponse(
                        text=response.text.strip(),
                        model_used=model_name,
                        provider=self.name,
                        success=True
                    )
            except Exception as e:
                logger.warning("GeminiProvider generate error with %s: %s", model_name, e)
                continue

        return AIResponse(
            text="⚠️ Gemini neural synthesis was unable to generate a response. Please check quota and status.",
            model_used=preferred,
            provider=self.name,
            success=False,
            error_message="All Gemini models failed"
        )

    async def stream_text(
        self,
        request: AIRequest,
        on_chunk: Optional[Callable[[str], Any]] = None
    ) -> AIResponse:
        api_key = self._get_api_key()
        if not api_key:
            msg = "⚡ Google Gemini API key is not configured. Add GEMINI_API_KEY to backend/.env or your host environment."
            if on_chunk:
                await on_chunk(msg)
            return AIResponse(text=msg, model_used="none", provider=self.name, success=False)

        from google import genai
        from google.genai import types

        from ai_service import normalize_gemini_model
        client = genai.Client(api_key=api_key)
        normalized = normalize_gemini_model(request.preferred_model)
        preferred = normalized if normalized in DEFAULT_GEMINI_MODELS else "gemini-4-hydrogen"
        models_to_try = [preferred] + [m for m in DEFAULT_GEMINI_MODELS if m != preferred]

        contents = []
        for h in request.chat_history[-10:]:
            role = "user" if h.get("role") == "user" or h.get("is_user") else "model"
            txt = (h.get("text") or "").strip()
            if txt:
                contents.append(types.Content(role=role, parts=[types.Part.from_text(text=txt)]))

        contents.append(types.Content(role="user", parts=[types.Part.from_text(text=request.prompt)]))

        accumulated = ""
        for model_name in models_to_try:
            try:
                gen_config = types.GenerateContentConfig(
                    system_instruction=request.system_prompt or None,
                    temperature=request.temperature,
                    max_output_tokens=request.max_tokens,
                )
                response_stream = await client.aio.models.generate_content_stream(
                    model=model_name,
                    contents=contents,
                    config=gen_config
                )
                accumulated = ""
                async for chunk in response_stream:
                    chunk_text = self._extract_chunk_text(chunk)
                    if chunk_text:
                        accumulated += chunk_text
                        if on_chunk:
                            await on_chunk(chunk_text)

                if accumulated.strip():
                    return AIResponse(
                        text=accumulated,
                        model_used=model_name,
                        provider=self.name,
                        success=True
                    )
            except Exception as e:
                logger.warning("GeminiProvider stream error with %s: %s", model_name, e)
                continue

        # Fallback to non-stream if all streams fail
        fallback_res = await self.generate_text(request)
        if fallback_res.success and on_chunk:
            await on_chunk(fallback_res.text)
        return fallback_res
