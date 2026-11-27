# NABRA — Voice Interaction Investigation & Technical Design (2026-11-27)

**Status: DESIGN ONLY. Nothing in this document has been implemented. No provider
accounts, SDKs, or network calls were added.** Per mission constraints this is an
investigation + technical proposal; implementation requires separate explicit approval,
and any external transmission of clinical/patient data requires separate explicit
approval (see §7 hard gates).

---

## 1. Three distinct features (never conflate them)

| Feature | What it is | Input | Output | Risk profile |
| --- | --- | --- | --- | --- |
| **F1 — Dictation** | Speech-to-text INTO a field the user is editing | Mic audio while a text field is focused | Transcript inserted into that field; user edits/confirms before saving | Lowest — text passes through the same save paths as typing; user reviews before persisting |
| **F2 — Voice commands** | Navigation/control ("افح التقييمات", "افتح الإعدادات") | Mic audio, command grammar | Route/scroll/action events; NO clinical content produced | Medium — must be constrained to an explicit grammar; no free-form interpretation |
| **F3 — AI assistant** | Conversational analysis/Q&A over clinical data | Questions + clinical context | Generated answers | Highest — this mission explicitly does NOT design or claim any AI/clinical-decision capability. **Out of scope; listed only to keep the boundary explicit.** |

These are three separate products with separate consent, settings, audit, and rollout
decisions. Any UI copy must name the specific feature (e.g. "إملاء صوتي", not a generic
"voice AI").

## 2. Language reality (Algerian clinic context)

- **Arabic Algerian dialect (Darija)** is the primary spoken language in consultations.
  No mainstream ASR provider ships a dedicated *Darija* acoustic model; coverage today is
  approximate through **MSA (Modern Standard Arabic)** models, with degraded accuracy on
  dialectal vocabulary, code-switching, and clinical terms.
- **MSA (العربية الفصحى)** is well supported by major ASR engines; clinicians who dictate
  in MSA get materially better results than in Darija.
- **French** is widely used in Algerian clinical documentation (especially anatomical and
  pharmacological vocabulary) and is well supported by mainstream ASR engines.
  Code-switching (Arabic↔French mid-sentence) is the hardest real-world case and must be
  measured, not assumed.

**Design consequence:** language must be a per-user, per-session setting (AR-MSA / FR,
auto-detect optional), and every dictation result must be shown as editable text BEFORE
it enters a clinical field — a "draft, review, confirm" pattern. Accuracy expectations
must be stated honestly in onboarding copy (no "AI-powered accuracy" claims).

## 3. Provider landscape (investigation, not selection)

| Option class | Examples | Clinical-data exposure | Offline? | Cost shape | Notes |
| --- | --- | --- | --- | --- | --- |
| Browser built-in ASR | Web Speech API (`webkitSpeechRecognition`) | Audio typically processed by the browser vendor's cloud (Chrome/Safari send audio off-device) — effectively an external processor | No | Free | Zero integration cost, but **violates the no-external-transmission default** unless explicitly approved; behavior varies by browser/OS; not dependable for a clinical product |
| Self-hosted open ASR | Whisper / faster-whisper / Vosk on the clinic's own server or an NABRA-managed server | Audio stays within infrastructure the clinic/NABRA controls | Yes | Infra + ops cost (GPU/CPU), no per-minute vendor fee | Best privacy posture; matches the self-hosted NestJS/PostgreSQL stack; needs capacity planning and an ops owner |
| Cloud ASR (contracted) | Azure Speech, Google Speech-to-Text, AWS Transcribe Medical-style SKUs | Audio + transcript leaves the clinic to a contracted processor; requires DPA/BAA-equivalent review | No | Per-minute/audio-hour fees | Fastest to ship; requires explicit approval, data-processing agreement, retention config, and region selection |
| Hybrid | On-device wake/short commands + server dictation | Split | Partial | Mixed | Reasonable F2 architecture; F1 stays server-side |

**Recommendation (proposal, not decision):** self-hosted Whisper-class model for F1
dictation, with French + MSA first and an explicit "Darija = experimental accuracy"
label; browser Web Speech only as a clearly-flagged opt-in fallback if ever approved.
F2 commands should run on-device or self-hosted with a fixed grammar — no cloud.
F3 remains out of scope.

## 4. Architecture sketch (F1 dictation, self-hosted)

```
[Browser mic] --getUserMedia--> [short audio chunks, e.g. webm/opus]
      |                                  |
      |  (no audio leaves the clinic     |
      |   network without approval)      v
      |                        POST /api/voice/dictation   (NEW endpoint — requires approval)
      |                                  |
      |                        [self-hosted ASR worker]
      |                                  |
      +<--- transcript draft (plain text, editable) -------+
                    |
        user reviews/edits in the field, THEN saves through
        the EXISTING persistence paths (findings/answers/notes)
```

Key properties:
- The transcript is treated exactly like typed text — it enters `setObservation` /
  `setQuestionnaireAnswer` / notes fields through existing validated paths. **No new
  persistence schema.**
- Drafts live only in component state until confirmed; nothing is persisted on confirm-
  by-proxy. Closing the panel discards the draft.
- Audio is **never** stored by default (retention decision below).

## 5. Consent, privacy, retention, audit

- **Consent is per-user, explicit, and revocable** (settings toggle + first-use dialog).
  Recording consent already exists in the clinical data model (`recordingConsent` on
  patients) — but that governs *clinical session recordings*, not dictation; dictation
  consent must be its own flag and must not silently reuse the clinical flag.
- **Patient-level consent:** dictating INTO a patient's record means audio contains
  patient-identifying content. The existing consent screens must be extended to cover
  dictation explicitly; dictation is disabled for any patient whose consent state does
  not allow it (honest UI state, not a hidden failure).
- **Retention:** default = audio buffer discarded immediately after transcription;
  transcripts are user-edited text that flows into existing records (retention follows
  the existing clinical-data rules). Any deviation (e.g. storing audio for QA) is a
  separate decision requiring separate approval.
- **Audit:** every dictation-derived save is auditable through the existing write paths;
  no new audit surface is required. If a dictation endpoint is added, its access logs
  should record user/session/assessment — never audio or transcript content in logs.
- **No external transmission default:** no audio, transcript, or derivative may leave
  the deployment without (a) explicit written approval of the exact processor, and
  (b) documented retention/region terms. This document does not grant that approval.

## 6. Cost & effort estimate (order-of-magnitude, to be validated at implementation time)

- F1 self-hosted dictation: 1 new endpoint + worker queue + settings/consent UI +
  field-level integration across ~6 screens; largest cost is ops (model hosting) and
  accuracy tuning for AR-MSA/French clinical vocabulary.
- F2 commands: grammar + router hook + settings toggle; small surface, low risk.
- F3: not designed here.
- Vendor pricing changes frequently; any cost table must be re-verified at approval
  time rather than trusted from this document.

## 7. Hard gates before ANY implementation

1. Explicit user approval of THIS design's chosen option (self-hosted vs contracted
   cloud vs browser) — including the exact endpoint list to be added.
2. Explicit approval for any external processor (name, region, DPA terms) — the default
   remains "nothing leaves the deployment".
3. Dictation consent text approved (Arabic/French copy).
4. Ops ownership + hosting decision for the ASR worker.
5. Accessibility review (push-to-talk only; never always-on listening) and an explicit
   "recording indicator" requirement in the UI.

**Bottom line:** dictation (F1) is feasible and safe under a self-hosted architecture
with consent gates; voice commands (F2) are feasible with a fixed grammar; an AI
assistant (F3) is out of scope for this mission and must not be implied in any UI copy.
