"""M6.1 — focused tests for the opt-in deterministic WAV export.

Covers the export invariants of validation/wav_export.py and the runner's
default-mode behavior. Pure-python + subprocess only: no standalone Praat
binary is needed or used.
"""
import hashlib
import json
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "validation"))
import wav_export  # noqa: E402

RUNNER = Path(__file__).resolve().parents[1] / "validation" / "validate_metrics.py"


def _signal(n: int = 32000, amp: float = 0.5) -> np.ndarray:
    t = np.arange(n) / wav_export.SR
    return amp * np.sin(2 * np.pi * 150.0 * t)


def _noop_analyze(wav_data, **overrides):
    return {"fake": "result"}


# 1 — no export when the option is absent
def test_no_export_when_option_absent(tmp_path):
    exporter = wav_export.ValidationWavExporter(None)
    assert not exporter.enabled
    exporter.register("case_disabled", wav_export.wav_bytes(_signal(1600)), "desc")
    assert exporter.entries[0]["caseId"] == "case_disabled"      # provenance still recorded in memory
    assert list(tmp_path.iterdir()) == []                        # nothing created anywhere
    # CLI level: a default runner run creates no files in its working directory
    cwd = tmp_path / "runner-cwd"
    cwd.mkdir()
    proc = subprocess.run([sys.executable, str(RUNNER)], cwd=cwd, capture_output=True, text=True, timeout=180)
    assert proc.returncode == 0, proc.stderr[-2000:]
    assert "total=" in proc.stdout                               # unified verdict summary present
    assert list(cwd.iterdir()) == []                             # no files/directories created


# 2 — WAV bytes written equal the bytes passed to the analysis function; encoded exactly once
def test_written_bytes_equal_analyzed_bytes(tmp_path):
    captured = []
    counters = {"encode": 0, "analyze": 0}

    def spy_encode(samples):
        counters["encode"] += 1
        return wav_export.wav_bytes(samples)

    def spy_analyze(wav_data, **overrides):
        counters["analyze"] += 1
        captured.append(bytes(wav_data))
        return {"fake": "result"}

    export_dir = tmp_path / "export"
    exporter = wav_export.ValidationWavExporter(export_dir)
    result = wav_export.run_case(exporter, spy_analyze, spy_encode, "case_a", _signal(), description="d")
    assert counters == {"encode": 1, "analyze": 1}               # exactly one encode, one analysis
    written = (export_dir / "case_a.wav").read_bytes()
    assert captured[0] == written                                # SAME bytes analyzed and written
    assert result == {"fake": "result"}                          # analysis result returned unchanged


# 3 — every exported filename is unique; collisions raise, never overwrite
def test_filenames_unique_and_collisions_rejected(tmp_path):
    export_dir = tmp_path / "export"
    exporter = wav_export.ValidationWavExporter(export_dir)
    for cid in ("case_a", "case_b", "case_c"):
        wav_export.run_case(exporter, _noop_analyze, wav_export.wav_bytes, cid, _signal(1600), description="d")
    names = [entry["filename"] for entry in exporter.entries]
    assert len(names) == len(set(names)) == 3
    before = (export_dir / "case_a.wav").read_bytes()
    with pytest.raises(ValueError):
        exporter.register("case_a", wav_export.wav_bytes(_signal(1600)), "duplicate id")
    assert (export_dir / "case_a.wav").read_bytes() == before    # no silent overwrite
    with pytest.raises(FileExistsError):
        (export_dir / "y.wav").write_bytes(b"OLD")
        exporter.register("y", wav_export.wav_bytes(_signal(1600)), "pre-planted file")
    assert (export_dir / "y.wav").read_bytes() == b"OLD"


# 4 — manifest SHA-256 matches the actual exported files
def test_manifest_sha256_and_sizes_match_files(tmp_path):
    export_dir = tmp_path / "export"
    exporter = wav_export.ValidationWavExporter(export_dir)
    for cid in ("m1", "m2", "m3"):
        wav_export.run_case(exporter, _noop_analyze, wav_export.wav_bytes, cid, _signal(1600), description="d")
    manifest = exporter.write_manifest({"parselmouth": "test", "praat": "test"}, generator="test")
    on_disk = json.loads((export_dir / "manifest.json").read_text(encoding="utf-8"))
    assert on_disk == manifest                                   # manifest written == manifest returned
    assert manifest["caseCount"] == 3
    for entry in manifest["cases"]:
        data = (export_dir / entry["filename"]).read_bytes()
        assert hashlib.sha256(data).hexdigest() == entry["sha256"]
        assert entry["byteSize"] == len(data)


