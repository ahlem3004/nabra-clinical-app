/**
 * Specs for the screen-level async-action feedback/routing decisions
 * (frontend audit fixes, batch 2). Pure node tests — no DOM runner (R13).
 */
import { describe, expect, it } from 'vitest';
import {
  newAssessmentTarget,
  patientSaveFailedFeedback,
  therapySessionSaveFeedback,
} from './uiFeedback';

describe('therapySessionSaveFeedback (honest mode-aware copy)', () => {
  it('demo success keeps the verbatim legacy copy (in-memory only, no server claim)', () => {
    expect(therapySessionSaveFeedback('demo', 'saved')).toBe(
      'أضيفت جلسة علاج تجريبية إلى ذاكرة هذه الجلسة فقط.',
    );
  });

  it('API success claims the server explicitly (the previous message was false in API mode)', () => {
    expect(therapySessionSaveFeedback('api', 'saved')).toBe('أُضيفت الجلسة على الخادم ✓');
  });

  it('failures are explicit for BOTH modes (never silent, never a false success)', () => {
    const failed = therapySessionSaveFeedback('demo', 'failed');
    expect(failed).toBe(therapySessionSaveFeedback('api', 'failed'));
    expect(failed).toContain('فشل');
    expect(therapySessionSaveFeedback('api', 'failed')).not.toContain('✓');
  });
});

describe('patientSaveFailedFeedback', () => {
  it('returns the honest retry line (success navigates away — no message needed)', () => {
    expect(patientSaveFailedFeedback()).toContain('فشل الحفظ');
  });
});

describe('newAssessmentTarget (API mode must never send the demo patient id)', () => {
  it('demo mode keeps the legacy direct-create behavior', () => {
    expect(newAssessmentTarget('demo')).toBe('create');
  });

  it('API mode routes to the patients list (PAT-001 cannot exist server-side)', () => {
    expect(newAssessmentTarget('api')).toBe('patients');
  });
});
