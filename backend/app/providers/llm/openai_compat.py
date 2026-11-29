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


class OpenAICompatibleProvider(BaseLLMProvider):
    provider_name = "openai"

    def __init__(self) -> None:
        settings = get_settings()
        self.api_key = settings.openai_api_key
        self.base_url = settings.openai_base_url.rstrip("/")
        self.model_name = settings.openai_model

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

        messages = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": prompt})

        with httpx.Client(timeout=20.0) as client:
            resp = client.post(
                f"{self.base_url}/chat/completions",
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={"model": self.model_name, "messages": messages},
            )
        resp.raise_for_status()
        text = resp.json()["choices"][0]["message"]["content"]
        return LLMResponse(
            provider=self.provider_name,
            model=self.model_name,
            text=text,
            structured=_try_parse_json(text),
            used_fallback=False,
        )


class OllamaProvider(BaseLLMProvider):
    provider_name = "ollama"

    def __init__(self) -> None:
        settings = get_settings()
        self.base_url = settings.ollama_base_url.rstrip("/")
        self.model_name = settings.ollama_model

    def is_configured(self) -> bool:
        return bool(self.base_url.strip())

    def generate_text(self, prompt: str, system_prompt: str = "") -> LLMResponse:
        full_prompt = f"{system_prompt}\n\n{prompt}".strip() if system_prompt else prompt
        with httpx.Client(timeout=25.0) as client:
            resp = client.post(
                f"{self.base_url}/api/generate",
                json={"model": self.model_name, "prompt": full_prompt, "stream": False},
            )
        resp.raise_for_status()
        text = resp.json().get("response", "")
        return LLMResponse(
            provider=self.provider_name,
            model=self.model_name,
            text=text,
            structured=_try_parse_json(text),
            used_fallback=False,
        )
