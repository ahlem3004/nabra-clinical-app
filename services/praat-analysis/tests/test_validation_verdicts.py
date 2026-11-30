"""M5.1 regression tests — unified verdict accounting (validation/verdicts.py).

The counts produced here must stay consistent with the runner summary, the
evidence JSON `verdictAccounting` field, and the numbers quoted in
docs/praat-validation-report.md. Pure-python: no Praat/Parselmouth needed.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "validation"))
import verdicts  # noqa: E402


def test_counts_nested_checks_and_row_level_verdicts():
    sections = {
        "family": [
            # row with BOTH a row-level verdict and nested checks: all counted
            {"signal": "row with both", "verdict": "PASS", "alphaCheck": {"verdict": "PASS"}, "betaCheck": {"verdict": "FAIL"}},
            # nested-only row
            {"signal": "nested only", "gammaCheck": {"verdict": "CHECK-MANUAL"}},
        ]
    }
    acc = verdicts.account(sections)
    assert acc["total"] == 4, acc
    assert acc["pass"] == 2, acc
    assert acc["fail"] == 1, acc
    assert acc["checkManual"] == 1, acc
    assert acc["nonPass"] == [
        {"location": "family[0] (row with both)/betaCheck", "verdict": "FAIL"},
        {"location": "family[1] (nested only)/gammaCheck", "verdict": "CHECK-MANUAL"},
    ], acc["nonPass"]


def test_unknown_verdict_strings_are_not_counted():
    # Non-status marker strings (e.g. "UNAVAILABLE") must not inflate totals.
    sections = {"family": [{"signal": "x", "verdict": "UNAVAILABLE", "okCheck": {"verdict": "PASS"}}]}
    acc = verdicts.account(sections)
    assert acc["total"] == 1, acc
    assert acc["pass"] == 1 and acc["fail"] == 0 and acc["checkManual"] == 0, acc


def test_empty_and_missing_sections_give_zero_counts():
    assert verdicts.account({})["total"] == 0
    assert verdicts.account({"family": []})["total"] == 0
    assert verdicts.account(None)["total"] == 0
    assert verdicts.account({})["nonPass"] == []


def test_locations_identify_section_row_and_check_key():
    sections = {"f0_stats": [{"signal": "pure sine", "meanCheck": {"verdict": "FAIL"}, "verdict": "CHECK-MANUAL"}]}
    acc = verdicts.account(sections)
    assert acc["fail"] == 1 and acc["checkManual"] == 1
    assert acc["nonPass"][0]["location"] == "f0_stats[0] (pure sine)/meanCheck"
    assert acc["nonPass"][1]["location"] == "f0_stats[0] (pure sine)"


def test_definition_documented_and_statuses_fixed():
    # The counting definition ships with the accounting so report/JSON/summary
    # cannot drift apart silently.
    assert "PASS" in verdicts.DEFINITION and "CHECK-MANUAL" in verdicts.DEFINITION
    assert verdicts.STATUSES == ("PASS", "FAIL", "CHECK-MANUAL")
