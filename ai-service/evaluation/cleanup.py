from __future__ import annotations

import re
import shutil
import time
from pathlib import Path


_RUN_NAME = re.compile(r"run-[0-9]+")
_RUN_MARKER = ".dds-evaluation-run"


class CleanupError(RuntimeError):
    pass


def _owned_run(path: Path) -> bool:
    if not _RUN_NAME.fullmatch(path.name) or path.is_symlink() or path.is_junction() or not path.is_dir():
        return False
    marker = path / _RUN_MARKER
    return not marker.is_symlink() and marker.is_file()


def create_run_dir(root: Path) -> Path:
    path = root / f"run-{time.time_ns()}"
    try:
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
        path.mkdir(mode=0o700)
        try:
            (path / _RUN_MARKER).touch(mode=0o600, exist_ok=False)
        except OSError:
            path.rmdir()
            raise
    except OSError:
        raise CleanupError("temporary evaluation setup failed") from None
    return path


def cleanup_run(path: Path) -> bool:
    try:
        if not _owned_run(path):
            return not path.exists() and not path.is_symlink()
        shutil.rmtree(path)
        return not path.exists() and not path.is_symlink()
    except OSError:
        return False


def cleanup_stale(root: Path, max_age_seconds: int = 3600) -> int:
    removed = 0
    now = time.time()
    try:
        if not root.exists():
            return 0
        for path in root.iterdir():
            if _owned_run(path) and now - path.stat().st_mtime > max_age_seconds:
                if not cleanup_run(path):
                    raise CleanupError("temporary evaluation cleanup failed")
                removed += 1
    except OSError:
        raise CleanupError("temporary evaluation cleanup failed") from None
    return removed

