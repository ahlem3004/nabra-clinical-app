import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ActionButton, InlineNotice } from '../components/ClinicalControls';
import { useTranslation } from '../components/LocaleHelpers';
import { PageSection, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { routePaths } from '../../navigation/routes';
import {
  confirmClinicalObservation,
  fetchClinicalRegistry,
  fetchSignTimeline,
  isFeatureUnavailable,
  observeClinicalSign,
  type RegistryEventDto,
  type RegistryResponseDto,
  type RegistrySignRowDto,
  type RegistryTimelineDto,
} from '../services/unifiedApi';
import {
  currentObservationOf,
  DOCUMENTABLE_STATUSES,
  groupRegistrySigns,
  isEffectivelyConfirmed,
  REGISTRY_STATUS_LABELS,
  type RegistrySignGroup,
} from '../state/unifiedRegistry';

/**
 * Unified clinical-sign registry (Phase 2.2-B, UI added in Phase 2.3 owner
 * testing). This is the patient's evidence layer: 65 reference signs grouped
 * by subsystem category, statuses displayed VERBATIM ('غير مُقيَّم' is never
 * 'غائب'), documentation/confirmation as separate clinical acts
 * (ORTHOPHONIST-only, matching the backend), and the immutable per-sign
 * event timeline. Confirmation covers EXACTLY the current observation — the
 * UI confirms the newest status-bearing event and the backend refuses stale
 * attempts (409). Only confirmed-PRESENT current observations become
 * profiling evidence; nothing here is a diagnosis.
 */
export function ClinicalSignsRegistryScreen() {
  const { patientId = '' } = useParams();
  const navigate = useNavigate();
  const { t, dark } = useTranslation();

  const [registry, setRegistry] = useState<RegistryResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [timelines, setTimelines] = useState<Record<string, RegistryTimelineDto>>({});
  const [observeFor, setObserveFor] = useState<string | null>(null);
  const [observeStatus, setObserveStatus] = useState<(typeof DOCUMENTABLE_STATUSES)[number]>('PRESENT');
  const [observeSources, setObserveSources] = useState('فحص سريري مباشر');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setUnavailable(false);
    try {
      setRegistry(await fetchClinicalRegistry(patientId));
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

  const groups = useMemo(
    () => (registry ? groupRegistrySigns(registry.signs) : []),
    [registry],
  );
  const confirmedCount = useMemo(
    () => (registry ? registry.signs.filter(isEffectivelyConfirmed).length : 0),
    [registry],
  );

  const openTimeline = async (signCode: string) => {
    if (expanded === signCode) {
      setExpanded(null);
      return;
    }
    setExpanded(signCode);
    setError(null);
    try {
      const timeline = await fetchSignTimeline(patientId, signCode);
      setTimelines((prev) => ({ ...prev, [signCode]: timeline }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const onObserve = async (signCode: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await observeClinicalSign(patientId, {
        signCode,
        status: observeStatus,
        sourcesObservation: observeSources.trim()
          ? observeSources.trim().split('\n').map((s) => s.trim()).filter(Boolean)
          : [],
        originType: 'DIRECT_ENTRY',
      });
      setNotice(t('سُجّلت الملاحظة في سجل الأحداث غير القابل للتغيير — أكّدها لتصبح دليلاً.'));
      setObserveFor(null);
      setRegistry(await fetchClinicalRegistry(patientId));
      if (expanded === signCode) {
        const fresh = await fetchSignTimeline(patientId, signCode);
        setTimelines((prev) => ({ ...prev, [signCode]: fresh }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const onConfirm = async (signCode: string, eventId: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await confirmClinicalObservation(patientId, eventId);
      setNotice(t('أُكدّت الملاحظة الحالية — أصبحت دليلاً مؤكداً مرتبطاً بحدثها بالضبط.'));
      setRegistry(await fetchClinicalRegistry(patientId));
      const fresh = await fetchSignTimeline(patientId, signCode);
      setTimelines((prev) => ({ ...prev, [signCode]: fresh }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <WorkspaceShell title="السجل السريري الموحّد" subtitle="جارٍ التحميل..." backHref={routePaths.patient(patientId)}>
        <InlineNotice tone="info" text={t('جارٍ تحميل السجل...')} />
      </WorkspaceShell>
    );
  }

  if (unavailable) {
    return (
      <WorkspaceShell title="السجل السريري الموحّد" backHref={routePaths.patient(patientId)}>
        <InlineNotice
          tone="warning"
          text={t('مسار السجل الموحّد غير مفعّل في هذا النشر. لا تُعرض بيانات محاكاة — التفعيل يتطلب قرار التقطيع الموحّد.')}
        />
        <ActionButton label={t('العودة إلى ملف المريض')} icon="arrow-right" variant="secondary" onPress={() => navigate(routePaths.patient(patientId))} />
      </WorkspaceShell>
    );
  }

  return (
    <WorkspaceShell
      title="السجل السريري الموحّد"
      subtitle="طبقة الأدلة للمريض: 65 علامة مرجعية بحالاتها الأصلية. التأكيد يغطي الملاحظة الحالية بالضبط، ولا يُستنتج أي شيء تلقائياً."
      backHref={routePaths.patient(patientId)}
    >
      {notice && <InlineNotice tone="success" text={notice} />}
      {error && <InlineNotice tone="warning" text={error} />}
      <PageSection title="ملخص الأدلة" subtitle={t('الأدلة = الملاحظات الحالية المؤكدة-الموجودة فقط. العناصر غير المقيّمة ليست غائبة.')}>
        <Surface>
          <p className={`m-0 text-[13px] font-semibold ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
            {t('أدلة مؤكدة حالياً')} : {confirmedCount} / {registry?.signs.length ?? 0}
          </p>
          <p className={`m-0 text-[12px] ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>
            {t('كل كتابة (توثيق/تأكيد) حصراً لأخصائية النطق، مع تدقيق ومراجعة كاملة في سجل التدقيق.')}
          </p>
        </Surface>
      </PageSection>

      {groups.map((group: RegistrySignGroup) => (
        <PageSection key={group.category} title={group.label} subtitle={`${group.category} · ${group.signs.length}`}>
          <Surface>
            {group.signs.map((sign) => (
              <SignRow
                key={sign.signCode}
                sign={sign}
                dark={dark}
                t={t}
                expanded={expanded === sign.signCode}
                timeline={timelines[sign.signCode]}
                busy={busy}
                observeOpen={observeFor === sign.signCode}
                observeStatus={observeStatus}
                observeSources={observeSources}
                onToggle={() => void openTimeline(sign.signCode)}
                onStartObserve={() => {
                  setObserveFor(sign.signCode);
                  setObserveStatus('PRESENT');
                }}
                onCancelObserve={() => setObserveFor(null)}
                onObserveStatus={(s) => setObserveStatus(s)}
                onObserveSources={(s) => setObserveSources(s)}
                onSubmitObserve={() => void onObserve(sign.signCode)}
                onConfirm={(eventId) => void onConfirm(sign.signCode, eventId)}
              />
            ))}
          </Surface>
        </PageSection>
      ))}
    </WorkspaceShell>
  );
}

type Translate = (key: string) => string;

function SignRow({
  sign,
  dark,
  t,
  expanded,
  timeline,
  busy,
  observeOpen,
  observeStatus,
  observeSources,
  onToggle,
  onStartObserve,
  onCancelObserve,
  onObserveStatus,
  onObserveSources,
  onSubmitObserve,
  onConfirm,
}: {
  sign: RegistrySignRowDto;
  dark: boolean;
  t: Translate;
  expanded: boolean;
  timeline?: RegistryTimelineDto;
  busy: boolean;
  observeOpen: boolean;
  observeStatus: (typeof DOCUMENTABLE_STATUSES)[number];
  observeSources: string;
  onToggle: () => void;
  onStartObserve: () => void;
  onCancelObserve: () => void;
  onObserveStatus: (s: (typeof DOCUMENTABLE_STATUSES)[number]) => void;
  onObserveSources: (s: string) => void;
  onSubmitObserve: () => void;
  onConfirm: (eventId: string) => void;
}) {
  const confirmed = isEffectivelyConfirmed(sign);
  const current = timeline ? currentObservationOf(timeline.events) : null;
  return (
    <div className={`w-full min-w-0 rounded-[12px] border px-[10px] py-[8px] ${dark ? 'border-[#334663] bg-[#172235]/60' : 'border-[#CBD5E1] bg-white/70'}`}>
      <div className="w-full min-w-0 flex flex-row flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={onToggle} className="cursor-pointer text-start min-w-0 flex-1 flex flex-col">
          <span className={`text-[13px] font-semibold ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
            {sign.signCode} — {sign.nomFr}
          </span>
          <span className={`text-[11px] ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>
            {t('النوع')} : {sign.observationType} · {t('أحداث')} : {sign.lastEventSeq}
          </span>
        </button>
        <div className="flex flex-row flex-wrap items-center gap-2">
          <span
            className={`px-[8px] py-[3px] rounded-full text-[11px] font-semibold ${
              confirmed
                ? dark ? 'bg-[#134E4A] text-[#2DD4BF]' : 'bg-[#CCFBF1] text-[#0F766E]'
                : dark ? 'bg-[#1B2A44] text-[#9DB2CC]' : 'bg-[#EEF3FB] text-[#31415C]'
            }`}
          >
            {sign.currentStatus ? REGISTRY_STATUS_LABELS[sign.currentStatus] ?? sign.currentStatus : t('لم تُوثَّق بعد')}
            {confirmed ? ` ✓ ${t('مؤكدة')}` : ''}
          </span>
          <ActionButton label={t('توثيق')} icon="pencil-outline" variant="secondary" onPress={onStartObserve} disabled={busy} />
        </div>
      </div>

      {observeOpen && (
        <div className={`mt-2 w-full min-w-0 rounded-[10px] border p-[10px] flex flex-col gap-2 ${dark ? 'border-[#334663]' : 'border-[#CBD5E1]'}`}>
          <div className="flex flex-row flex-wrap gap-2">
            {DOCUMENTABLE_STATUSES.map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => onObserveStatus(status)}
                className={`px-[10px] py-[5px] rounded-[10px] cursor-pointer text-[12px] font-semibold ${
                  observeStatus === status
                    ? dark ? 'bg-[#1D4ED8] text-white' : 'bg-[#0037B0] text-white'
                    : dark ? 'bg-[#1B2A44] text-[#9DB2CC]' : 'bg-[#EEF3FB] text-[#31415C]'
                }`}
              >
                {REGISTRY_STATUS_LABELS[status]}
              </button>
            ))}
          </div>
          <textarea
            dir="rtl"
            rows={2}
            value={observeSources}
            onChange={(e) => onObserveSources(e.target.value)}
            placeholder={t('المصادر (سطر لكل مصدر) — تُجمَّد مع الحدث ولا تُدمج أبداً في أحداث سابقة')}
            className={`w-full min-w-0 rounded-[10px] border px-[10px] py-[8px] text-[13px] ${dark ? 'border-[#334663] bg-[#172235] text-[#F1F5F9]' : 'border-[#CBD5E1] bg-white text-[#0F172A]'}`}
          />
          <div className="flex flex-row gap-2">
            <ActionButton label={t('حفظ التوثيق')} icon="content-save-outline" onPress={onSubmitObserve} disabled={busy} />
            <ActionButton label={t('إلغاء')} icon="close" variant="secondary" onPress={onCancelObserve} disabled={busy} />
          </div>
        </div>
      )}

      {expanded && (
        <div className="mt-2 w-full min-w-0 flex flex-col gap-1">
          {!timeline && <p className={`m-0 text-[11px] ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>{t('جارٍ تحميل سجل الأحداث...')}</p>}
          {timeline && timeline.events.length === 0 && (
            <p className={`m-0 text-[11px] ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>{t('لا أحداث بعد — سجل الأحداث غير القابل للتغيير فارغ لهذه العلامة.')}</p>
          )}
          {timeline?.events.map((e: RegistryEventDto) => (
            <div key={e.id} className={`w-full min-w-0 flex flex-row flex-wrap items-center justify-between gap-2 rounded-[8px] px-[8px] py-[5px] ${dark ? 'bg-[#0F172A]/60' : 'bg-[#F4F7FC]'}`}>
              <span className={`text-[11px] font-mono ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>
                #{e.eventSeq} · {e.eventType}
                {e.observedStatus ? ` · ${REGISTRY_STATUS_LABELS[e.observedStatus] ?? e.observedStatus}` : ''}
                {e.confirmsEventId ? ` · ✓ ${t('تأكيد')}` : ''}
                {e.supersedesEventId ? ` · ${t('يستبدل حدثاً سابقاً')}` : ''}
                {' · '}
                {new Date(e.documentedAt).toLocaleString()}
              </span>
              {current?.id === e.id && !isEffectivelyConfirmed(sign) && e.eventType !== 'CONFIRMED' && (
                <ActionButton label={t('تأكيد هذه الملاحظة')} icon="check-circle-outline" variant="secondary" onPress={() => onConfirm(e.id)} disabled={busy} />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
