/**
 * UX-fix round tests: pure helpers added for honest dashboard/date handling,
 * the real DSP panel states, the assessments/audio landings, and the
 * classification analyze error mapper.
 */
import { describe, expect, it } from 'vitest';
import { formatLongDate } from './components/LocaleHelpers';
import { deriveDspPanelState, DSP_METRIC_LABELS, INTELLIGIBILITY_OPTIONS, FUNCTIONAL_IMPACT_OPTIONS } from './screens/ResultsScreens';
import { analyzeErrorMessage } from './screens/DysarthriaClassificationScreen';
import { assessmentDisplayState } from './screens/AssessmentsListScreen';
import { AUDIO_WORKFLOW_STEPS, AUDIO_WORKFLOW_STEPS as STEPS_ALIAS } from './screens/AudioAnalysisScreen';
import { micPermissionLabelKey } from './screens/OperationalScreens';
import { routePaths, primaryNav } from '../navigation/routes';
import { enUx, frUx } from '../localization/uxMessages';

describe('formatLongDate — real current date, locale-aware', () => {
  it('formats two different dates differently (no hardcoded date)', () => {
    const a = formatLongDate(new Date(2026, 0, 15), 'ar');
    const b = formatLongDate(new Date(2026, 5, 2), 'ar');
    expect(a).not.toBe(b);
  });
  it('renders weekday + day + month + year for each locale', () => {
    const date = new Date(2026, 10, 21); // 2026-11-21 (any fixed date)
    for (const locale of ['ar', 'fr', 'en'] as const) {
      const out = formatLongDate(date, locale);
      expect(out.length).toBeGreaterThan(8);
      expect(out).toMatch(/2026/);
    }
  });
  it('Arabic output contains Arabic script; fr/en do not', () => {
    const date = new Date(2026, 10, 21);
    expect(formatLongDate(date, 'ar')).toMatch(/[\u0600-\u06FF]/);
    expect(formatLongDate(date, 'fr')).not.toMatch(/[\u0600-\u06FF]/);
    expect(formatLongDate(date, 'en')).not.toMatch(/[\u0600-\u06FF]/);
  });
});

describe('deriveDspPanelState — truthful audio pipeline states', () => {
  const recording = { id: 'r1', status: 'READY' };
  it('no recordings → no-recordings', () => {
    expect(deriveDspPanelState([], [], [])).toBe('no-recordings');
  });
  it('recording with pending job → processing', () => {
    expect(deriveDspPanelState([recording], [{ status: 'PENDING' }], [])).toBe('processing');
    expect(deriveDspPanelState([recording], [{ status: 'PROCESSING' }], [])).toBe('processing');
    expect(deriveDspPanelState([recording], [{ status: 'COMPLETED' }], [])).toBe('processing');
  });
  it('completed QUALITY_OK result → results', () => {
    expect(
      deriveDspPanelState([recording], [{ status: 'COMPLETED' }], [{ qualityStatus: 'QUALITY_OK' }]),
    ).toBe('results');
    expect(
      deriveDspPanelState([recording], [{ status: 'COMPLETED' }], [{ qualityStatus: 'LOW_QUALITY' }]),
    ).toBe('results');
  });
  it('all jobs FAILED → failed', () => {
    expect(
      deriveDspPanelState([recording], [{ status: 'FAILED' }, { status: 'FAILED' }], []),
    ).toBe('failed');
  });
  it('all jobs CANCELLED → failed', () => {
    expect(deriveDspPanelState([recording], [{ status: 'CANCELLED' }], [])).toBe('failed');
  });
  it('mixed states (one ok result) → results (never hides real data)', () => {
    expect(
      deriveDspPanelState(
        [recording, { id: 'r2', status: 'READY' }],
        [{ status: 'FAILED' }, { status: 'COMPLETED' }],
        [{ qualityStatus: 'FAILED' }, { qualityStatus: 'QUALITY_OK' }],
      ),
    ).toBe('results');
  });
  it('metric labels cover the nabra-dsp-1.0.0 metric vocabulary shown in the UI', () => {
    expect(DSP_METRIC_LABELS['f0_mean']).toBeTruthy();
    expect(DSP_METRIC_LABELS['jitter_local']).toBeTruthy();
    expect(DSP_METRIC_LABELS['amr_period_cv']).toBeTruthy();
  });
});

describe('analyzeErrorMessage — status-aware, findings-preserving', () => {
  const t = (text: string) => text; // identity: asserts the RIGHT key is chosen
  it('400 → locked/invalid message', () => {
    expect(analyzeErrorMessage(400, t)).toContain('مقفول');
  });
  it('404 → service-missing message (stale backend)', () => {
    expect(analyzeErrorMessage(404, t)).toContain('خدمة التصنيف غير متاحة');
  });
  it('500 → server-error message mentions findings preserved', () => {
    const message = analyzeErrorMessage(500, t);
    expect(message).toContain('لم تُفقد ملاحظاتك');
    expect(message).toContain('ترحيل قاعدة البيانات');
  });
  it('network failure (null status) → generic retry message', () => {
    expect(analyzeErrorMessage(null, t)).toContain('تحقق من الاتصال');
  });
});

describe('landing screens helpers', () => {
  it('assessmentDisplayState maps every backend status honestly', () => {
    expect(assessmentDisplayState('COMPLETED').key).toBe('مكتمل');
    expect(assessmentDisplayState('IN_PROGRESS').key).toBe('قيد الإنجاز');
    expect(assessmentDisplayState('DRAFT').key).toBe('مسودة');
    expect(assessmentDisplayState('SOMETHING_NEW').key).toBe('بدأت');
  });
  it('audio workflow has exactly 4 steps with distinct icons', () => {
    expect(AUDIO_WORKFLOW_STEPS).toHaveLength(4);
    expect(STEPS_ALIAS[0].titleKey).toContain('موافقة');
    expect(new Set(AUDIO_WORKFLOW_STEPS.map((s) => s.icon)).size).toBe(4);
  });
  it('mic permission labels cover all four states', () => {
    expect(micPermissionLabelKey('granted')).toContain('ممنوح');
    expect(micPermissionLabelKey('denied')).toContain('مرفوض');
    expect(micPermissionLabelKey('prompt')).toContain('عند بدء التسجيل');
    expect(micPermissionLabelKey('unsupported')).toContain('عند بدء التسجيل');
  });
});

describe('navigation routes — real landing pages, no demo-id chrome links', () => {
  it('assessments list, audio analysis, and reports list paths exist', () => {
    expect(routePaths.assessmentsList).toBe('/assessments');
    expect(routePaths.audioAnalysis).toBe('/audio-analysis');
    expect(routePaths.reportsList).toBe('/reports');
    expect(primaryNav.find((item) => item.key === 'reports')?.href).toBe('/reports');
  });
  it('sidebar chrome never targets the DEMO assessment id', () => {
    for (const item of primaryNav) {
      expect(item.href).not.toContain('ASM-2026-104');
    }
  });
  it('severity choice options are structured and start with a not-assessed state', () => {
    expect(INTELLIGIBILITY_OPTIONS[0]).toContain('غير مقي');
    expect(FUNCTIONAL_IMPACT_OPTIONS[0]).toContain('غير مقي');
    expect(INTELLIGIBILITY_OPTIONS.length).toBeGreaterThanOrEqual(4);
    expect(FUNCTIONAL_IMPACT_OPTIONS.length).toBeGreaterThanOrEqual(3);
  });
  it('ux messages batch is in exact fr/en key parity', () => {
    expect(Object.keys(enUx).sort()).toEqual(Object.keys(frUx).sort());
  });
});
