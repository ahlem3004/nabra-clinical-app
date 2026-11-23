# NABRA — Clinical Workspace Prototype

NABRA is an Arabic-first, RTL clinical-workspace prototype built with React Native, Expo, TypeScript, Expo Router, React Native `StyleSheet`, and React Native Web. One shared codebase targets web, Android, and iOS. Screens are native React Native component trees; the implementation does not use HTML screens, DOM-based app components, Tailwind, or Bootstrap.

## Screens and navigation

The application includes the preserved dashboard and routes for:

- Patient directory, patient profile, and a five-step add/edit patient form.
- Clinical assessment workspace and eight areas: orofacial motor, respiration, phonation/voice, resonance, articulation, prosody, speech intelligibility, and clinical signs summary.
- Adaptive questionnaire and a separate conditional voice-quality follow-up branch.
- Results/DSP presentation, clinical-profile comparison, and manually entered severity assessment.
- Clinical report preview, therapy-session tracking, and settings.

The desktop shell uses a persistent navigation sidebar and responsive content layout. Narrow layouts use a menu drawer, compact record cards, and bottom navigation. Shared tokens and form controls are under `src/components` and `src/theme`.

## Data and clinical boundaries

All clinical records are pseudonymous, local demo data. Added patients, assessment observations, questionnaire answers, report review state, professional notes, and therapy sessions live in React state for the current app session only; they are not persisted, encrypted, synchronized, or sent to a backend. Language and appearance preferences are saved locally on the device with AsyncStorage; they are not synced. Do not enter real patient information.

Clinical observations, professional interpretation, and therapy-session records are kept distinct. The results screen intentionally shows empty states for recordings and DSP measurements; it does not fabricate example measurements. Recording and real DSP processing are not implemented. There is no autonomous diagnosis, profile recommendation, lesion localization, clinical thresholding, or automated severity score. Any professional conclusion or report must be reviewed and authored by a qualified clinician. Audio consent is represented as a documentation field only; it does not activate recording.

The UI defaults to Arabic with RTL layout and offers global Arabic, French (LTR), and English (LTR) language preferences, plus light and dark appearance. Visible app copy is localized through shared text, input, and navigation primitives; theme colors and layout direction update across shared components and screens. Language and appearance preferences are persisted locally with AsyncStorage. High-contrast mode is not implemented. The reference index labels its inventory inconsistently (“22 screens” versus “44 HTML files”); this implementation follows the numbered references 01–42 as 21 desktop/mobile pairs.

## Project layout

```text
app/                         Expo Router route wrappers and root layout
src/
  components/                Shared controls, workspace shell, status and brand components
  localization/              Arabic dashboard copy
  navigation/                Route helpers and primary navigation
  screens/                   Dashboard, patient, assessment, results, report, therapy, settings
  services/                  Separated local demo dashboard data
  state/                     In-memory demo clinical store
  theme/                     Shared StyleSheet design tokens
  types/                     Typed dashboard and clinical models
assets/fonts/                Bundled Arabic and monospaced fonts
```

## Run and validate

Install with `npm install`, then use:

- `npm run web` — start the web app.
- `npm run android` / `npm run ios` — start an Expo native development session.
- `npm run typecheck` — TypeScript validation.
- `npx expo export --platform web` (or `android` / `ios`) — bundle/export validation.

The current code has passed TypeScript typechecking and Expo export builds for web, Android, and iOS in the development sandbox. These are bundle checks, not physical-device or clinical validation. Native runtime behavior, accessibility/usability studies, clinical validity, security, and real recording/DSP integrations remain unverified or out of scope.
