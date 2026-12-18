"""Cross-platform log directory + rotating file handler setup.

The Electron host mirrors our stdout/stderr to <userData>/logs/sidecar.log,
but that is "what the parent saw" and gets truncated under broken-pipe
conditions. We open a *second* logger on disk inside the sidecar so the
full traceback for any internal exception always survives.

Log dir resolution (first hit wins):
  1. $MINICPM_LOG_DIR   (Electron sets this in packaged mode)
  2. macOS  → ~/Library/Logs/Nyx/sidecar/
  3. Linux  → $XDG_STATE_HOME/minicpm-sidecar/ or ~/.local/state/minicpm-sidecar/
  4. Win    → %LOCALAPPDATA%\\Nyx\\logs\\
  5. <gateway pkg dir>/.logs/  (dev fallback)
"""

from __future__ import annotations

import logging
import logging.handlers
import os
import platform
import sys
from pathlib import Path
from typing import Optional

_LOGGER_NAME = "minicpm.gateway"
_logger_initialized = False


def resolve_log_dir() -> Path:
    env = os.environ.get("MINICPM_LOG_DIR")
    if env:
        return Path(env).expanduser().resolve()
    system = platform.system()
    if system == "Darwin":
        return Path.home() / "Library" / "Logs" / "Nyx" / "sidecar"
    if system == "Linux":
        xdg = os.environ.get("XDG_STATE_HOME")
        base = Path(xdg).expanduser() if xdg else Path.home() / ".local" / "state"
        return base / "minicpm-sidecar"
    if system == "Windows":
        appdata = os.environ.get("LOCALAPPDATA") or os.environ.get("APPDATA")
        if appdata:
            return Path(appdata) / "Nyx" / "logs"
    return Path(__file__).resolve().parent.parent / ".logs"


def init_logging(level: int = logging.INFO) -> logging.Logger:
    """Configure the gateway logger once. Subsequent calls return the same logger."""
    global _logger_initialized
    log = logging.getLogger(_LOGGER_NAME)
    if _logger_initialized:
        return log
    log.setLevel(level)
    log.propagate = False

    fmt = logging.Formatter(
        "%(asctime)s %(levelname)s [%(name)s] %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )

    stream = logging.StreamHandler(sys.stderr)
    stream.setFormatter(fmt)
    log.addHandler(stream)

    try:
        log_dir = resolve_log_dir()
        log_dir.mkdir(parents=True, exist_ok=True)
        path = log_dir / "sidecar-internal.log"
        fh = logging.handlers.RotatingFileHandler(
            path, maxBytes=2 * 1024 * 1024, backupCount=2, encoding="utf-8"
        )
        fh.setFormatter(fmt)
        log.addHandler(fh)
        log.info("file logger -> %s", path)
    except Exception as exc:  # pragma: no cover - degraded but still usable
        log.warning("file logger init failed: %s", exc)

    _logger_initialized = True
    return log


def get_logger() -> logging.Logger:
    return logging.getLogger(_LOGGER_NAME) if _logger_initialized else init_logging()


# Every logger the Claude client's HTTP stack creates: each name that anthropic 2.22 (its own, and one per
# module that logs), httpx2 and httpcore2 2.18 pass to `logging.getLogger`, plus the parents "httpcore2" and
# the older `httpx` and `httpcore` that are installed beside them. A test reads the installed packages'
# source and fails when this list misses a name (an SDK upgrade can add one).
_THIRD_PARTY_LOGGERS = (
    "anthropic",
    "anthropic._base_client",
    "anthropic._response",
    "anthropic._tracing",
    "anthropic.lib._tracing._api_call",
    "anthropic.lib._tracing._response",
    "anthropic.lib._tracing._streaming",
    "anthropic.lib._tracing._tools",
    "anthropic.lib._tracing._work",
    "anthropic.lib.credentials._auth",
    "anthropic.lib.credentials._cache",
    "anthropic.lib.credentials._providers",
    "anthropic.lib.credentials._workload",
    "anthropic.lib.environments._lease",
    "anthropic.lib.environments._poller",
    "anthropic.lib.environments._worker",
    "anthropic.lib.middleware",
    "anthropic.lib.threads._thread_state",
    "anthropic.lib.tools._beta_functions",
    "anthropic.lib.tools._beta_runner",
    "anthropic.lib.tools._beta_session_runner",
    "anthropic.lib.tools._toolsets._runnable",
    "anthropic.lib.tools.agent_toolset",
    "httpx",
    "httpcore",
    "httpx2",
    "httpcore2",
    "httpcore2.connection",
    "httpcore2.http11",
    "httpcore2.http2",
    "httpcore2.proxy",
    "httpcore2.socks",
)


def pin_third_party_loggers() -> None:
    """Hold the Claude client's HTTP loggers at WARNING, whatever the root logger or the environment says.

    Belt and braces: the SDK already redacts credential headers in what it logs, but request URLs, proxy
    settings and error details are not worth logging at all. Calling it again changes nothing. The SDK also
    sets its own level when it is imported (ANTHROPIC_LOG), and it is imported lazily, so
    `cloud._default_client` calls this again after the import.
    """
    for name in _THIRD_PARTY_LOGGERS:
        logging.getLogger(name).setLevel(logging.WARNING)


def install_broken_pipe_guard() -> None:
    """Swap stdout for /dev/null on BrokenPipeError so a dead parent can't kill us."""

    real_print = print

    def safe_print(*args, **kwargs) -> None:
        try:
            real_print(*args, **kwargs)
        except (BrokenPipeError, OSError):
            try:
                sys.stdout = open(os.devnull, "w")
                sys.stderr = open(os.devnull, "w")
            except Exception:
                pass

    import builtins

    builtins.print = safe_print  # type: ignore[assignment]
