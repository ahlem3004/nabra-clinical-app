/**
 * Structured UI sections for pages 10–18 of the "Fiche d’évaluation orthophonique",
 * rendered inside the EXISTING AssessmentModuleScreen tabs for:
 *   - articulation    (Tab 0: Pages 10–11; Tab 1: Pages 12–14 nonword repetition)
 *   - prosody         (Tab 0: Page 15 prosody + DDK AMR/SMR; Tab 1: Page 16 automatic speech)
 *   - intelligibility (Tab 0: Page 18 intelligibility; Tab 1: Page 17 spontaneous speech)
 *
 * All answers persist through `setQuestionnaireAnswer(assessmentId, questionId, value)`
 * using the existing backend QuestionnaireResponse table. No database migration needed.
 */
import { useState } from 'react';
import { FormTextField, InlineNotice, RadioGroupField } from '../components/ClinicalControls';
import { Icon } from '../components/Icon';
import { useTranslation } from '../components/LocaleHelpers';
import { PageSection, Surface } from '../components/WorkspaceShell';
import {
  ARTICULATION_TEXT_IDS,
  AUTOMATIC_SPEECH_CRITERIA,
  AUTOMATIC_SPEECH_EXERCISES,
  CONSONANT_GROUPS,
  DDK_AMR_SEQUENCES,
  DDK_SMR_SEQUENCES,
  INTELLIGIBILITY_NOTES_ID,
  INTELLIGIBILITY_QUESTIONS,
  NONWORD_GROUPS,
  PRESENCE_BINARY_OPTIONS,
  PRESENCE_TRI_OPTIONS,
  PROSODY_CRITERIA,
  SPONTANEOUS_INDICATORS,
  SPONTANEOUS_PICTURES,
  SPONTANEOUS_SPEECH_IDS,
  STABILITY_OPTIONS,
  SYLLABLE_ERROR_TYPE_OPTIONS,
  SYLLABLE_STIMULI,
  VOWEL_ITEMS,
  YES_NO_NOT_EVAL_OPTIONS,
  autoSpeechQuestionId,
  parseStimulusEvaluation,
  serializeStimulusEvaluation,
  validateNonNegativeDecimal,
  type StimulusEvaluationValue,
} from '../state/ficheEvaluationPart2Schema';

type SectionProps = {
  assessmentId: string;
  qValue: (questionId: string) => string;
  setQ: (questionId: string, value: string) => void;
};

// ---------------------------------------------------------------------------
// Pages 10–11 — Articulation
// ---------------------------------------------------------------------------

