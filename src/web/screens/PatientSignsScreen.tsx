import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import {
  confirmPatientSigne,
  fetchDictionary,
  fetchPatientSignes,
  upsertPatientSigne,
  type DictionaryResponse,
  type PatientSigneDto,
  type StatutCliniqueValue,
} from '../services/profilingApi';
import { APP_MODE } from '../state/appMode';
import {
  groupSignsByCategory,
  parseSourcesInput,
  signCanBeConfirmed,
  statutCliniqueLabel,
  STATUTS_CLINIQUES,
} from '../state/v2Profiling';
import { ActionButton, FormTextField, InlineNotice } from '../components/ClinicalControls';
import { useTranslation } from '../components/LocaleHelpers';
import { PageSection, WorkspaceShell } from '../components/WorkspaceShell';

const IS_API_MODE = APP_MODE === 'api';

interface RowDraft {
  statut: StatutCliniqueValue;
  sources: string;
  commentaire: string;
}

function rowDraft(row: PatientSigneDto | undefined): RowDraft {
  return {
    statut: row?.statutClinique ?? 'NON_EVALUATED',
    sources: (row?.sourcesObservation ?? []).join(', '),
    commentaire: row?.commentaire ?? '',
  };
}

/** Per-sign status select (the four mandatory clinical statuses, never
 *  conflated: Non évalué is never Absent; À confirmer is never evidence). */
function StatutSelect({ value, disabled, onChange }: { value: StatutCliniqueValue; disabled: boolean; onChange: (v: StatutCliniqueValue) => void }) {
  const { t, dark } = useTranslation();
  return (
    <select
      aria-label="الحالة السريرية"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as StatutCliniqueValue)}
      className={`px-[10px] py-[8px] rounded-[10px] border text-[13px] outline-none ${
        dark ? 'bg-[#172235]/85 text-[#E2E8F0] border-[#35445A]' : 'bg-white/85 text-[#161C22] border-[rgba(116,118,134,0.35)]'
      }`}
    >
      {STATUTS_CLINIQUES.map((s) => (
        <option key={s} value={s}>
          {t(statutCliniqueLabel(s))}
        </option>
      ))}
    </select>
  );
}

/**
 * V2 clinical signs interface (Stage 2). One unified list grouped by the six
 * dictionary categories. The sign→type correspondences are deliberately NOT
 * rendered here — the selection interface must never reveal or suggest the
 * associated dysarthria types (spec Phase 10 A; the backend dictionary
 * endpoint does not expose them per-sign). Dedup is structural: one row per
 * (patient, sign) — enforced by the backend unique constraint.
 */
