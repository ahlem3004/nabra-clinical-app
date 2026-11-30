"""M5.1 — the SINGLE verdict-accounting definition for the M5 validation.

Every verdict count quoted anywhere (runner summary, docs/praat-validation-
evidence.json `verdictAccounting`, docs/praat-validation-report.md, and the
regression tests) MUST come from this module, so the three artifacts can never
disagree again.

Definition (fixed, regression-tested):
  A "check" is either
    (a) a nested dict inside a section row whose `verdict` field is one of
        PASS | FAIL | CHECK-MANUAL (keyed e.g. `localCheck`), or
    (b) a section row's top-level `verdict` STRING with one of those values.
  Any other verdict string (e.g. a stray "UNAVAILABLE") is NOT a check and is
  deliberately not counted, so accounting cannot be inflated by non-verdict
  marker fields.

Locations are `section[index] (signal)/key` for nested checks and
`section[index] (signal)` for row-level verdicts, so every non-PASS result can
be named exactly.
"""
from __future__ import annotations

STATUSES = ("PASS", "FAIL", "CHECK-MANUAL")

DEFINITION = (
    "checks = nested dicts with verdict in {PASS, FAIL, CHECK-MANUAL} "
    "+ row-level verdict strings in the same set; any other value is not counted"
)


def collect_verdicts(sections: dict) -> list[dict]:
    """Return one entry {location, verdict} per check, in declaration order."""
    results: list[dict] = []
    for name, rows in (sections or {}).items():
        for idx, row in enumerate(rows):
            label = f"{name}[{idx}] ({row.get('signal', 'unlabeled')})"
            for key, value in row.items():
                if key == "verdict":
                    continue  # row-level verdict is handled below, once
                if isinstance(value, dict) and value.get("verdict") in STATUSES:
                    results.append({"location": f"{label}/{key}", "verdict": value["verdict"]})
            row_verdict = row.get("verdict")
            if isinstance(row_verdict, str) and row_verdict in STATUSES:
                results.append({"location": label, "verdict": row_verdict})
    return results


def account(sections: dict) -> dict:
    """Totals derived from the evidence itself — never hardcoded."""
    results = collect_verdicts(sections)
    counts = {status: 0 for status in STATUSES}
    for item in results:
        counts[item["verdict"]] += 1
    return {
        "total": len(results),
        "pass": counts["PASS"],
        "fail": counts["FAIL"],
        "checkManual": counts["CHECK-MANUAL"],
        "nonPass": [item for item in results if item["verdict"] != "PASS"],
        "definition": DEFINITION,
    }
