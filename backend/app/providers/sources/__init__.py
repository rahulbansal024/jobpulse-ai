from app.providers.sources.adzuna import AdzunaIndiaSource
from app.providers.sources.arbeitnow import ArbeitnowSource
from app.providers.sources.base import BaseJobSource, SourceFetchResult
from app.providers.sources.gov_rss import OfficialGovFeedSource
from app.providers.sources.remotive import RemotiveSource

ALL_SOURCES: list[BaseJobSource] = [
    RemotiveSource(),
    ArbeitnowSource(),
    AdzunaIndiaSource(),
    OfficialGovFeedSource(),
]

__all__ = [
    "ALL_SOURCES",
    "BaseJobSource",
    "SourceFetchResult",
    "RemotiveSource",
    "ArbeitnowSource",
    "AdzunaIndiaSource",
    "OfficialGovFeedSource",
]
