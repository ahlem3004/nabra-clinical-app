import { describe, expect, it } from 'vitest';
import {
  canCancel,
  canPause,
  canResume,
  canStart,
  canStop,
  initialRecorderContext,
  isMicActive,
  transition,
} from './recorderController';

const granted = transition(initialRecorderContext(), { type: 'START_REQUESTED' });
const ready = transition(granted, { type: 'PERMISSION_GRANTED' });
const recording = transition(ready, { type: 'RECORDING_STARTED' });

describe('recorderController FSM — permission flow', () => {
  it('moves idle → requesting-permission only on explicit user action', () => {
    const idle = initialRecorderContext();
    expect(idle.state).toBe('idle');
    const next = transition(idle, { type: 'START_REQUESTED' });
    expect(next.state).toBe('requesting-permission');
    // No state change without START_REQUESTED.
    expect(transition(idle, { type: 'RECORDING_STARTED' })).toEqual(idle);
  });

  it('records the denial honestly and never enters ready', () => {
    const denied = transition(granted, { type: 'PERMISSION_DENIED', message: 'refused' });
    expect(denied.state).toBe('error');
    expect(denied.permissionDenied).toBe(true);
    expect(denied.errorMessage).toBe('refused');
    expect(isMicActive(denied.state)).toBe(false);
  });

  it('allows a retry from error without clearing tracks semantics', () => {
    const denied = transition(granted, { type: 'PERMISSION_DENIED', message: 'refused' });
    const retry = transition(denied, { type: 'START_REQUESTED' });
    expect(retry.state).toBe('requesting-permission');
  });
});

describe('recorderController FSM — mic activity invariant', () => {
  it('is mic-active ONLY in recording/paused', () => {
    for (const state of ['idle', 'requesting-permission', 'ready', 'processing', 'error'] as const) {
      expect(isMicActive(state)).toBe(false);
    }
    expect(isMicActive('recording')).toBe(true);
    expect(isMicActive('paused')).toBe(true);
  });

  it('recording counts elapsed time only while recording (TICK ignored elsewhere)', () => {
    const ticking = transition(recording, { type: 'TICK', deltaMs: 500 });
    expect(ticking.elapsedMs).toBe(500);
    const paused = transition(ticking, { type: 'PAUSE' });
    expect(paused.state).toBe('paused');
    // TICK during pause must NOT advance the clock.
    expect(transition(paused, { type: 'TICK', deltaMs: 5000 }).elapsedMs).toBe(500);
    const resumed = transition(paused, { type: 'RESUME' });
    expect(resumed.state).toBe('recording');
    expect(transition(resumed, { type: 'TICK', deltaMs: 250 }).elapsedMs).toBe(750);
  });

  it('pause/resume/stop obey real MediaRecorder constraints', () => {
    // Cannot pause when not recording.
    expect(transition(ready, { type: 'PAUSE' })).toEqual(ready);
    // Cannot resume when not paused.
    expect(transition(recording, { type: 'RESUME' })).toEqual(recording);
    // Stop only from recording/paused.
    expect(transition(ready, { type: 'STOP_REQUESTED' })).toEqual(ready);
    const processing = transition(recording, { type: 'STOP_REQUESTED' });
    expect(processing.state).toBe('processing');
    const done = transition(processing, { type: 'RECORDING_READY' });
    expect(done.state).toBe('ready');
    expect(done.hasRecording).toBe(true);
  });

  it('cancel clears the recording (delete/re-record) and returns to idle', () => {
    const cancelled = transition(recording, { type: 'CANCEL' });
    expect(cancelled.state).toBe('idle');
    expect(cancelled.elapsedMs).toBe(0);
    expect(cancelled.hasRecording).toBe(false);
  });
});

describe('recorderController FSM — control availability', () => {
  it('derives button availability from state', () => {
    expect(canStart('idle')).toBe(true);
    expect(canStart('ready')).toBe(true);
    expect(canStart('recording')).toBe(false);
    expect(canPause('recording')).toBe(true);
    expect(canPause('paused')).toBe(false);
    expect(canResume('paused')).toBe(true);
    expect(canResume('recording')).toBe(false);
    expect(canStop('recording')).toBe(true);
    expect(canStop('paused')).toBe(true);
    expect(canStop('ready')).toBe(false);
    expect(canCancel('recording')).toBe(true);
    expect(canCancel('ready')).toBe(true);
    expect(canCancel('idle')).toBe(false);
  });

  it('error can come from any state and never fabricates a recording', () => {
    const errored = transition(recording, { type: 'ERROR', message: 'device lost' });
    expect(errored.state).toBe('error');
    expect(errored.hasRecording).toBe(false);
    expect(errored.errorMessage).toBe('device lost');
  });
});
