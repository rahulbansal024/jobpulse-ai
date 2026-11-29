import base64
import json
import re
from typing import Any, Dict

import httpx

from app.core.config import get_settings
from app.providers.llm.base import BaseLLMProvider, LLMResponse


def _try_parse_json(text: str) -> Dict[str, Any]:
    cleaned = re.sub(r"^```(?:json)?|```$", "", (text or "").strip(), flags=re.MULTILINE).strip()
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


class GeminiProvider(BaseLLMProvider):
    provider_name = "gemini"

    def __init__(self) -> None:
        settings = get_settings()
        self.api_key = settings.gemini_api_key
        self.model_name = settings.gemini_model

    def is_configured(self) -> bool:
        return bool(self.api_key.strip())

    def generate_text(self, prompt: str, system_prompt: str = "") -> LLMResponse:
        if not self.is_configured():
            return LLMResponse(
                provider=self.provider_name,
                model=self.model_name,
                text="",
                used_fallback=True,
            )

        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model_name}:generateContent"
        payload: Dict[str, Any] = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        }
        if system_prompt:
            payload["systemInstruction"] = {"parts": [{"text": system_prompt}]}

        with httpx.Client(timeout=30.0) as client:
            resp = client.post(
                url,
                headers={"x-goog-api-key": self.api_key},
                json=payload,
            )
        resp.raise_for_status()
        data = resp.json()
        parts = (
            (data.get("candidates") or [{}])[0]
            .get("content", {})
            .get("parts", [{}])
        )
        text = "".join(
            p.get("text", "") for p in parts if not p.get("thought")
        )
        return LLMResponse(
            provider=self.provider_name,
            model=self.model_name,
            text=text,
            structured=_try_parse_json(text),
            used_fallback=False,
        )

    def extract_pdf_text(self, pdf_bytes: bytes) -> str:
        """Use Gemini multimodal PDF reading as OCR fallback for scanned notifications."""
        if not self.is_configured() or len(pdf_bytes) > 6_000_000:
            return ""
        b64 = base64.b64encode(pdf_bytes).decode("ascii")
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model_name}:generateContent"
        payload = {
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {
                            "text": (
                                "Transcribe only the visible text from this government notification PDF, "
                                "prefixing each page with '--- PAGE N ---'. Do not invent or guess illegible text."
                            )
                        },
                        {"inlineData": {"mimeType": "application/pdf", "data": b64}},
                    ],
                }
            ]
        }
        with httpx.Client(timeout=45.0) as client:
            resp = client.post(url, headers={"x-goog-api-key": self.api_key}, json=payload)
        resp.raise_for_status()
        data = resp.json()
        parts = (data.get("candidates") or [{}])[0].get("content", {}).get("parts", [{}])
        return "".join(p.get("text", "") for p in parts if not p.get("thought")).strip()