export function PatientSignsScreen() {
  const { patientId = '' } = useParams<{ patientId: string }>();
  const { t, locale } = useTranslation();
  const [dictionary, setDictionary] = useState<DictionaryResponse | null>(null);
  const [rows, setRows] = useState<PatientSigneDto[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rowState, setRowState] = useState<Record<string, 'idle' | 'saving' | 'saved' | 'error'>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!IS_API_MODE || !patientId) return;
    let alive = true;
    Promise.all([fetchDictionary(), fetchPatientSignes(patientId)])
      .then(([d, r]) => {
        if (!alive) return;
        setDictionary(d);
        setRows(r);
        const initial: Record<string, RowDraft> = {};
        for (const sign of d.signs) initial[sign.signId] = rowDraft(r.find((x) => x.signId === sign.signId));
        setDrafts(initial);
      })
      .catch((e: Error) => alive && setLoadError(e.message));
    return () => {
      alive = false;
    };
  }, [patientId]);

  const groups = useMemo(() => (dictionary ? groupSignsByCategory(dictionary) : []), [dictionary]);
  const rowsBySign = useMemo(() => new Map((rows ?? []).map((r) => [r.signId, r])), [rows]);

  const saveRow = useCallback(
    async (signId: string) => {
      const d = drafts[signId];
      if (!d) return;
      setRowState((prev) => ({ ...prev, [signId]: 'saving' }));
      setRowErrors((prev) => {
        const { [signId]: _drop, ...rest } = prev;
        return rest;
      });
      try {
        const saved = await upsertPatientSigne(patientId, {
          signId,
          statutClinique: d.statut,
          sourcesObservation: parseSourcesInput(d.sources),
          commentaire: d.commentaire.trim() || undefined,
        });
        setRows((prev) => {
          const others = (prev ?? []).filter((r) => r.signId !== signId);
          return [...others, saved];
        });
        setRowState((prev) => ({ ...prev, [signId]: 'saved' }));
      } catch (e) {
        setRowState((prev) => ({ ...prev, [signId]: 'error' }));
        setRowErrors((prev) => ({ ...prev, [signId]: (e as Error).message }));
      }
    },
    [drafts, patientId],
  );

  const confirmRow = useCallback(
    async (signId: string) => {
      setRowState((prev) => ({ ...prev, [signId]: 'saving' }));
      setRowErrors((prev) => {
        const { [signId]: _drop, ...rest } = prev;
        return rest;
      });
      try {
        const confirmed = await confirmPatientSigne(patientId, signId);
        setRows((prev) => {
          const others = (prev ?? []).filter((r) => r.signId !== signId);
          return [...others, confirmed];
        });
        setRowState((prev) => ({ ...prev, [signId]: 'saved' }));
      } catch (e) {
        setRowState((prev) => ({ ...prev, [signId]: 'error' }));
        setRowErrors((prev) => ({ ...prev, [signId]: (e as Error).message }));
      }
    },
    [patientId],
  );

  const chrome = (children: ReactNode) => (
    <WorkspaceShell title="القاموس الموحد للعلامات السريرية" activeKey="patients" backHref={`/patients/${encodeURIComponent(patientId)}`}>
      {children}
    </WorkspaceShell>
  );
  if (!IS_API_MODE) {
    return chrome(<InlineNotice text={t('وضع العرض التجريبي — قاموس العلامات يعمل مع الخادم فقط؛ لا تُعرض بيانات وهمية.')} tone="info" />);
  }
  if (loadError) return chrome(<InlineNotice text={loadError} tone="warning" />);
  if (!dictionary || !rows) return chrome(<InlineNotice text={t('جارٍ التحميل...')} tone="info" />);

  return chrome(
    <div className="w-full min-w-0 flex flex-col gap-4">
      <PageSection title="اختيار العلامات" subtitle="65 علامة في 6 فئات — تُعرض العلامات فقط؛ الأنماط المرتبطة لا تُعرض أثناء الاختيار.">
        <InlineNotice text={t('لا تُعرض الأنماط المرتبطة في واجهة اختيار العلامات — منعًا لتوجيه القرار أثناء التوثيق.')} tone="info" />
        {dictionary.pendingArLabels > 0 && (
          <InlineNotice
            text={`${t('أسماء العلامات العربية والتعريفات في انتظار الوثيقة المصدر من العميل — لا تُخترع.')}`}
            tone="warning"
          />
        )}
      </PageSection>

      {groups.map((group) => (
        <PageSection key={group.code} title={locale === 'ar' ? group.ar : group.fr} subtitle={`${group.signs.length} ${t('علامة')}`}>
          <div className="w-full min-w-0 flex flex-col gap-3">
            {group.signs.map((sign) => {
              const row = rowsBySign.get(sign.signId);
              const draft = drafts[sign.signId];
              const state = rowState[sign.signId] ?? 'idle';
              const error = rowErrors[sign.signId];
              const validated = row?.valideAt != null;
              return (
                <div key={sign.signId} className="w-full min-w-0 flex flex-col gap-2 px-3 py-3 rounded-[12px] border bg-white/70 border-[rgba(116,118,134,0.35)]">
                  <div className="flex flex-row flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[13px] text-start" dir="auto">
                      <span className="opacity-70">{sign.signId}</span> — {sign.nomFr}
                      {sign.nomAr === null && <span className="opacity-70"> · {t('الاسم العربي قيد الانتظار')}</span>}
                    </span>
                    <span className="flex flex-row items-center gap-2 text-[12px]">
                      {validated && <span className="text-[#0F766E]">{t('مُتحقق منه من المختص')}</span>}
                      {row && <span className="opacity-80">{t(statutCliniqueLabel(row.statutClinique))}</span>}
                    </span>
                  </div>
                  <div className="flex flex-row flex-wrap items-end gap-2">
                    <StatutSelect
                      value={draft?.statut ?? 'NON_EVALUATED'}
                      disabled={state === 'saving'}
                      onChange={(v) => setDrafts((prev) => ({ ...prev, [sign.signId]: { ...(prev[sign.signId] ?? rowDraft(row)), statut: v } }))}
                    />
                    <div className="min-w-[220px] flex-1">
                      <FormTextField
                        label={t('مصادر الملاحظة (مفصولة بفواصل)')}
                        value={draft?.sources ?? ''}
                        onChange={(v) => setDrafts((prev) => ({ ...prev, [sign.signId]: { ...(prev[sign.signId] ?? rowDraft(row)), sources: v } }))}
                        placeholder="fiche:etape-4, DSP, الفحص السريري"
                        editable={state !== 'saving'}
                      />
                    </div>
                    <div className="min-w-[220px] flex-1">
                      <FormTextField
                        label={t('تعليق')}
                        value={draft?.commentaire ?? ''}
                        onChange={(v) => setDrafts((prev) => ({ ...prev, [sign.signId]: { ...(prev[sign.signId] ?? rowDraft(row)), commentaire: v } }))}
                        editable={state !== 'saving'}
                      />
                    </div>
                    <ActionButton label={t('حفظ')} icon="content-save-outline" disabled={state === 'saving'} onPress={() => void saveRow(sign.signId)} />
                    <ActionButton
                      label={t('تأكيد المختص')}
                      icon="shield-check-outline"
                      variant="secondary"
                      disabled={state === 'saving' || !row || !signCanBeConfirmed(row)}
                      onPress={() => void confirmRow(sign.signId)}
                    />
                  </div>
                  {state === 'saved' && <InlineNotice text={t('حُفظ الصف.')} tone="success" />}
                  {error && <InlineNotice text={error} tone="warning" />}
                </div>
              );
            })}
          </div>
        </PageSection>
      ))}
    </div>,
  );
}
