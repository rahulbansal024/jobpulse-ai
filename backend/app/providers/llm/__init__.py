from app.core.config import get_settings
from app.providers.llm.base import BaseLLMProvider
from app.providers.llm.gemini import GeminiProvider
from app.providers.llm.openai_compat import OllamaProvider, OpenAICompatibleProvider


def get_llm_provider() -> BaseLLMProvider:
    """Return configured LLM provider based on LLM_PROVIDER environment variable."""
    name = (get_settings().llm_provider or "gemini").strip().lower()
    if name == "openai":
        return OpenAICompatibleProvider()
    if name == "ollama":
        return OllamaProvider()
    return GeminiProvider()


__all__ = [
    "BaseLLMProvider",
    "GeminiProvider",
    "OpenAICompatibleProvider",
    "OllamaProvider",
    "get_llm_provider",
]
