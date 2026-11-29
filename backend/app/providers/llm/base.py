from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Dict, List


@dataclass
class LLMResponse:
    provider: str
    model: str
    text: str
    structured: Dict[str, Any] = field(default_factory=dict)
    used_fallback: bool = False


class BaseLLMProvider(ABC):
    """Pluggable provider contract for Gemini, OpenAI-compatible, and local Ollama models."""

    provider_name: str
    model_name: str

    @abstractmethod
    def is_configured(self) -> bool:
        raise NotImplementedError

    @abstractmethod
    def generate_text(self, prompt: str, system_prompt: str = "") -> LLMResponse:
        raise NotImplementedError

    def analyze_job_description(self, title: str, description: str) -> Dict[str, Any]:
        """Semantic JD interpretation returning mandatory/preferred/soft skills & role focus."""
        if not self.is_configured():
            return {}
        prompt = (
            f"Analyze this job posting strictly without inventing requirements.\n"
            f"Title: {title}\nDescription: {description[:3000]}\n"
            "Return concise JSON with keys: summary (string), mandatory_skills (list), "
            "preferred_skills (list), soft_skills (list), role_focus (string)."
        )
        res = self.generate_text(prompt, system_prompt="Extract factual JD details only in JSON.")
        return res.structured or {"summary": res.text}
