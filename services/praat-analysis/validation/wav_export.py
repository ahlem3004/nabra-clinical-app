"""M6.1 — validation-only WAV export for independent Praat cross-validation.

This module is VALIDATION TOOLING, not production code: it exists so the M5.1
battery runner can (a) encode each deterministic synthetic signal to PCM16 WAV
exactly once, (b) feed those exact bytes to analysis.analyze_wav_bytes (the
production path), and (c) optionally write the same bytes to an export
directory with a manifest, so standalone Praat can later be run over the very
files that produced the recorded metrics.

Design invariants (enforced here and regression-tested):
  - one encode per case (run_case calls the encoder exactly once);
  - the bytes passed to analysis are byte-for-byte the bytes written to disk;
  - the manifest is generated from the ACTUAL exported files (re-read + hashed);
  - case IDs are unique — collisions raise instead of overwriting;
  - an export directory must be COMPLETELY empty — re-runs fail safely;
  - with export disabled, no files or directories are created.

M6.1.1 HARDENING (safe export & import-safe CLI, 2026-11-30):
  - the export directory must be COMPLETELY empty: ANY existing entry (file,
    directory, or symlink) is refused, and symlinks are never followed (a
    symlinked export path itself is refused too);
  - every WAV and manifest.json is written to a unique temporary file in the
    SAME directory, flushed and closed, then atomically published via
    Path.replace(); an existing destination is never overwritten; temporary
    files are cleaned up after failures, and a post-publish byte-verification
    failure removes the published file;
  - wav_facts() reports the WAV compression type; anything other than 'NONE'
    is rejected BEFORE any file is written;
  - (runner side) argparse happens only in main(): importing validate_metrics
    never parses arguments, never runs the battery, and never creates files.
"""
from __future__ import annotations

import hashlib
import io
import json
import wave
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

SR = 16000
MANIFEST_SCHEMA = "nabra-validation-wav-manifest/v1"
WAV_ENCODING = "mono PCM signed 16-bit little-endian"


def wav_bytes(samples: np.ndarray, sr: int = SR) -> bytes:
    import wave

    # M5.1: fail loudly if a fixture exceeds the PCM16 range — silently
    # clipping the signal invalidates the declared construct (this is exactly
    # the defect class the M5.1 review found in the M5.0 shimmer fixtures).
    peak = float(np.max(np.abs(samples)))
    if peak > 1.0:
        raise ValueError(f"fixture exceeds PCM16 range (max |sample| = {peak}); fix the fixture, do not rely on clipping")
    pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())
    return bytes(buf.getvalue())


def decode_wav_pcm16(data: bytes, sr: int = SR) -> np.ndarray:
    """Decode a PCM16 WAV produced by wav_bytes back to float samples in [-1, 1]
    (exact inverse of the encode scaling), for fixture verification on the
    ACTUAL encoded signal."""
    import io  # M5.1 review: self-contained on purpose (wav_bytes pattern)
    import wave

    with wave.open(io.BytesIO(data), "rb") as w:
        if w.getnchannels() != 1 or w.getsampwidth() != 2 or w.getframerate() != sr:
            raise ValueError("unexpected WAV layout in fixture verification")
        raw = w.readframes(w.getnframes())
    return np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32767.0


def wav_facts(data: bytes) -> dict:
    """Header facts parsed from actual WAV bytes (used for manifest entries and
    layout validation). M6.1.1: includes the WAV compression type."""
    import wave

    with wave.open(io.BytesIO(data), "rb") as w:
        return {
            "channels": w.getnchannels(),
            "sampleWidthBytes": w.getsampwidth(),
            "frameRateHz": w.getframerate(),
            "sampleCount": w.getnframes(),
            "durationS": round(w.getnframes() / w.getframerate(), 6),
            "compressionType": w.getcomptype(),
        }


def _facts_acceptable(facts: dict, sample_rate: int) -> bool:
    """M6.1.1: mono PCM16 at the expected rate, uncompressed ('NONE') only."""
    return (
        facts["channels"] == 1
        and facts["sampleWidthBytes"] == 2
        and facts["frameRateHz"] == sample_rate
        and facts["compressionType"] == "NONE"
    )


def _atomic_write(target: Path, data: bytes) -> bytes:
    """M6.1.1 atomic publish: write `data` to a UNIQUE temporary file in the
    SAME directory as `target`, flush and close it, then publish atomically via
    Path.replace(). An existing destination is never overwritten; the temp file
    is cleaned up if writing or publishing fails; the published file is re-read
    and byte-verified (a verification failure removes it — no partial finals).
    Returns the bytes actually on disk."""
    import os
    import uuid as _uuid

    if target.exists() or target.is_symlink():
        raise FileExistsError(f"refusing to overwrite existing file: {target}")
    tmp = target.parent / f".{target.name}.{os.getpid()}.{_uuid.uuid4().hex}.tmp"
    published = False
    try:
        with open(tmp, "wb") as fh:
            fh.write(data)
            fh.flush()
            os.fsync(fh.fileno())
        tmp.replace(target)
        published = True
    finally:
        if not published:
            try:
                tmp.unlink()
            except FileNotFoundError:
                pass
    try:
        stored = target.read_bytes()
        if stored != data:
            raise IOError(f"export verification failed: bytes on disk differ for {target.name}")
        return stored
    except BaseException:
        try:
            target.unlink()
        except FileNotFoundError:
            pass
        raise


