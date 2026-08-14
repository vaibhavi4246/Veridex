"""Shared utilities: config loading, text helpers, paths."""
from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
CONFIG_DIR = ROOT / "config"
ARTIFACTS_DIR = ROOT / "artifacts"


@lru_cache(maxsize=4)
def load_rubric(path: str | None = None) -> dict:
    p = Path(path) if path else CONFIG_DIR / "rubric.yaml"
    with open(p, "r", encoding="utf-8") as f:
        return yaml.safe_load(f)


@lru_cache(maxsize=4)
def load_weights(path: str | None = None) -> dict:
    p = Path(path) if path else CONFIG_DIR / "weights.yaml"
    with open(p, "r", encoding="utf-8") as f:
        return yaml.safe_load(f)


_WORD_RE = re.compile(r"[a-z0-9][a-z0-9\+\#\.\-]*")


def tokenize(text: str) -> list[str]:
    return _WORD_RE.findall((text or "").lower())


def contains_any(haystack: str, needles: list[str]) -> bool:
    h = (haystack or "").lower()
    return any(n in h for n in needles)


def count_any(haystack: str, needles: list[str]) -> int:
    h = (haystack or "").lower()
    return sum(h.count(n) for n in needles)


def clamp(x: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, x))


def safe_div(a: float, b: float, default: float = 0.0) -> float:
    return a / b if b else default
