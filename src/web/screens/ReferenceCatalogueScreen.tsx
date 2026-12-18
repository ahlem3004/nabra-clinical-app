import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ActionButton, InlineNotice } from '../components/ClinicalControls';
import { useTranslation } from '../components/LocaleHelpers';
import { PageSection, Surface, WorkspaceShell } from '../components/WorkspaceShell';
import { routePaths } from '../../navigation/routes';
import {
  fetchReferenceCorrespondences,
  fetchReferenceSigns,
  fetchReferenceTypes,
  isFeatureUnavailable,
  type ReferenceCorrespondenceDto,
  type ReferenceSignDto,
  type ReferenceTypeDto,
} from '../services/unifiedApi';
import { SIGN_CATEGORY_LABELS, SIGN_CATEGORY_ORDER } from '../state/unifiedRegistry';

/**
 * Read-only reference catalogue browser (Phase 2.3 owner testing). Shows the
 * 65 signs, the 7 D01–D07 types, and the 70 proposed correspondences EXACTLY
 * as stored — every row labeled with its validation status. Nothing here is
 * clinically validated until the clinic validates it: the pending state is
 * the honest content of this screen. Missing Arabic labels/definitions and
 * missing justifications are displayed as missing (never invented).
 */
export function ReferenceCatalogueScreen() {
  const navigate = useNavigate();
  const { t, dark, locale } = useTranslation();

  const [signs, setSigns] = useState<ReferenceSignDto[] | null>(null);
  const [types, setTypes] = useState<ReferenceTypeDto[]>([]);
  const [correspondences, setCorrespondences] = useState<ReferenceCorrespondenceDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setUnavailable(false);
    try {
      const [signList, typeList, correspondenceList] = await Promise.all([
        fetchReferenceSigns(),
        fetchReferenceTypes(),
        fetchReferenceCorrespondences(),
      ]);
      setSigns(signList);
      setTypes(typeList);
      setCorrespondences(correspondenceList);
    } catch (err) {
      if (isFeatureUnavailable(err)) setUnavailable(true);
      else setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const groupedSigns = useMemo(() => {
    const map = new Map<string, ReferenceSignDto[]>();
    for (const sign of signs ?? []) {
      const list = map.get(sign.category) ?? [];
      list.push(sign);
      map.set(sign.category, list);
    }
    const known = SIGN_CATEGORY_ORDER.filter((c) => map.has(c));
    const extra = [...map.keys()].filter((c) => !SIGN_CATEGORY_ORDER.includes(c as never));
    return [...known, ...extra].map((category) => ({
      category,
      label: SIGN_CATEGORY_LABELS[category] ?? category,
      signs: (map.get(category) ?? []).slice().sort((a, b) => a.code.localeCompare(b.code)),
    }));
  }, [signs]);

  const correspondencesByType = useMemo(() => {
    const map = new Map<string, ReferenceCorrespondenceDto[]>();
    for (const c of correspondences) {
      const list = map.get(c.typeDefinition.code) ?? [];
      list.push(c);
      map.set(c.typeDefinition.code, list);
    }
    return map;
  }, [correspondences]);

  if (loading) {
    return (
      <WorkspaceShell title="المرجع السريري (65 علامة · D01–D07 · 70 مراسبة)" subtitle="جارٍ التحميل..." activeKey="reference">
        <InlineNotice tone="info" text={t('جارٍ تحميل المرجع السريري...')} />
      </WorkspaceShell>
    );
  }

  if (unavailable) {
    return (
      <WorkspaceShell title="المرجع السريري" activeKey="reference">
        <InlineNotice
          tone="warning"
          text={t('واجهة المرجع غير متاحة في هذا النشر. لا تُعرض بيانات محاكاة — أعد المحاولة أو راجع إعدادات النشر.')}
        />
        <ActionButton label={t('العودة إلى لوحة التحكم')} icon="arrow-right" variant="secondary" onPress={() => navigate(routePaths.dashboard)} />
      </WorkspaceShell>
    );
  }

  return (
    <WorkspaceShell
      title="المرجع السريري (65 علامة · D01–D07 · 70 مراسبة)"
      subtitle="طبقة البيانات المرجعية للنظام الموحّد — معروضة كما هي: كل عنصر يحمل حالته الحقيقية، والمحتوى الناقص من المصدر يظهر ناقصاً ولا يُخترع أبداً."
      activeKey="reference"
    >
      {error && <InlineNotice tone="warning" text={error} />}

      <PageSection title="الأنواع D01–D07" subtitle={t('D07 مشتق بالتصميم (بلا مراسبات مباشرة). الأوصاف الناقصة تظهر كناقصة بانتظار المصدر.')}>
        <Surface>
          {types.map((type) => (
            <div key={type.code} className={`w-full min-w-0 rounded-[10px] border px-[10px] py-[8px] ${dark ? 'border-[#334663] bg-[#172235]/60' : 'border-[#CBD5E1] bg-white/70'}`}>
              <p className={`m-0 text-[13px] font-semibold ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                {type.code} — {type.nomFr}
                {type.nomAr ? ` · ${type.nomAr}` : ` · ${t('الاسم العربي: بانتظار المصدر')}`}
              </p>
              <p className={`m-0 text-[11px] ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>
                {type.descriptionFr ?? t('الوصف: بانتظار المصدر السريري')}
                {type.derivesFromCombinations ? ` · ${t('مشتق')}` : ''}
              </p>
              <p className={`m-0 text-[11px] font-semibold ${dark ? 'text-[#FBBF24]' : 'text-[#92400E]'}`}>
                {type.validationStatus === 'PENDING_CLINICAL_VALIDATION' ? t('بانتظار الاعتماد السريري') : type.validationStatus}
              </p>
            </div>
          ))}
        </Surface>
      </PageSection>

      <PageSection title="المراسبات المقترحة (70)" subtitle={t('علامة → نوع، بحالة الاعتماد لكل عيادة. لا تُفعّل أي مراسبة قبل الاعتماد السريري، والمبررات الناقصة تظهر ناقصة.')}>
        <Surface>
          {types.map((type) => {
            const list = correspondencesByType.get(type.code) ?? [];
            if (list.length === 0) {
              return (
                <p key={type.code} className={`m-0 text-[11px] ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>
                  {type.code} : {t('لا مراسبات مباشرة (مشتق) — لا يُخترع لها مراسبات.')}
                </p>
              );
            }
            return (
              <div key={type.code} className="w-full min-w-0 flex flex-col gap-1">
                <p className={`m-0 text-[12px] font-semibold ${dark ? 'text-[#7DD3FC]' : 'text-[#0369A1]'}`}>
                  {type.code} ({list.length})
                </p>
                {list.map((c) => {
                  const activated = c.activations.some((a) => a.status === 'VALIDATED' && a.activatedAt);
                  return (
                    <div key={c.id} className={`w-full min-w-0 flex flex-row flex-wrap items-center justify-between gap-2 rounded-[8px] px-[8px] py-[5px] ${dark ? 'bg-[#0F172A]/60' : 'bg-[#F4F7FC]'}`}>
                      <span className={`text-[12px] ${dark ? 'text-[#C0CAD8]' : 'text-[#31415C]'}`}>
                        {c.signDefinition.code} · {c.signDefinition.nomFr}
                      </span>
                      <span className={`text-[11px] font-semibold ${activated ? (dark ? 'text-[#2DD4BF]' : 'text-[#0F766E]') : (dark ? 'text-[#FBBF24]' : 'text-[#92400E]')}`}>
                        {activated ? t('مفعّلة سريرياً') : t('بانتظار الاعتماد')}
                        {c.justification ? '' : ` · ${t('التبرير: بانتظار المصدر')}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </Surface>
      </PageSection>

      <PageSection title="العلامات المرجعية (65)" subtitle={t('مصنفة حسب الأنظمة الفرعية الستة، بالأسماء الأصلية (فرنسي + عربي متوفر). التسميات الناقصة تظهر بانتظار المصدر.')}>
        {groupedSigns.map((group) => (
          <Surface key={group.category}>
            <p className={`m-0 text-[12px] font-semibold ${dark ? 'text-[#7DD3FC]' : 'text-[#0369A1]'}`}>
              {group.label} ({group.category}) — {group.signs.length}
            </p>
            {group.signs.map((sign) => (
              <div key={sign.code} className={`w-full min-w-0 flex flex-row flex-wrap items-center justify-between gap-2 rounded-[8px] px-[8px] py-[5px] ${dark ? 'bg-[#0F172A]/60' : 'bg-[#F4F7FC]'}`}>
                <span className={`text-[12px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {sign.code} — {sign.nomFr}
                  {sign.nomAr ? ` · ${sign.nomAr}` : ` · ${t('الاسم العربي: بانتظار المصدر')}`}
                </span>
                <span className={`text-[11px] ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>
                  {sign.observationType}
                  {sign.definitionFr ? '' : ` · ${t('التعريف: بانتظار المصدر')}`}
                </span>
              </div>
            ))}
          </Surface>
        ))}
      </PageSection>

      {locale === 'ar' && (
        <p className={`m-0 text-[11px] ${dark ? 'text-[#9DB2CC]' : 'text-[#687488]'}`}>
          {t('الأسماء الفرنسية هي الصياغة الأصلية للمصدر؛ الأسماء العربية الناقصة تُستكمل من المصدر فقط عند توفّره.')}
        </p>
      )}
    </WorkspaceShell>
  );
}