class ValidationWavExporter:
    """Collects per-case WAV provenance; writes files + manifest only when enabled."""

    def __init__(self, export_dir=None, sample_rate: int = SR):
        self.sample_rate = sample_rate
        self.export_dir = Path(export_dir) if export_dir is not None else None
        self.entries: list[dict] = []
        self._case_ids: set[str] = set()
        if self.export_dir is not None:
            # M6.1.1: refuse symlinks and non-directories outright; never follow.
            if self.export_dir.is_symlink():
                raise RuntimeError(f"export directory is a symlink ({self.export_dir}); refusing to follow it")
            if self.export_dir.exists():
                if not self.export_dir.is_dir():
                    raise RuntimeError(f"export path exists and is not a directory: {self.export_dir}")
            else:
                self.export_dir.mkdir(parents=True)
            # ANY existing entry (file, directory, or symlink) is a refusal —
            # iterdir() lists entries without following symlinks.
            entries = sorted(entry.name for entry in self.export_dir.iterdir())
            if entries:
                raise RuntimeError(
                    f"export directory not empty ({len(entries)} entries, e.g. {entries[0]}); "
                    "refusing to overwrite — use a fresh directory"
                )

    @property
    def enabled(self) -> bool:
        return self.export_dir is not None

    def register(self, case_id: str, wav_data: bytes, description: str = "") -> dict:
        """Record a case; write the exact bytes when export is enabled. Layout
        and compression are validated from the in-memory bytes BEFORE anything
        is written; the manifest entry is derived from the bytes ACTUALLY on
        disk (re-read after the atomic publish)."""
        if case_id in self._case_ids:
            raise ValueError(f"duplicate case_id '{case_id}' — refusing to overwrite")
        self._case_ids.add(case_id)
        filename = f"{case_id}.wav"
        pre = wav_facts(wav_data)
        if not _facts_acceptable(pre, self.sample_rate):
            raise ValueError(f"unexpected WAV layout for {filename}: {pre}")
        if self.enabled:
            stored = _atomic_write(self.export_dir / filename, wav_data)
        else:
            stored = wav_data
        post = wav_facts(stored)
        if post != pre:
            raise IOError(f"export verification failed: header facts differ on disk for {filename} ({post} != {pre})")
        entry = {
            "caseId": case_id,
            "filename": filename,
            "sha256": hashlib.sha256(stored).hexdigest(),
            "byteSize": len(stored),
            "sampleCount": post["sampleCount"],
            "durationS": post["durationS"],
            "channels": post["channels"],
            "sampleWidthBytes": post["sampleWidthBytes"],
            "frameRateHz": post["frameRateHz"],
            "compressionType": post["compressionType"],
            "description": description,
        }
        self.entries.append(entry)
        return entry

    def write_manifest(self, engine_versions: dict, generator: str = "", seed=None) -> dict:
        if not self.enabled:
            raise RuntimeError("manifest requested but export is disabled")
        manifest = {
            "schema": MANIFEST_SCHEMA,
            "generatedAtUtc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "generator": generator,
            "seed": seed,
            "engine": engine_versions,
            "sampleRateHz": self.sample_rate,
            "wavEncoding": WAV_ENCODING,
            "standalonePraat": {
                "expectedVersion": None,
                "note": (
                    "Standalone Praat version is intentionally NOT assumed or pinned by this "
                    "manifest (the M6.1 objective names standalone Praat 7.0.03 as the intended "
                    "cross-validation engine, but this run does not assert it): record the exact "
                    "version you execute with during cross-validation. The embedded engine "
                    "versions above apply to the metric values generated alongside this export."
                ),
            },
            "caseCount": len(self.entries),
            "cases": self.entries,
        }
        # M6.1.1: atomic publish; _atomic_write refuses an existing manifest.
        _atomic_write(self.export_dir / "manifest.json", (json.dumps(manifest, indent=2, ensure_ascii=False) + "\n").encode("utf-8"))
        return manifest


def run_case(exporter: "ValidationWavExporter", analyze_fn, encode_fn, case_id: str, samples, description: str = "", on_bytes=None, **overrides):
    """M6.1 single-encode case pipeline (validation-only):
    encode ONCE -> register/export those bytes -> optional hook receiving the
    SAME bytes (e.g. shimmer fixture verification) -> analysis on those exact
    bytes. Returns the analysis result unchanged."""
    wav_data = encode_fn(samples)                       # exactly once per case
    exporter.register(case_id, wav_data, description)   # writes iff export enabled
    if on_bytes is not None:
        on_bytes(wav_data)
    return analyze_fn(wav_data, **overrides)
