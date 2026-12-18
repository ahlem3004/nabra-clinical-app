import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ActionButton, InlineNotice } from '../components/ClinicalControls';
import { useTranslation } from '../components/LocaleHelpers';
import { PageSection, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { routePaths } from '../../navigation/routes';
import {
  decideProfiling,
  fetchProfilingResults,
  fetchReferenceCorrespondences,
  fetchReferenceTypes,
  isFeatureUnavailable,
  runProfiling,
  type ProfilingResultDto,
  type ReferenceCorrespondenceDto,
  type ReferenceTypeDto,
} from '../services/unifiedApi';

/**
 * D01–D07 profiling (Phase 2.2-D backend, UI added in Phase 2.3 owner
 * testing). STRICTLY decision support: the run collects evidence
 * server-side (only confirmed-PRESENT current observations) and the clinic's
 * ACTIVATED correspondences. With no clinical activation the result is a
 * structured BLOCKED state shown here with its exact reason — never a
 * guessed proposal. Proposals (when a clinic has activated correspondences)
 * are transparent matched/missing lists — no scores, no thresholds. The
 * orthophoniste's decision is a separate single FINAL clinical act,
 * displayed distinctly from the proposal. Everything is labeled:
 * unvalidated reference data stays labeled pending, and no proposal is ever
 * presented as a diagnosis.
 */
export function ProfilingScreen() {
  const { patientId = '' } = useParams();
  const navigate = useNavigate();
  const { t, dark } = useTranslation();

  const [results, setResults] = useState<ProfilingResultDto[] | null>(null);
  const [types, setTypes] = useState<ReferenceTypeDto[]>([]);
  const [correspondences, setCorrespondences] = useState<ReferenceCorrespondenceDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [decisionKind, setDecisionKind] = useState<'VALIDATED' | 'MODIFIED' | 'REFUSED'>('REFUSED');
  const [decisionCode, setDecisionCode] = useState('');
  const [decisionComment, setDecisionComment] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setUnavailable(false);
    try {
      const [resultList, typeList, correspondenceList] = await Promise.all([
        fetchProfilingResults(patientId),
        fetchReferenceTypes(),
        fetchReferenceCorrespondences(),
      ]);
      setResults(resultList);
      setTypes(typeList);
      setCorrespondences(correspondenceList);
      setSelectedId(resultList[0]?.id ?? null);
    } catch (err) {
      if (isFeatureUnavailable(err)) setUnavailable(true);
      else setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = useMemo(
    () => results?.find((r) => r.id === selectedId) ?? null,
    [results, selectedId],
  );

  const correspondencesByType = useMemo(() => {
    const map = new Map<string, ReferenceCorrespondenceDto[]>();
    for (const c of correspondences) {
      const list = map.get(c.typeDefinition.code) ?? [];
      list.push(c);
      map.set(c.typeDefinition.code, list);
    }
    return map;
  }, [correspondences]);

  const onRun = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await runProfiling(patientId);
      setNotice(
        created.blockedReason
          ? t('أُنتجت نتيجة محظورة (مسجّلة كاملة مع سببها) — لا اقتراح بدون اعتماد سريري للمراسبات.')
          : t('أُنتجت نتيجة جديدة — مقترح شفاف يتطلب مراجعة المختص، وليس تشخيصاً.'),
      );
      setResults(await fetchProfilingResults(patientId));
      setSelectedId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const onDecide = async () => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await decideProfiling(patientId, selected.id, {
        decision: decisionKind,
        decidedTypeCode: decisionKind === 'REFUSED' ? null : decisionCode.trim() || null,
        comment: decisionComment.trim() || null,
      });
      setNotice(t('سُجّل القرار السريري — نهائي، ولا يعدّل أبداً اللقطة المحفوظة للاقتراح.'));
      setResults(await fetchProfilingResults(patientId));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <WorkspaceShell title="البروفيل D01–D07 — دعم القرار" subtitle="جارٍ التحميل..." backHref={routePaths.patient(patientId)}>
        <InlineNotice tone="info" text={t('جارٍ تحميل نتائج البروفيل...')} />
      </WorkspaceShell>
    );
  }

  if (unavailable) {
    return (
      <WorkspaceShell title="البروفيل D01–D07 — دعم القرار" backHref={routePaths.patient(patientId)}>
        <InlineNotice
          tone="warning"
          text={t('مسار البروفيل غير مفعّل في هذا النشر. لا تُعرض بيانات محاكاة — التفعيل يتطلب قرار التقطيع الموحّد.')}
        />
        <ActionButton label={t('العودة إلى ملف المريض')} icon="arrow-right" variant="secondary" onPress={() => navigate(routePaths.patient(patientId))} />
      </WorkspaceShell>
    );
  }

  return (
    <WorkspaceShell
      title="البروفيل D01–D07 — دعم القرار"
      subtitle="محرّك دعم قرار فقط، ليس تشخيصاً: الأدلة = الملاحظات الحالية المؤكدة-الموجودة، والاقتراح شفاف (مطابِق/نواقص) بلا درجات أو عتبات، وقرار المختص منفصل ونهائي."
      backHref={routePaths.patient(patientId)}
    >
      {notice && <InlineNotice tone="success" text={notice} />}
      {error && <InlineNotice tone="warning" text={error} />}

      <PageSection title="تشغيل المحرّك" subtitle={t('المدخلات تُجمع من الخادم (السجل + مراسبات العيادة المعتمدة) — العميل لا يرسل أي دليل.')}>
        <Surface>
          <ActionButton label={t('تشغيل البروفيل الآن')} icon="chart-donut" onPress={onRun} disabled={busy} />
          <p className={`m-0 text-[12px] ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>
            {t('كل تشغيل يُنشئ لقطة غير قابلة للتغيير تحفظ الأدلة بالضبط ونسخة المحرّك. المراسبات غير المعتمدة سريرياً لا تُفعّل — الحالة المحظورة تُعرض مع سببها.')}
          </p>
        </Surface>
      </PageSection>

      <PageSection title="حالة المراسبات المرجعية (D01–D07)" subtitle={t('مرجع النظام فقط — كلها بانتظار الاعتماد السريري (D-3)؛ لا شيء مُفعّل ولا شيء مُخترع.')}>
        <Surface>
          {types.map((type) => {
            const list = correspondencesByType.get(type.code) ?? [];
            const validated = list.filter((c) => c.activations.some((a) => a.status === 'VALIDATED' && a.activatedAt)).length;
            return (
              <div key={type.code} className={`w-full min-w-0 rounded-[10px] border px-[10px] py-[8px] ${dark ? 'border-[#334663] bg-[#172235]/60' : 'border-[#CBD5E1] bg-white/70'}`}>
                <p className={`m-0 text-[12px] font-semibold ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {type.code} — {type.nomFr}
                  {type.derivesFromCombinations ? ` · ${t('مشتق (بلا مراسبات مباشرة)')}` : ''}
                </p>
                <p className={`m-0 text-[11px] ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>
                  {t('مراسبات مقترحة')} : {list.length} · {t('بحالة')} {type.validationStatus} · {t('مفعّلة سريرياً')} : {validated}
                </p>
              </div>
            );
          })}
        </Surface>
      </PageSection>

      <PageSection title="النتائج المحفوظة" subtitle={t('كل نتيجة لقطة غير قابلة للتغيير — تُعرض الأخيرة أولاً.')}>
        <Surface>
          {results && results.length === 0 && (
            <InlineNotice tone="info" text={t('لا نتائج محفوظة بعد — شغّل المحرّك لإنشاء أول لقطة.')} />
          )}
          <div className="w-full min-w-0 flex flex-col gap-2">
            {results?.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedId(r.id)}
                className={`w-full min-w-0 cursor-pointer rounded-[12px] border px-[10px] py-[8px] text-start ${
                  selectedId === r.id
                    ? dark ? 'border-[#1D4ED8] bg-[#1B2A44]' : 'border-[#0037B0] bg-[#EEF3FB]'
                    : dark ? 'border-[#334663] bg-[#172235]/60' : 'border-[#CBD5E1] bg-white/70'
                }`}
              >
                <span className={`text-[12px] font-semibold ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {new Date(r.computedAt).toLocaleString()} · {r.engineVersion}
                  {r.blockedReason ? ` · ${t('محظورة (السبب مسجّل)')}` : ` · ${t('مقترح — يتطلب مراجعة المختص')}`}
                  {r.decision ? ` · ${t('قرار مسجّل')}` : ''}
                </span>
                <span className={`block text-[11px] ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>
                  {t('أدلة')} : {r.evidenceSnapshot.length} · {t('أنواع مقترحة')} : {r.proposals.length}
                </span>
              </button>
            ))}
          </div>
        </Surface>
      </PageSection>

      {selected && (
        <PageSection title="تفصيل النتيجة" subtitle={t('شفافية كاملة: الأدلة المستخدمة بالضبط + سبب الحظر أو قوائم المطابِق/النواقص.')}>
          <Surface>
            <div className={`w-full min-w-0 rounded-[12px] border p-[10px] ${dark ? 'border-[#B45309]/40 bg-[#3A2A12]/60' : 'border-[#F59E0B]/40 bg-[#FFFBEB]'}`}>
              <p className={`m-0 text-[12px] font-semibold ${dark ? 'text-[#FBBF24]' : 'text-[#92400E]'}`}>
                {t('اقتراح المحرك — دعم قرار، ليس تشخيصاً · يتطلب مراجعة المختص')}
              </p>
              {selected.blockedReason && (
                <p className={`m-0 mt-1 text-[12px] ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                  {t('سبب الحظر')} : {selected.blockedReason}
                </p>
              )}
            </div>

            {selected.proposals.length > 0 && (
              <div className="w-full min-w-0 flex flex-col gap-2">
                {selected.proposals.map((p) => (
                  <div key={p.typeCode} className={`w-full min-w-0 rounded-[10px] border px-[10px] py-[8px] ${dark ? 'border-[#334663]' : 'border-[#CBD5E1]'}`}>
                    <p className={`m-0 text-[12px] font-semibold ${dark ? 'text-[#7DD3FC]' : 'text-[#0369A1]'}`}>{p.typeCode}</p>
                    <p className={`m-0 text-[11px] ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>
                      {t('مطابِق')} ({p.matchedCount}/{p.correspondenceCount}) : {p.matchedSignCodes.join(', ') || '—'}
                    </p>
                    <p className={`m-0 text-[11px] ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>
                      {t('نواقص')} : {p.missingSignCodes.join(', ') || '—'}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="w-full min-w-0 flex flex-col gap-1">
              <p className={`m-0 text-[12px] font-semibold ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                {t('الأدلة المستخدمة (بالضبط)')} : {selected.evidenceSnapshot.length}
              </p>
              {selected.evidenceSnapshot.map((e) => (
                <p key={`${e.signCode}-${e.observationEventId}`} className={`m-0 text-[11px] font-mono ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`} dir="ltr">
                  {e.signCode} · obs {e.observationEventId.slice(0, 8)} · conf {e.confirmedEventId.slice(0, 8)} · src: {e.sources.join(' | ') || '—'}
                </p>
              ))}
              {selected.evidenceSnapshot.length === 0 && (
                <p className={`m-0 text-[11px] ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>
                  {t('لا أدلة مؤكدة-موجودة حالياً — وثّق وأكّد العلامات في السجل أولاً.')}
                </p>
              )}
            </div>

            {selected.decision ? (
              <div className={`w-full min-w-0 rounded-[12px] border p-[10px] ${dark ? 'border-[#0F766E]/50 bg-[#134E4A]/50' : 'border-[#0F766E]/40 bg-[#F0FDFA]'}`}>
                <p className={`m-0 text-[12px] font-semibold ${dark ? 'text-[#2DD4BF]' : 'text-[#0F766E]'}`}>
                  {t('القرار السريري (اعتماد المختص — مميّز عن الاقتراح)')}
                </p>
                <p className={`m-0 mt-1 text-[12px] ${dark ? 'text-[#C0CAD8]' : 'text-[#687488]'}`}>
                  {selected.decision.decision}
                  {selected.decision.decidedTypeCode ? ` — ${selected.decision.decidedTypeCode}` : ''}
                  {selected.decision.comment ? ` — ${selected.decision.comment}` : ''}
                </p>
              </div>
            ) : (
              <div className={`w-full min-w-0 rounded-[12px] border p-[10px] flex flex-col gap-2 ${dark ? 'border-[#334663]' : 'border-[#CBD5E1]'}`}>
                <p className={`m-0 text-[12px] font-semibold ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {t('تسجيل القرار السريري (أخصائية النطق فقط — نهائي ولا يُعدَّل)')}
                </p>
                <div className="flex flex-row flex-wrap gap-2">
                  {(['VALIDATED', 'MODIFIED', 'REFUSED'] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setDecisionKind(k)}
                      className={`px-[10px] py-[5px] rounded-[10px] cursor-pointer text-[12px] font-semibold ${
                        decisionKind === k
                          ? dark ? 'bg-[#1D4ED8] text-white' : 'bg-[#0037B0] text-white'
                          : dark ? 'bg-[#1B2A44] text-[#9DB2CC]' : 'bg-[#EEF3FB] text-[#31415C]'
                      }`}
                    >
                      {k === 'VALIDATED' ? t('أؤكد الاقتراح') : k === 'MODIFIED' ? t('أعدّل النوع') : t('أرفض')}
                    </button>
                  ))}
                </div>
                {decisionKind !== 'REFUSED' && (
                  <input
                    dir="ltr"
                    value={decisionCode}
                    onChange={(e) => setDecisionCode(e.target.value)}
                    placeholder="D01…D07"
                    className={`w-full max-w-[220px] rounded-[10px] border px-[10px] py-[8px] text-[13px] ${dark ? 'border-[#334663] bg-[#172235] text-[#F1F5F9]' : 'border-[#CBD5E1] bg-white text-[#0F172A]'}`}
                  />
                )}
                <textarea
                  dir="rtl"
                  rows={2}
                  value={decisionComment}
                  onChange={(e) => setDecisionComment(e.target.value)}
                  placeholder={t('تعليق (اختياري)')}
                  className={`w-full min-w-0 rounded-[10px] border px-[10px] py-[8px] text-[13px] ${dark ? 'border-[#334663] bg-[#172235] text-[#F1F5F9]' : 'border-[#CBD5E1] bg-white text-[#0F172A]'}`}
                />
                <ActionButton
                  label={t('حفظ القرار النهائي')}
                  icon="check-circle-outline"
                  onPress={onDecide}
                  disabled={busy || (decisionKind !== 'REFUSED' && !decisionCode.trim())}
                />
              </div>
            )}
          </Surface>
        </PageSection>
      )}
    </WorkspaceShell>
  );
}
