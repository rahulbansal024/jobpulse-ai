from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Dict, List


@dataclass
class SourceFetchResult:
    source_name: str
    status: str  # ok | not_configured | blocked | unavailable
    items: List[Dict[str, Any]] = field(default_factory=list)
    message: str = ""


class BaseJobSource(ABC):
    """Contract for compliant, ToS-respecting job data sources."""

    name: str
    source_type: str
    base_url: str
    requires_auth: bool = False
    quota_protected: bool = False

    @abstractmethod
    def fetch_jobs(self, query: str = "", limit: int = 15) -> SourceFetchResult:
        """Fetch raw job payloads or report limitation honestly without inventing data."""
        raise NotImplementedError
