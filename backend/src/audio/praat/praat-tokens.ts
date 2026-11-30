/**
 * Praat-analysis DI token — leaf module to avoid a circular import between
 * DspWorkerService (consumer) and AudioModule (provider), same convention as
 * audio-tokens.ts (AUDIO_STORAGE).
 */
export const PRAAT_ANALYSIS_CLIENT = Symbol('PRAAT_ANALYSIS_CLIENT');
