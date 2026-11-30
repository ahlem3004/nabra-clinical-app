# Licensing notice — NABRA Praat analysis service

**Service status:** part of the NABRA clinical platform. This directory
contains Python code that statically incorporates the Praat/Parselmouth engine.

## Components and licenses (verified 2026-11 against PyPI/upstream)

| Component | Version | License | Role |
|---|---|---|---|
| [Parselmouth](https://github.com/YannickJadoul/Parselmouth) (`praat-parselmouth`) | 0.4.7 (2025-11-27) | **GPL-3.0-or-later** | pybind11 binding of Praat's C/C++ code — measurements are numerically identical to the Praat GUI |
| [Praat](https://github.com/praat/praat) (bundled inside Parselmouth) | 6.1.38 (runtime-reported) | Praat's own source GPL-2.0-or-later; **Praat together with its dependencies is GPL-3.0-or-later** — the combination shipped by Parselmouth | The actual DSP algorithms (pitch, jitter, shimmer, harmonicity, formants, intensity) |
| FastAPI / uvicorn / pydantic / python-multipart / numpy | pinned in `requirements.txt` | MIT / BSD-style | HTTP + numerics (no GPL) |

## What this means for NABRA

- **This service is a GPL-3 work** (Parselmouth + Praat are incorporated, not
  merely linked at arm's length). The GPL-3 obligations attach to the Python
  sidecar.
- **The NABRA TypeScript code (NestJS API, React frontend) does NOT incorporate
  Praat/Parselmouth.** The sidecar communicates with NestJS over an internal
  HTTP boundary as a separate process — ordinary network communication, no
  shared address space, no static or dynamic linking. Under standard GPL
  interpretation (including the FSF's guidance on communication over a network),
  this keeps the copyleft boundary at the service edge.
- **Network execution is not distribution.** Running the sidecar as an internal
  SaaS component does not trigger GPL §3 source-delivery duties. If the service
  (or a full NABRA image containing it) is ever DISTRIBUTED — e.g. an on-prem
  appliance delivered to a clinic's IT — the corresponding source of this
  directory (and the GPL-3 license text) must accompany it.
- Required attribution: keep this notice and the license text with the service;
  cite Parselmouth in scientific/clinical publications that use its results:
  > Jadoul, Y., Thompson, B., & de Boer, B. (2018). Introducing Parselmouth:
  > A Python interface to Praat. *Journal of Phonetics*, 71, 1–15.
  > https://doi.org/10.1016/j.wocn.2018.07.001

## Why Parselmouth (and why no non-GPL alternative was chosen)

Parselmouth executes Praat's actual algorithms — the de-facto standard in
voice science and the reference implementation behind the Voice Report and the
clinical literature (Titze, Baken, Boersma). Reimplementations (librosa,
openSMILE, praat-py wrappers) differ methodologically and numerically; using
them would break comparability with published norms. Licensing compatibility
is therefore accepted **by design**: GPL code confined to a separately
processes-bound sidecar.

## Disclaimer

This file is an engineering assessment prepared for the NABRA project, **not
legal advice**. A qualified legal review is recommended before production
deployment, particularly for any distribution scenario.
