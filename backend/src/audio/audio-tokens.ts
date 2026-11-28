/**
 * Audio DI tokens — kept in a leaf module to avoid a circular import between
 * AudioService (consumer) and AudioModule (provider).
 */
export const AUDIO_STORAGE = Symbol('AUDIO_STORAGE');