# 5 — manifest sample rate, sample count, duration, encoding are correct
def test_manifest_facts_match_actual_wav_files(tmp_path):
    export_dir = tmp_path / "export"
    exporter = wav_export.ValidationWavExporter(export_dir)
    wav_export.run_case(exporter, _noop_analyze, wav_export.wav_bytes, "facts_case", _signal(32000), description="two seconds")
    manifest = exporter.write_manifest({"parselmouth": "test", "praat": "test"}, generator="test")
    assert manifest["sampleRateHz"] == 16000
    assert manifest["wavEncoding"] == "mono PCM signed 16-bit little-endian"
    assert manifest["standalonePraat"]["expectedVersion"] is None  # never asserted
    entry = manifest["cases"][0]
    assert entry["sampleCount"] == 32000
    assert entry["durationS"] == 2.0
    with wave.open(str(export_dir / entry["filename"]), "rb") as w:
        assert w.getnchannels() == 1
        assert w.getsampwidth() == 2
        assert w.getframerate() == 16000
        assert w.getnframes() == 32000
    assert entry["channels"] == 1 and entry["sampleWidthBytes"] == 2 and entry["frameRateHz"] == 16000


# 6 — re-running into a non-empty export directory fails safely, overwrites nothing
def test_rerun_into_nonempty_dir_fails_safely(tmp_path):
    export_dir = tmp_path / "export"
    export_dir.mkdir()
    stale = export_dir / "stale.txt"
    stale.write_bytes(b"PRECIOUS")
    with pytest.raises(RuntimeError):
        wav_export.ValidationWavExporter(export_dir)             # non-empty -> refuse
    assert stale.read_bytes() == b"PRECIOUS"                     # nothing touched
    # a completed prior export (manifest present) blocks re-runs the same way
    run1 = tmp_path / "run1"
    exporter = wav_export.ValidationWavExporter(run1)
    wav_export.run_case(exporter, _noop_analyze, wav_export.wav_bytes, "x", _signal(1600), description="d")
    exporter.write_manifest({"parselmouth": "test", "praat": "test"}, generator="test")
    with pytest.raises(RuntimeError):
        wav_export.ValidationWavExporter(run1)
    manifest_before = (run1 / "manifest.json").read_bytes()
    assert manifest_before != b"" and (run1 / "x.wav").exists()  # prior run fully intact


# 7 — existing M5.1 verdict accounting is untouched by the export machinery
def test_verdict_accounting_definition_untouched_by_export():
    import verdicts

    assert not hasattr(wav_export, "account")                    # export module adds no counting path
    sections = {"family": [{"signal": "s", "rowCheck": {"verdict": "FAIL"}, "verdict": "PASS"}]}
    acc = verdicts.account(sections)
    assert (acc["total"], acc["pass"], acc["fail"], acc["checkManual"]) == (2, 1, 1, 0)
    assert verdicts.STATUSES == ("PASS", "FAIL", "CHECK-MANUAL")


# ---------------------------------------------------------------------------
# M6.1.1 — safe export & import-safe CLI hardening
# ---------------------------------------------------------------------------

# 1 — a directory entry of ANY type in the export dir is refused; nothing modified
def test_rejects_nested_directory_entry_without_modifying_anything(tmp_path):
    export_dir = tmp_path / "export"
    (export_dir / "nested").mkdir(parents=True)
    with pytest.raises(RuntimeError):
        wav_export.ValidationWavExporter(export_dir)
    # nothing was modified: the nested dir is still there, still empty
    assert (export_dir / "nested").is_dir()
    assert list((export_dir / "nested").iterdir()) == []
    assert sorted(p.name for p in export_dir.iterdir()) == ["nested"]


def test_rejects_symlinks_without_following(tmp_path):
    # a symlink INSIDE the export dir is refused and never followed
    export_dir = tmp_path / "export"
    export_dir.mkdir()
    secret = tmp_path / "secret-dir"
    secret.mkdir()
    (export_dir / "link").symlink_to(secret, target_is_directory=True)
    with pytest.raises(RuntimeError):
        wav_export.ValidationWavExporter(export_dir)
    assert (export_dir / "link").is_symlink()
    assert secret.is_dir() and list(secret.iterdir()) == []          # never followed
    # a symlinked export PATH itself is refused (writes must not land elsewhere)
    real = tmp_path / "real-dir"
    real.mkdir()
    link_path = tmp_path / "link-to-real"
    link_path.symlink_to(real, target_is_directory=True)
    with pytest.raises(RuntimeError):
        wav_export.ValidationWavExporter(link_path)
    assert list(real.iterdir()) == []                                # nothing created through the link


def test_rejects_export_path_that_is_not_a_directory(tmp_path):
    a_file = tmp_path / "a-file"
    a_file.write_bytes(b"x")
    with pytest.raises(RuntimeError):
        wav_export.ValidationWavExporter(a_file)
    assert a_file.read_bytes() == b"x"                               # untouched