export function ArticulationPages1011Section({ assessmentId, qValue, setQ }: SectionProps) {
  const { t, dark } = useTranslation();

  return (
    <PageSection title="النطق ومخارج الأصوات" subtitle="المقاطع والمثيرات الصوتية (29 مثيراً)">
      {/* A. Consonants */}
      <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-[18px]">
        <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t('تقييم الأصوات الساكنة (Consonnes)')}
        </h3>
        <div className="w-full min-w-0 flex flex-col gap-3">
          {CONSONANT_GROUPS.map((item) => (
            <div
              key={item.questionId}
              className={`w-full min-w-0 p-3 rounded-[10px] border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                dark ? 'bg-[#172235]/65 border-[#35445A]' : 'bg-white/70 border-[rgba(196,197,215,0.45)]'
              }`}
            >
              <span dir="rtl" className={`font-semibold text-[14px] shrink-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                {item.label}
              </span>
              <div className="min-w-0">
                <RadioGroupField
                  name={`${assessmentId}-${item.questionId}`}
                  options={PRESENCE_TRI_OPTIONS}
                  value={qValue(item.questionId)}
                  onChange={(val) => setQ(item.questionId, val)}
                  compact
                />
              </div>
            </div>
          ))}
        </div>
        <FormTextField
          label="الأصوات الساكنة المتأثرة (Consonnes atteintes)"
          value={qValue(ARTICULATION_TEXT_IDS.consonnesAtteintes)}
          onChange={(val) => setQ(ARTICULATION_TEXT_IDS.consonnesAtteintes, val)}
          placeholder="حدد الأصوات الساكنة المتأثرة..."
        />
      </Surface>

      {/* B. Vowels */}
      <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-[18px]">
        <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t('تقييم الأصوات المتحركة (Voyelles)')}
        </h3>
        <div className="w-full min-w-0 flex flex-col gap-3">
          {VOWEL_ITEMS.map((item) => (
            <div
              key={item.questionId}
              className={`w-full min-w-0 p-3 rounded-[10px] border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                dark ? 'bg-[#172235]/65 border-[#35445A]' : 'bg-white/70 border-[rgba(196,197,215,0.45)]'
              }`}
            >
              <span dir="ltr" className={`font-mono-code font-semibold text-[14px] shrink-0 ${dark ? 'text-[#93C5FD]' : 'text-[#0037B0]'}`}>
                {item.label}
              </span>
              <div className="min-w-0">
                <RadioGroupField
                  name={`${assessmentId}-${item.questionId}`}
                  options={PRESENCE_TRI_OPTIONS}
                  value={qValue(item.questionId)}
                  onChange={(val) => setQ(item.questionId, val)}
                  compact
                />
              </div>
            </div>
          ))}
        </div>
        <FormTextField
          label="الأصوات المتحركة المتأثرة (Voyelles atteintes)"
          value={qValue(ARTICULATION_TEXT_IDS.voyellesAtteintes)}
          onChange={(val) => setQ(ARTICULATION_TEXT_IDS.voyellesAtteintes, val)}
          placeholder="حدد الأصوات المتحركة المتأثرة..."
        />
      </Surface>

      {/* C. Articulation error types */}
      <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-[18px]">
        <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t('أنواع الأخطاء النطقية (Types d’erreurs)')}
        </h3>
        <FormTextField
          label="حذف الأصوات (Omissions)"
          value={qValue(ARTICULATION_TEXT_IDS.omissionsAffected)}
          onChange={(val) => setQ(ARTICULATION_TEXT_IDS.omissionsAffected, val)}
          placeholder="الأصوات المتأثرة بالحذف (Omissions)..."
        />
        <FormTextField
          label="استبدال الأصوات (Substitutions)"
          value={qValue(ARTICULATION_TEXT_IDS.substitutionsAffected)}
          onChange={(val) => setQ(ARTICULATION_TEXT_IDS.substitutionsAffected, val)}
          placeholder="الأصوات المتأثرة بالإبدال (Substitutions)..."
        />
        <FormTextField
          label="تشويه الأصوات (Distorsions)"
          value={qValue(ARTICULATION_TEXT_IDS.distortionsAffected)}
          onChange={(val) => setQ(ARTICULATION_TEXT_IDS.distortionsAffected, val)}
          placeholder="الأصوات المتأثرة بالتشويه (Distorsions)..."
        />
      </Surface>

      {/* D. Syllable and stimulus assessment (29 exact stimuli) */}
      <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-[18px]">
        <div className="flex flex-col gap-1">
          <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
            {t('المقاطع والمثيرات الصوتية (29 مثيراً)')}
          </h3>
          <span className={`text-[11px] leading-[17px] text-start ${dark ? 'text-[#B6C3D3]' : 'text-[#667287]'}`}>
            {t('تُحفظ جميع المثيرات بالتهجئة الأصلية تماماً بما في ذلك التكرارات.')}
          </span>
        </div>
        <div className="w-full min-w-0 flex flex-col gap-3">
          {SYLLABLE_STIMULI.map((item, idx) => {
            const parsed = parseStimulusEvaluation(qValue(item.questionId));
            const patchStimulus = (patch: Partial<StimulusEvaluationValue>) => {
              const next: StimulusEvaluationValue = { ...parsed, ...patch };
              setQ(item.questionId, serializeStimulusEvaluation(next));
            };
            return (
              <div
                key={item.questionId}
                className={`w-full min-w-0 p-3 rounded-[12px] border flex flex-col gap-2.5 ${
                  dark ? 'bg-[#172235]/65 border-[#35445A]' : 'bg-white/75 border-[rgba(196,197,215,0.45)]'
                }`}
              >
                <div className="w-full min-w-0 flex flex-row flex-wrap items-center gap-2">
                  <span
                    dir="ltr"
                    className={`font-mono-code text-[11px] px-2 py-0.5 rounded-full shrink-0 ${
                      dark ? 'bg-[#202D42] text-[#CBD5E1]' : 'bg-[#EEF4FD] text-[#475569]'
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <span
                    dir="ltr"
                    className={`font-mono-code font-bold text-[15px] shrink-0 ${
                      dark ? 'text-[#93C5FD]' : 'text-[#0037B0]'
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
                <div className="w-full min-w-0 flex flex-col gap-2">
                  <RadioGroupField
                    name={`${assessmentId}-${item.questionId}-status`}
                    options={PRESENCE_TRI_OPTIONS}
                    value={parsed.status ?? ''}
                    onChange={(val) =>
                      patchStimulus({ status: val as StimulusEvaluationValue['status'] })
                    }
                    compact
                  />
                  <RadioGroupField
                    name={`${assessmentId}-${item.questionId}-err`}
                    label="نوع الخطأ"
                    options={SYLLABLE_ERROR_TYPE_OPTIONS}
                    value={parsed.errorType ?? ''}
                    onChange={(val) =>
                      patchStimulus({ errorType: val as StimulusEvaluationValue['errorType'] })
                    }
                    compact
                  />
                  <RadioGroupField
                    name={`${assessmentId}-${item.questionId}-stab`}
                    label="الاستقرار"
                    options={STABILITY_OPTIONS}
                    value={parsed.stability ?? ''}
                    onChange={(val) =>
                      patchStimulus({ stability: val as StimulusEvaluationValue['stability'] })
                    }
                    compact
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Surface>
    </PageSection>
  );
}

// ---------------------------------------------------------------------------
// Pages 12–14 — Repetition of nonwords (NO invented items)
// ---------------------------------------------------------------------------

export function NonwordRepetitionSection() {
  const { t, dark } = useTranslation();

  return (
    <PageSection title="تكرار اللا كلمات (صفحات 12–14)">
      <InlineNotice
        tone="warning"
        text="لا تتوفر ملفات PDF الأصلية للصفحات 12–14 داخل المستودع أو المرفقات. حفاظاً على الدقة السريرية، لم تُختلق أي لا كلمات. أرفق الصفحات الأصلية لاستكمال القوائم الدقيقة."
      />
      <div className="w-full min-w-0 flex flex-col gap-3">
        {NONWORD_GROUPS.map((group) => (
          <Surface key={group.id} contentClassName="w-full min-w-0 flex flex-col gap-2.5 !p-[18px]">
            <div className="flex flex-row flex-wrap items-center justify-between gap-2">
              <h3 className={`font-semibold text-[14px] leading-[22px] m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                {t(group.title)}
              </h3>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                  dark ? 'bg-amber-900/40 text-amber-300' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {t('المصدر الأصلي مفقود (صفحات PDF 12–14)')}
              </span>
            </div>
            <p className={`text-[12px] leading-[19px] m-0 ${dark ? 'text-[#B6C3D3]' : 'text-[#667287]'}`}>
              {t('بانتظار القوائم الدقيقة من الوثيقة الأصلية (خاصة المثيرات المحاطة بالأحمر).')}
            </p>
            <p className={`text-[11px] leading-[18px] m-0 ${dark ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>
              {t('البنية السريرية جاهزة لحفظ: المثير، استجابة المريض، صحة الإجابة (نعم/لا)، نوع الخطأ، موضع الخطأ (Initiale / Médiane / Finale)، والاستقرار (Stable / Variable).')}
            </p>
          </Surface>
        ))}
      </div>
    </PageSection>
  );
}

// ---------------------------------------------------------------------------
// Page 15 — Prosody & DDK (AMR / SMR)
// ---------------------------------------------------------------------------

export function ProsodyPage15Section({ assessmentId, qValue, setQ }: SectionProps) {
  const { t, dark } = useTranslation();

  return (
    <PageSection title="التنغيم والإيقاع" subtitle="التنغيم وDDK (15)">
      {/* A. Prosody (8 exact criteria) */}
      <Surface contentClassName="w-full min-w-0 flex flex-col gap-3 !p-[18px]">
        <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t('أ. التنغيم والإيقاع (Prosodie)')}
        </h3>
        <div className="w-full min-w-0 flex flex-col gap-3">
          {PROSODY_CRITERIA.map((item) => (
            <div
              key={item.questionId}
              className={`w-full min-w-0 p-3 rounded-[10px] border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                dark ? 'bg-[#172235]/65 border-[#35445A]' : 'bg-white/70 border-[rgba(196,197,215,0.45)]'
              }`}
            >
              <span className={`font-semibold text-[13px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                {t(item.label)}
              </span>
              <RadioGroupField
                name={`${assessmentId}-${item.questionId}`}
                options={PRESENCE_BINARY_OPTIONS}
                value={qValue(item.questionId)}
                onChange={(val) => setQ(item.questionId, val)}
                compact
              />
            </div>
          ))}
        </div>
      </Surface>

      {/* B. DDK — AMR */}
      <Surface contentClassName="w-full min-w-0 flex flex-col gap-3 !p-[18px]">
        <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t('ب. مهام التكرار الحركي المتناوب (DDK — AMR)')}
        </h3>
        <div className="w-full min-w-0 flex flex-col gap-3">
          {DDK_AMR_SEQUENCES.map((seq) => (
            <div
              key={seq.questionId}
              className={`w-full min-w-0 p-3 rounded-[10px] border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                dark ? 'bg-[#172235]/65 border-[#35445A]' : 'bg-white/70 border-[rgba(196,197,215,0.45)]'
              }`}
            >
              <span dir="ltr" className={`font-mono-code font-bold text-[14px] shrink-0 ${dark ? 'text-[#93C5FD]' : 'text-[#0037B0]'}`}>
                {seq.label}
              </span>
              <RadioGroupField
                name={`${assessmentId}-${seq.questionId}`}
                options={PRESENCE_TRI_OPTIONS}
                value={qValue(seq.questionId)}
                onChange={(val) => setQ(seq.questionId, val)}
                compact
              />
            </div>
          ))}
        </div>
      </Surface>

      {/* C. DDK — SMR */}
      <Surface contentClassName="w-full min-w-0 flex flex-col gap-3 !p-[18px]">
        <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t('ج. مهام التكرار الحركي المتسلسل (DDK — SMR)')}
        </h3>
        <div className="w-full min-w-0 flex flex-col gap-3">
          {DDK_SMR_SEQUENCES.map((seq) => (
            <div
              key={seq.questionId}
              className={`w-full min-w-0 p-3 rounded-[10px] border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                dark ? 'bg-[#172235]/65 border-[#35445A]' : 'bg-white/70 border-[rgba(196,197,215,0.45)]'
              }`}
            >
              <span dir="ltr" className={`font-mono-code font-bold text-[14px] shrink-0 ${dark ? 'text-[#93C5FD]' : 'text-[#0037B0]'}`}>
                {seq.label}
              </span>
              <RadioGroupField
                name={`${assessmentId}-${seq.questionId}`}
                options={PRESENCE_TRI_OPTIONS}
                value={qValue(seq.questionId)}
                onChange={(val) => setQ(seq.questionId, val)}
                compact
              />
            </div>
          ))}
        </div>
      </Surface>
    </PageSection>
  );
}

