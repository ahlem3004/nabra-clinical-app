/**
 * G2 — structured clinical findings panel (design:
 * docs/g2-findings-persistence-design.md; implementation uses EXISTING
 * backend endpoints only — no new endpoint, no schema change).
 *
 * Two sections on the clinical-signs summary screen (module 08):
 *  - Coded signs: per (domain, sign designation) pair with a verbatim
 *    SignStatus value + optional notes. One backend row per pair — edits
 *    PATCH the same row (upsert discipline; no duplicate rows).
 *  - Observations: append-only free-text log per domain. Each entry POSTs
 *    exactly once; the server-confirmed id is stamped on the entry and the
 *    entry is never re-submitted (duplicate-submission prevention).
 *
 * Honesty rules implemented here:
 *  - persistence badges come from the store's persistState (API mode only —
 *    demo mode always provides {} so no badge renders);
 *  - 'saved' is shown only when the backend confirmed the whole group;
 *  - invalid input NEVER enters the store nor the network — it is rejected
 *    with an honest inline warning (no invented clinical data);
 *  - demo mode keeps everything in-memory with no persistence claims.
 */
import { useMemo, useState } from 'react';
import { ActionButton, ChoiceField, FormTextField, InlineNotice } from '../components/ClinicalControls';
import { useTranslation } from '../components/LocaleHelpers';
import { PageSection, Surface } from '../components/WorkspaceShell';
import {
  findingsObservationKey,
  findingsSignKey,
  parseFindingsSignKey,
  G2_LIMITS,
  SIGN_STATUS_VALUES,
  validateObservationEntry,
  validateSignEntry,
  type ObservationEntry,
  type SignEntry,
  type SignStatusValue,
} from '../state/clinicalMappings';
import { useDemoClinicalStore } from '../state/DemoClinicalStore';

/** Verbatim Arabic labels for the backend SignStatus enum (never re-cased). */
const SIGN_STATUS_LABELS: Record<SignStatusValue, string> = {
  OBSERVED: 'مُشاهدة',
  ABSENT_AFTER_ASSESSMENT: 'غائبة بعد الفحص',
  NOT_EVALUATED: 'لم يتم التقييم',
  UNKNOWN: 'غير معروف',
};

const SIGN_STATUS_TONES: Record<SignStatusValue, { light: string; dark: string }> = {
  OBSERVED: { light: '#0037B0', dark: '#60A5FA' },
  ABSENT_AFTER_ASSESSMENT: { light: '#687488', dark: '#CBD5E1' },
  NOT_EVALUATED: { light: '#B45309', dark: '#FBBF24' },
  UNKNOWN: { light: '#B91C1C', dark: '#FCA5A5' },
};

/** Phase 3 badge pattern (same copy as the severity/comparison badges). */
function FindingsPersistBadge({ state }: { state: string | undefined }) {
  if (!state || state === 'local') return null;
  const label =
    state === 'saving'
      ? 'جارٍ الحفظ على الخادم...'
      : state === 'saved'
        ? 'محفوظ على الخادم ✓'
        : 'فشل الحفظ — أعد إدخال التغيير';
  const color = state === 'error' ? '#B91C1C' : state === 'saving' ? '#687488' : '#15803D';
  return (
    <span role="status" className="text-[10px]" style={{ color }}>
      {label}
    </span>
  );
}

function domainTitleFor(domainCode: string, domainOptions: FindingsDomainOption[]): string {
  const module = domainOptions.find((m) => m.code === domainCode);
  return module ? module.title : domainCode;
}

export interface FindingsDomainOption {
  code: string;
  title: string;
}

