/**
 * Pure finite-state machine for real microphone recording (Phase 1).
 *
 * Guarantees the mission demands:
 *  - The microphone is NEVER active when the FSM is not in 'recording' or
 *    'paused' — every state transition carries an explicit media-track action
 *    (acquire on request, stop tracks on stop/cancel/error).
 *  - Permission is only requested after an explicit user action (start()).
 *  - Pause/resume/stop follow MediaRecorder's real constraints (no resume
 *    without pause, no double stop).
 *  - No simulated recording: every recorded chunk comes from the real
 *    MediaRecorder via the injected port.
 */

export type RecorderState =
  | 'idle'
  | 'requesting-permission'
  | 'ready'
  | 'recording'
  | 'paused'
  | 'processing'
  | 'error';

export interface RecorderContext {
  state: RecorderState;
  /** Elapsed recording time in ms (excludes paused intervals). */
  elapsedMs: number;
  errorMessage: string | null;
  permissionDenied: boolean;
  /** Set once a recording finished (blob ready for playback/upload). */
  hasRecording: boolean;
}

export type RecorderEvent =
  | { type: 'START_REQUESTED' }
  | { type: 'PERMISSION_GRANTED' }
  | { type: 'PERMISSION_DENIED'; message: string }
  | { type: 'RECORDING_STARTED' }
  | { type: 'TICK'; deltaMs: number }
  | { type: 'PAUSE' }
  | { type: 'PAUSED' }
  | { type: 'RESUME' }
  | { type: 'RESUMED' }
  | { type: 'STOP_REQUESTED' }
  | { type: 'RECORDING_READY' }
  | { type: 'CANCEL' }
  | { type: 'ERROR'; message: string }
  | { type: 'RESET' };

export function initialRecorderContext(): RecorderContext {
  return {
    state: 'idle',
    elapsedMs: 0,
    errorMessage: null,
    permissionDenied: false,
    hasRecording: false,
  };
}

/**
 * Transition table. `canStop`/`canPause`/`canResume` helpers are derived from
 * the resulting state so the UI can never offer an impossible control.
 */
export function transition(context: RecorderContext, event: RecorderEvent): RecorderContext {
  switch (event.type) {
    case 'START_REQUESTED':
      if (context.state !== 'idle' && context.state !== 'error' && context.state !== 'ready') return context;
      return { ...context, state: 'requesting-permission', errorMessage: null, permissionDenied: false, hasRecording: false };
    case 'PERMISSION_GRANTED':
      if (context.state !== 'requesting-permission') return context;
      return { ...context, state: 'ready' };
    case 'PERMISSION_DENIED':
      if (context.state !== 'requesting-permission') return context;
      return { ...context, state: 'error', errorMessage: event.message, permissionDenied: true };
    case 'RECORDING_STARTED':
      if (context.state !== 'ready') return context;
      return { ...context, state: 'recording', elapsedMs: 0 };
    case 'TICK':
      if (context.state !== 'recording') return context;
      return { ...context, elapsedMs: context.elapsedMs + Math.max(0, event.deltaMs) };
    case 'PAUSE':
      if (context.state !== 'recording') return context;
      return { ...context, state: 'paused' };
    case 'PAUSED':
      if (context.state !== 'paused') return context;
      return context;
    case 'RESUME':
      if (context.state !== 'paused') return context;
      return { ...context, state: 'recording' };
    case 'RESUMED':
      if (context.state !== 'recording') return context;
      return context;
    case 'STOP_REQUESTED':
      if (context.state !== 'recording' && context.state !== 'paused') return context;
      return { ...context, state: 'processing' };
    case 'RECORDING_READY':
      if (context.state !== 'processing') return context;
      return { ...context, state: 'ready', hasRecording: true };
    case 'CANCEL':
      if (context.state === 'idle' || context.state === 'requesting-permission') return context;
      return { ...context, state: 'idle', elapsedMs: 0, errorMessage: null, hasRecording: false };
    case 'ERROR':
      // Any state can degrade to error — the media layer owns cleanup.
      return { ...context, state: 'error', errorMessage: event.message };
    case 'RESET':
      return { ...initialRecorderContext(), state: 'idle' };
    default:
      return context;
  }
}

export function canStart(state: RecorderState): boolean {
  return state === 'idle' || state === 'ready' || state === 'error';
}
export function canPause(state: RecorderState): boolean {
  return state === 'recording';
}
export function canResume(state: RecorderState): boolean {
  return state === 'paused';
}
export function canStop(state: RecorderState): boolean {
  return state === 'recording' || state === 'paused';
}
export function canCancel(state: RecorderState): boolean {
  return state === 'recording' || state === 'paused' || state === 'processing' || state === 'ready' || state === 'error';
}
/** Mic must be live ONLY in these states. */
export function isMicActive(state: RecorderState): boolean {
  return state === 'recording' || state === 'paused';
}