// ---------------------------------------------------------------------------
// Page 16 — Automatic speech series
// ---------------------------------------------------------------------------

export function AutomaticSpeechPage16Section({ assessmentId, qValue, setQ }: SectionProps) {
  const { t, dark } = useTranslation();

  return (
    <PageSection title="السلاسل الكلامية الآلية (Séries automatiques)">
      {AUTOMATIC_SPEECH_EXERCISES.map((ex, idx) => (
        <Surface key={ex.id} contentClassName="w-full min-w-0 flex flex-col gap-4 !p-[18px]">
          <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
            {idx + 1}. {t(ex.title)}
          </h3>
          <div className="w-full min-w-0 flex flex-col gap-3">
            {AUTOMATIC_SPEECH_CRITERIA.map((crit) => {
              const qid = autoSpeechQuestionId(ex.id, crit.code);
              if (crit.kind === 'binary') {
                return (
                  <div
                    key={qid}
                    className={`w-full min-w-0 p-3 rounded-[10px] border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                      dark ? 'bg-[#172235]/65 border-[#35445A]' : 'bg-white/70 border-[rgba(196,197,215,0.45)]'
                    }`}
                  >
                    <span className={`font-semibold text-[13px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                      {t(crit.label)}
                    </span>
                    <RadioGroupField
                      name={`${assessmentId}-${qid}`}
                      options={YES_NO_NOT_EVAL_OPTIONS}
                      value={qValue(qid)}
                      onChange={(val) => setQ(qid, val)}
                      compact
                    />
                  </div>
                );
              }
              return (
                <FormTextField
                  key={qid}
                  label={crit.label}
                  value={qValue(qid)}
                  onChange={(val) => setQ(qid, val)}
                  placeholder={crit.placeholder}
                />
              );
            })}
          </div>
        </Surface>
      ))}
    </PageSection>
  );
}

// ---------------------------------------------------------------------------
// Page 17 — Spontaneous speech
// ---------------------------------------------------------------------------

export function SpontaneousSpeechPage17Section({ assessmentId, qValue, setQ }: SectionProps) {
  const { t, dark } = useTranslation();
  const [wpmDraft, setWpmDraft] = useState<string | null>(null);
  const [wpmError, setWpmError] = useState<string | null>(null);
  const [latDraft, setLatDraft] = useState<string | null>(null);
  const [latError, setLatError] = useState<string | null>(null);

  const handleNumeric = (
    qid: string,
    raw: string,
    setDraft: (v: string | null) => void,
    setErr: (v: string | null) => void,
  ) => {
    setDraft(raw);
    const res = validateNonNegativeDecimal(raw);
    if (res.valid) {
      setErr(null);
      setQ(qid, res.normalized ?? '');
    } else {
      setErr(res.error ?? null);
    }
  };

  return (
    <PageSection title="الكلام التلقائي (17)">
      {/* A. Picture description task (3 supplied images + 1 placeholder awaiting source) */}
      <Surface contentClassName="w-full min-w-0 flex flex-col gap-3 !p-[18px]">
        <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t('أ. مهمة وصف الصورة')}
        </h3>
        <InlineNotice tone="info" text="صِف هذه الصورة بأكبر قدر ممكن من التفاصيل." />
        <InlineNotice
          tone="warning"
          text="تم إدراج الصور الثلاث المتوفرة من الصفحة 17؛ الموضع الرابع ما زال بانتظار صورته الأصلية."
        />
        <div className="w-full min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {SPONTANEOUS_PICTURES.map((pic) =>
            pic.src ? (
              <figure
                key={pic.slot}
                className={`m-0 rounded-[12px] border p-3 flex flex-col gap-2 ${
                  dark
                    ? 'border-[#35445A] bg-[#172235]/65'
                    : 'border-[rgba(196,197,215,0.55)] bg-white/85'
                }`}
              >
                <div className="w-full rounded-[8px] bg-white p-2 flex items-center justify-center overflow-hidden">
                  <img
                    src={pic.src}
                    alt={t(pic.altKey)}
                    loading="lazy"
                    className="w-full h-auto max-h-[260px] object-contain"
                  />
                </div>
                <figcaption className={`text-[12px] font-semibold text-start ${dark ? 'text-[#E2E8F0]' : 'text-[#0F172A]'}`}>
                  {t('صورة')} {pic.slot}
                </figcaption>
              </figure>
            ) : (
              <div
                key={pic.slot}
                className={`min-h-[180px] rounded-[12px] border border-dashed flex flex-col items-center justify-center gap-2 p-4 ${
                  dark
                    ? 'border-[#4B6180] bg-[#172235]/50 text-[#94A3B8]'
                    : 'border-[#94A3B8] bg-[#F1F5F9]/70 text-[#64748B]'
                }`}
              >
                <Icon name="file-document-outline" size={28} color={dark ? '#60A5FA' : '#0037B0'} />
                <span className="font-semibold text-[13px]">
                  {t('صورة')} {pic.slot}
                </span>
                <span className="text-[11px] text-center">{t('بانتظار الصورة الأصلية')}</span>
              </div>
            ),
          )}
        </div>
      </Surface>

      {/* B. Speech measurements */}
      <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-[18px]">
        <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t('ب. قياسات الكلام')}
        </h3>
        <div className="w-full min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormTextField
            label="عدد الكلمات في الدقيقة (Mots par minute)"
            value={wpmDraft !== null ? wpmDraft : qValue(SPONTANEOUS_SPEECH_IDS.wordsPerMinute)}
            onChange={(raw) =>
              handleNumeric(SPONTANEOUS_SPEECH_IDS.wordsPerMinute, raw, setWpmDraft, setWpmError)
            }
            onBlur={() => {
              if (!wpmError) setWpmDraft(null);
            }}
            inputType="number"
            dir="ltr"
            placeholder="مثال: 110"
            error={wpmError}
          />
          <FormTextField
            label="الزمن الكامن بين الكلمات (Latence entre les mots)"
            value={
              latDraft !== null ? latDraft : qValue(SPONTANEOUS_SPEECH_IDS.latencyBetweenWords)
            }
            onChange={(raw) =>
              handleNumeric(
                SPONTANEOUS_SPEECH_IDS.latencyBetweenWords,
                raw,
                setLatDraft,
                setLatError,
              )
            }
            onBlur={() => {
              if (!latError) setLatDraft(null);
            }}
            inputType="number"
            dir="ltr"
            placeholder="مثال: 1.5"
            error={latError}
          />
        </div>
      </Surface>

      {/* C. Clinical indicators */}
      <Surface contentClassName="w-full min-w-0 flex flex-col gap-3 !p-[18px]">
        <h3 className={`w-full min-w-0 font-semibold text-[14px] leading-[22px] text-start m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
          {t('ج. المؤشرات السريرية')}
        </h3>
        <div className="w-full min-w-0 flex flex-col gap-3">
          {SPONTANEOUS_INDICATORS.map((ind) => (
            <div
              key={ind.questionId}
              className={`w-full min-w-0 p-3 rounded-[10px] border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                dark ? 'bg-[#172235]/65 border-[#35445A]' : 'bg-white/70 border-[rgba(196,197,215,0.45)]'
              }`}
            >
              <span className={`font-semibold text-[13px] text-start ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                {t(ind.label)}
              </span>
              <RadioGroupField
                name={`${assessmentId}-${ind.questionId}`}
                options={PRESENCE_BINARY_OPTIONS}
                value={qValue(ind.questionId)}
                onChange={(val) => setQ(ind.questionId, val)}
                compact
              />
            </div>
          ))}
        </div>
        <FormTextField
          label="ملاحظات سريرية إضافية (اختياري)"
          value={qValue(SPONTANEOUS_SPEECH_IDS.notes)}
          onChange={(val) => setQ(SPONTANEOUS_SPEECH_IDS.notes, val)}
          placeholder="ملاحظات حول الكلام التلقائي..."
          multiline
        />
      </Surface>
    </PageSection>
  );
}

// ---------------------------------------------------------------------------
// Page 18 — Intelligibility
// ---------------------------------------------------------------------------

export function IntelligibilityPage18Section({ assessmentId, qValue, setQ }: SectionProps) {
  const { t, dark } = useTranslation();

  return (
    <PageSection title="تقييم وضوح الكلام (الصفحة 18)">
      <Surface contentClassName="w-full min-w-0 flex flex-col gap-4 !p-[18px]">
        <div className="w-full min-w-0 flex flex-col gap-3">
          {INTELLIGIBILITY_QUESTIONS.map((q, idx) => (
            <div
              key={q.questionId}
              className={`w-full min-w-0 pb-3 ${
                idx < INTELLIGIBILITY_QUESTIONS.length - 1
                  ? `border-b ${dark ? 'border-[#35445A]/60' : 'border-[rgba(196,197,215,0.4)]'}`
                  : ''
              }`}
            >
              <RadioGroupField
                name={`${assessmentId}-${q.questionId}`}
                label={`${idx + 1}. ${t(q.label)}`}
                options={YES_NO_NOT_EVAL_OPTIONS}
                value={qValue(q.questionId)}
                onChange={(val) => setQ(q.questionId, val)}
              />
            </div>
          ))}
        </div>
        <FormTextField
          label="ملاحظات سريرية إضافية (اختياري)"
          value={qValue(INTELLIGIBILITY_NOTES_ID)}
          onChange={(val) => setQ(INTELLIGIBILITY_NOTES_ID, val)}
          placeholder="ملاحظات حول وضوح الكلام..."
          multiline
        />
      </Surface>
    </PageSection>
  );
}
