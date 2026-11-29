import logging
import sys


def setup_logging(level: int = logging.INFO) -> logging.Logger:
    """Configure consistent structured logging for the backend."""
    formatter = logging.Formatter(
        "%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(formatter)

    root_logger = logging.getLogger("jobpulse")
    if not root_logger.handlers:
        root_logger.addHandler(handler)
    root_logger.setLevel(level)
    return root_logger


logger = setup_logging()