export function StructuredFindingsPanel({
  assessmentId,
  domainOptions,
}: {
  assessmentId: string;
  /** The 8 verified backend domain codes (MODULES) passed by the parent —
   *  keeps a single source of truth and avoids a module cycle. */
  domainOptions: FindingsDomainOption[];
}) {
  const { t, dark } = useTranslation();
  const {
    findingsSigns,
    findingsObservations,
    setFindingsSign,
    addFindingsObservation,
    persistState,
  } = useDemoClinicalStore();

  // ---- sign form state ----
  const [signDomainTitle, setSignDomainTitle] = useState(domainOptions[0]?.title ?? '');
  const [signCode, setSignCode] = useState('');
  const [signStatus, setSignStatus] = useState<SignStatusValue>('OBSERVED');
  const [signNotes, setSignNotes] = useState('');
  const [signFormError, setSignFormError] = useState<string | null>(null);

  // ---- observation form state ----
  const [obsDomainTitle, setObsDomainTitle] = useState(domainOptions[0]?.title ?? '');
  const [obsText, setObsText] = useState('');
  const [obsFormError, setObsFormError] = useState<string | null>(null);

  const moduleTitleToCode = (title: string): string | null =>
    domainOptions.find((m) => m.title === title)?.code ?? null;

  // Entries scoped to THIS assessment (full keys are assessment-prefixed).
  const assessmentSigns = useMemo(
    () =>
      Object.entries(findingsSigns).flatMap(([key, entry]) => {
        const parsed = parseFindingsSignKey(key);
        return parsed && parsed.assessmentId === assessmentId
          ? [{ key, parsed, entry }]
          : [];
      }),
    [findingsSigns, assessmentId],
  );
  const assessmentObservations = useMemo(
    () =>
      Object.entries(findingsObservations).flatMap(([key, entry]) =>
        key.startsWith(`${assessmentId}|obs|`) ? [{ key, entry }] : [],
      ),
    [findingsObservations, assessmentId],
  );

  const submitSign = () => {
    const domainCode = moduleTitleToCode(signDomainTitle);
    if (!domainCode) {
      setSignFormError('unknown-domain');
      return;
    }
    const problem = validateSignEntry(domainCode, signCode, signStatus, signNotes);
    if (problem) {
      setSignFormError(problem); // honest rejection — nothing stored, nothing sent
      return;
    }
    setSignFormError(null);
    setFindingsSign(assessmentId, domainCode, signCode, { status: signStatus, notes: signNotes });
    setSignCode('');
    setSignNotes('');
  };

  const editSign = (key: string, entry: SignEntry) => {
    const parsed = parseFindingsSignKey(key);
    if (!parsed) return;
    setSignDomainTitle(domainTitleFor(parsed.domainCode, domainOptions));
    setSignCode(parsed.signCode);
    setSignStatus(entry.status);
    setSignNotes(entry.notes);
    setSignFormError(null);
  };

  const submitObservation = () => {
    const domainCode = moduleTitleToCode(obsDomainTitle);
    if (!domainCode) {
      setObsFormError('unknown-domain');
      return;
    }
    const problem = validateObservationEntry(domainCode, obsText);
    if (problem) {
      setObsFormError(problem);
      return;
    }
    setObsFormError(null);
    addFindingsObservation(assessmentId, domainCode, obsText);
    setObsText('');
  };

  const signsBadge = persistState[`signs:${assessmentId}`];
  const observationsBadge = persistState[`observations:${assessmentId}`];
  const helperColor = dark ? 'text-[#C0CAD8]' : 'text-[#687488]';
  const border = dark ? 'border-[#35445A]/60' : 'border-[rgba(196,197,215,0.25)]';

  const formValidationErrorCopy: Record<string, string> = {
    'unknown-domain': 'اختر قسماً من القائمة.',
    'empty-sign-code': 'اكتب تسمية العلامة السريرية.',
    'sign-code-too-long': `تسمية العلامة أطول من الحد المسموح (${G2_LIMITS.signCode} حرفاً).`,
    'invalid-status': 'حالة العلامة غير صالحة.',
    'notes-too-long': `الملاحظات أطول من الحد المسموح (${G2_LIMITS.signNotes} حرفاً).`,
    'empty-observation': 'اكتب نص الملاحظة قبل الإضافة.',
    'observation-too-long': `نص الملاحظة أطول من الحد المسموح (${G2_LIMITS.observation} حرفاً).`,
  };

  return (
    <>
      <PageSection title="3. العلامات السريرية المهيكلة (تُحفظ على الخادم)">
        <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-4">
          <span className={`text-[11px] leading-[19px] text-start ${helperColor}`}>
            سجّل كل علامة سريرية حسب القسم وحالتها المشاهَدة. كل علامة تُحفظ صفًّا واحدًا لكل
            (قسم + تسمية): التعديل يحدّث الصف نفسه ولا ينشئ صفًّا مكرراً. لا يجمع النظام
            العلامات في درجة أو تشخيص.
          </span>
          <FindingsPersistBadge state={signsBadge} />

          <ChoiceField
            label="القسم السريري"
            value={t(signDomainTitle)}
            options={domainOptions.map((m) => t(m.title))}
            onChange={(choice) => {
              // Reverse-map through the SAME translated array — the stored
              // value stays the verbatim Arabic title (stable keys).
              const match = domainOptions.find((m) => t(m.title) === choice);
              if (match) setSignDomainTitle(match.title);
            }}
          />
          <FormTextField
            label={`تسمية العلامة السريرية (حتى ${G2_LIMITS.signCode} حرفاً)`}
            value={signCode}
            onChange={setSignCode}
            placeholder="مثال: ضعف رفع الحنك الرخو..."
          />
          <ChoiceField
            label="حالة العلامة"
            value={t(SIGN_STATUS_LABELS[signStatus])}
            options={SIGN_STATUS_VALUES.map((value) => t(SIGN_STATUS_LABELS[value]))}
            onChange={(choice) => {
              // Index-based reverse mapping (locale-safe): the enum value
              // itself is never re-cased or translated.
              const index = SIGN_STATUS_VALUES.findIndex((value) => t(SIGN_STATUS_LABELS[value]) === choice);
              if (index >= 0) setSignStatus(SIGN_STATUS_VALUES[index]);
            }}
          />
          <FormTextField
            label={`ملاحظات على العلامة (اختياري — حتى ${G2_LIMITS.signNotes} حرفاً)`}
            value={signNotes}
            onChange={setSignNotes}
            multiline
            placeholder="ملاحظة وصفية على هذه العلامة كما شاهدها المختص..."
          />
          {signFormError ? (
            <InlineNotice tone="warning" text={formValidationErrorCopy[signFormError] ?? 'تحقق من القيم المدخلة.'} />
          ) : null}
          <ActionButton label={signCode ? 'حفظ العلامة (تحديث الصف نفسه)' : 'إضافة علامة'} icon="clipboard-list-outline" onPress={submitSign} />

          {assessmentSigns.length === 0 ? (
            <span className={`w-full min-w-0 text-[12px] leading-[20px] text-start ${helperColor}`}>
              لا توجد علامات مهيكلة محفوظة لهذا التقييم بعد.
            </span>
          ) : (
            assessmentSigns.map(({ key, parsed, entry }) => (
              <div
                key={key}
                className={`w-full min-w-0 flex flex-row flex-wrap items-start justify-between gap-[10px] py-3 border-b last:border-b-0 ${border}`}
              >
                <span className={`font-medium text-[11px] leading-[19px] text-start grow shrink basis-[42%] min-w-[128px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>
                  {t(domainTitleFor(parsed.domainCode, domainOptions))}
                  <span className={`block text-[10px] ${helperColor}`}>{parsed.signCode}</span>
                </span>
                <span className={`grow shrink basis-[42%] min-w-[128px] text-[11px] leading-[19px] text-start ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
                  <span className="font-semibold" style={{ color: dark ? SIGN_STATUS_TONES[entry.status].dark : SIGN_STATUS_TONES[entry.status].light }}>
                    {t(SIGN_STATUS_LABELS[entry.status])}
                  </span>
                  {entry.notes ? <span className="block">{t(entry.notes)}</span> : null}
                  <button
                    type="button"
                    onClick={() => editSign(key, entry)}
                    className={`mt-1 text-[10px] underline cursor-pointer ${dark ? 'text-[#93C5FD]' : 'text-[#0037B0]'}`}
                  >
                    {t('تعديل')}
                  </button>
                </span>
              </div>
            ))
          )}
        </Surface>
      </PageSection>

      <PageSection title="4. ملاحظات سريرية موثّقة على الخادم">
        <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-4">
          <span className={`text-[11px] leading-[19px] text-start ${helperColor}`}>
            سجل الملاحظة السريرية المكتوبة كإدخال مستقل (سجل يُضاف إليه ولا يُعدَّل). كل
            إدخال يُحفظ مرة واحدة على الخادم ولا يُرسل مرة ثانية.
          </span>
          <FindingsPersistBadge state={observationsBadge} />

          <ChoiceField
            label="القسم السريري"
            value={t(obsDomainTitle)}
            options={domainOptions.map((m) => t(m.title))}
            onChange={(choice) => {
              const match = domainOptions.find((m) => t(m.title) === choice);
              if (match) setObsDomainTitle(match.title);
            }}
          />
          <FormTextField
            label={`نص الملاحظة (حتى ${G2_LIMITS.observation} حرفاً)`}
            value={obsText}
            onChange={setObsText}
            multiline
            placeholder="نص الملاحظة السريرية الموثقة..."
          />
          {obsFormError ? (
            <InlineNotice tone="warning" text={formValidationErrorCopy[obsFormError] ?? 'تحقق من القيم المدخلة.'} />
          ) : null}
          <ActionButton label="إضافة ملاحظة موثقة" icon="plus-circle-outline" onPress={submitObservation} />

          {assessmentObservations.length === 0 ? (
            <span className={`w-full min-w-0 text-[12px] leading-[20px] text-start ${helperColor}`}>
              لا توجد ملاحظات موثقة على الخادم لهذا التقييم بعد.
            </span>
          ) : (
            assessmentObservations.map(({ key, entry }: { key: string; entry: ObservationEntry }) => {
              const confirmed = Boolean(entry.id);
              return (
                <div
                  key={key}
                  className={`w-full min-w-0 flex flex-row flex-wrap items-start justify-between gap-[10px] py-3 border-b last:border-b-0 ${border}`}
                >
                  <span className={`font-medium text-[11px] leading-[19px] text-start grow shrink basis-[42%] min-w-[128px] ${dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'}`}>
                    {t(domainTitleFor(entry.domainCode, domainOptions))}
                  </span>
                  <span className={`grow shrink basis-[42%] min-w-[128px] text-[11px] leading-[19px] text-start ${dark ? 'text-[#E2E8F0]' : 'text-[#161C22]'}`}>
                    {t(entry.observation)}
                    {confirmed ? (
                      <span className={`block text-[10px] ${dark ? 'text-[#5EEAD4]' : 'text-[#15803D]'}`}>{t('محفوظ على الخادم ✓')}</span>
                    ) : observationsBadge === 'error' ? (
                      <span className={`block text-[10px] ${dark ? 'text-[#FCA5A5]' : 'text-[#B91C1C]'}`}>{t('فشل الحفظ — أعد إدخال التغيير')}</span>
                    ) : (
                      <span className={`block text-[10px] ${helperColor}`}>{t('بانتظار التأكيد...')}</span>
                    )}
                  </span>
                </div>
              );
            })
          )}
        </Surface>
      </PageSection>
    </>
  );
}

// Re-exported key builders keep screen imports single-sourced.
export { findingsObservationKey, findingsSignKey };