# 2 — atomic publish: simulated failures leave no partial finals, no temp files
def test_publish_failure_leaves_no_partial_wav_or_temp_files(tmp_path, monkeypatch):
    export_dir = tmp_path / "export"
    exporter = wav_export.ValidationWavExporter(export_dir)
    wav_export.run_case(exporter, _noop_analyze, wav_export.wav_bytes, "keeper", _signal(1600), description="d")
    keeper = (export_dir / "keeper.wav").read_bytes()

    def boom(self, target):
        raise IOError("simulated publish failure")

    monkeypatch.setattr("pathlib.Path.replace", boom)
    with pytest.raises(IOError):
        wav_export.run_case(exporter, _noop_analyze, wav_export.wav_bytes, "boom", _signal(1600), description="d")
    monkeypatch.undo()
    assert not (export_dir / "boom.wav").exists()                    # no partial final
    assert list(export_dir.glob("*.tmp")) == []                      # no temp leftovers
    assert list(export_dir.glob(".*")) == []
    assert (export_dir / "keeper.wav").read_bytes() == keeper        # existing files unchanged
    assert sorted(p.name for p in export_dir.iterdir()) == ["keeper.wav"]


def test_manifest_publish_failure_leaves_no_partial_manifest(tmp_path, monkeypatch):
    export_dir = tmp_path / "export"
    exporter = wav_export.ValidationWavExporter(export_dir)
    wav_export.run_case(exporter, _noop_analyze, wav_export.wav_bytes, "k", _signal(1600), description="d")

    def boom(self, target):
        raise IOError("simulated manifest publish failure")

    monkeypatch.setattr("pathlib.Path.replace", boom)
    with pytest.raises(IOError):
        exporter.write_manifest({"parselmouth": "test", "praat": "test"}, generator="test")
    monkeypatch.undo()
    assert not (export_dir / "manifest.json").exists()
    assert list(export_dir.glob("*.tmp")) == [] and list(export_dir.glob(".*")) == []
    assert (export_dir / "k.wav").exists()                           # existing files unchanged


def test_post_publish_verification_failure_removes_target(tmp_path, monkeypatch):
    export_dir = tmp_path / "export"
    exporter = wav_export.ValidationWavExporter(export_dir)

    def corrupt(self):
        return b"corrupted"                                          # pretend disk bytes differ

    monkeypatch.setattr("pathlib.Path.read_bytes", corrupt)
    with pytest.raises(IOError):
        exporter.register("verify-fail", wav_export.wav_bytes(_signal(1600)), "d")
    monkeypatch.undo()
    assert not (export_dir / "verify-fail.wav").exists()             # rolled back: no partial final
    assert list(export_dir.glob("*.tmp")) == [] and list(export_dir.glob(".*")) == []


# 3 — compression type: wav_facts reports it; non-'NONE' is rejected BEFORE writing
def test_wav_facts_reports_compression_type(tmp_path):
    facts = wav_export.wav_facts(wav_export.wav_bytes(_signal(1600)))
    assert facts["compressionType"] == "NONE"


def test_rejects_non_none_compression_before_writing(tmp_path, monkeypatch):
    export_dir = tmp_path / "export"
    exporter = wav_export.ValidationWavExporter(export_dir)
    real_facts = wav_export.wav_facts

    def mulaw(data):
        facts = real_facts(data)
        facts["compressionType"] = "MULAW"                           # controlled fixture
        return facts

    monkeypatch.setattr(wav_export, "wav_facts", mulaw)
    with pytest.raises(ValueError):
        exporter.register("comp", wav_export.wav_bytes(_signal(1600)), "d")
    monkeypatch.undo()
    assert not (export_dir / "comp.wav").exists()                    # rejected before any write
    assert list(export_dir.iterdir()) == []


def test_manifest_entries_record_compression_type_none(tmp_path):
    export_dir = tmp_path / "export"
    exporter = wav_export.ValidationWavExporter(export_dir)
    wav_export.run_case(exporter, _noop_analyze, wav_export.wav_bytes, "ok", _signal(1600), description="d")
    manifest = exporter.write_manifest({"parselmouth": "test", "praat": "test"}, generator="test")
    assert manifest["cases"][0]["compressionType"] == "NONE"


# 4 — importing validate_metrics.py never parses args, runs the battery, or creates files
def test_import_is_safe_with_unrelated_argv(tmp_path):
    sentinel = tmp_path / "must-never-exist"
    probe = tmp_path / "probe.py"
    runner = str(RUNNER)
    probe.write_text(
        "import sys\n"
        f"sys.argv = ['unrelated-cli', '--dump-wavs', {str(sentinel)!r}, '--explode', 'yes']\n"
        "import importlib.util\n"
        f"spec = importlib.util.spec_from_file_location('validate_metrics', {runner!r})\n"
        "mod = importlib.util.module_from_spec(spec)\n"
        "spec.loader.exec_module(mod)\n"
        "assert callable(mod.main) and callable(mod.run_battery)\n"
        "print('IMPORTED-OK')\n"
    )
    proc = subprocess.run([sys.executable, str(probe)], capture_output=True, text=True, timeout=120)
    assert proc.returncode == 0, proc.stderr[-2000:]
    assert proc.stdout.strip() == "IMPORTED-OK"                      # module printed nothing else
    assert "total=" not in proc.stdout                               # battery did not run
    assert not sentinel.exists()                                     # no files/dirs created
