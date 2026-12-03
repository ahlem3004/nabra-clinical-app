import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { routePaths } from '../../navigation/routes';
import { Icon, type IconName } from './Icon';
import { formatLongDate, useDismissOnOutside, useTranslation } from './LocaleHelpers';
import { useNotificationsFeed } from '../state/useNotificationsFeed';
import type { ClinicalNotification } from '../state/notificationsModel';

function notificationTitleKey(item: ClinicalNotification): string {
  switch (item.type) {
    case 'therapy_followup':
      return item.severity === 'overdue'
        ? 'متابعة جلسة علاجية متأخرة'
        : 'موعد متابعة جلسة علاجية';
    case 'assessment_pending':
      return 'تقييم سريري بانتظار الاستكمال';
    case 'dsp_ready':
      return 'تحليل الصوت جاهز للمراجعة';
    case 'dsp_failed':
      return 'تعذر إكمال التحليل الصوتي';
  }
}

function notificationVisual(
  item: ClinicalNotification,
  dark: boolean,
): { icon: IconName; color: string; bg: string } {
  switch (item.severity) {
    case 'overdue':
    case 'failed':
      return {
        icon: 'alert-outline',
        color: dark ? '#FCA5A5' : '#B91C1C',
        bg: dark ? 'bg-[#3B2328]' : 'bg-[#FEE2E2]',
      };
    case 'upcoming':
      return {
        icon: 'calendar-blank-outline',
        color: dark ? '#FBBF24' : '#B45309',
        bg: dark ? 'bg-[#352C1B]' : 'bg-[#FEF3C7]',
      };
    case 'ready':
      return {
        icon: 'waveform',
        color: dark ? '#34D399' : '#047857',
        bg: dark ? 'bg-[#17332A]' : 'bg-[#DCFCE7]',
      };
    case 'pending':
    default:
      return {
        icon: 'clipboard-list-outline',
        color: dark ? '#60A5FA' : '#0037B0',
        bg: dark ? 'bg-[#202D42]' : 'bg-[#EEF4FD]',
      };
  }
}

export function NotificationsBell({
  mobile = false,
  compactButton = false,
  open: controlledOpen,
  onOpenChange,
  onBeforeOpen,
}: {
  mobile?: boolean;
  compactButton?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onBeforeOpen?: () => void;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === 'function' ? next(open) : next;
    if (onOpenChange) onOpenChange(resolved);
    else setInternalOpen(resolved);
  };

  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { t, dark, isRtl, locale } = useTranslation();
  const {
    feed,
    loading,
    error,
    refresh,
    markRead,
    markAllRead,
    dismissNotification,
    dismissAllNotifications,
  } = useNotificationsFeed();

  useDismissOnOutside(open, containerRef, () => setOpen(false));

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleToggle = () => {
    const next = !open;
    if (next) {
      onBeforeOpen?.();
      void refresh();
    }
    setOpen(next);
  };

  const handleSelectItem = (item: ClinicalNotification) => {
    if (!item.read) {
      void markRead(item.id);
    }
    setOpen(false);
    navigate(item.route);
  };

  const badgeLabel =
    feed.enabled && feed.unreadCount > 0
      ? feed.unreadCount > 9
        ? '9+'
        : String(feed.unreadCount)
      : undefined;

  const posClass = mobile
    ? 'right-0 w-[min(310px,calc(100vw-24px))]'
    : 'end-0 w-[332px] max-w-[calc(100vw-24px)]';

  return (
    <div ref={containerRef} className="relative z-20">
      <button
        type="button"
        aria-label={t('الإشعارات')}
        aria-expanded={open}
        onClick={handleToggle}
        className={`${
          compactButton
            ? 'w-[38px] h-[38px] sm:w-[42px] sm:h-[42px]'
            : 'w-[42px] h-[42px]'
        } shrink-0 rounded-[11px] border flex items-center justify-center relative cursor-pointer transition-colors active:scale-[0.985] ${
          dark
            ? 'bg-[#172235]/85 border-[#35445A] hover:bg-[#202D42] shadow-[0_2px_7px_rgba(0,0,0,0.2)]'
            : 'bg-white/80 border-white/95 hover:bg-white shadow-[0_2px_7px_rgba(15,23,42,0.04)]'
        }`}
      >
        <Icon name="bell-outline" size={20} color={dark ? '#F1F5F9' : '#0F172A'} />
        {badgeLabel && (
          <span
            className={`absolute -top-[5px] -left-[5px] min-w-[18px] h-[18px] rounded-full px-1 bg-[#2563EB] flex items-center justify-center border-2 text-white font-medium text-[9px] leading-[12px] ${
              dark ? 'border-[#0B1220]' : 'border-[#F7F9FF]'
            }`}
          >
            {badgeLabel}
          </span>
        )}
      </button>

      {open && (
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          className={`absolute top-[50px] ${posClass} rounded-[16px] p-[14px] border z-30 shadow-[0_12px_26px_rgba(15,23,42,0.18)] ${
            dark
              ? 'bg-[#172235] border-[#35445A]'
              : 'bg-white/98 border-[rgba(196,197,215,0.45)]'
          }`}
        >
          <div
            className={`flex flex-row justify-between items-center gap-2 pb-[10px] border-b ${
              dark ? 'border-[#35445A]' : 'border-[#E8EDF4]'
            }`}
          >
            <div className="flex flex-row items-center gap-2 min-w-0">
              <span className={`font-semibold text-[14px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                {t('التنبيهات')}
              </span>
              {feed.enabled && !error && (
                <span
                  className={`px-2 py-[2px] rounded-full text-[11px] font-medium ${
                    dark ? 'bg-[#1D2D45] text-[#60A5FA]' : 'bg-[#EEF4FD] text-[#0037B0]'
                  }`}
                >
                  {feed.unreadCount}
                </span>
              )}
            </div>

            <div className="flex flex-row items-center gap-2 shrink-0">
              {feed.enabled && feed.unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  className={`text-[11px] font-medium cursor-pointer hover:underline ${
                    dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'
                  }`}
                >
                  {t('تعيين الكل كمقروء')}
                </button>
              )}
              {feed.enabled && feed.items.length > 0 && (
                <button
                  type="button"
                  onClick={() => void dismissAllNotifications()}
                  className={`text-[11px] font-medium cursor-pointer hover:underline ${
                    dark ? 'text-[#FCA5A5]' : 'text-[#B91C1C]'
                  }`}
                >
                  {t('حذف الكل')}
                </button>
              )}
              <button
                type="button"
                aria-label={t('تحديث التنبيهات')}
                onClick={() => void refresh()}
                className={`p-1 rounded-[8px] cursor-pointer transition-colors ${
                  dark ? 'hover:bg-white/[0.08]' : 'hover:bg-black/[0.05]'
                }`}
              >
                <Icon name="refresh" size={15} color={dark ? '#94A3B8' : '#64748B'} />
              </button>
            </div>
          </div>

          {!feed.enabled ? (
            <div className="pt-3 flex flex-col items-start gap-2.5">
              <span className={`text-[12px] leading-[19px] text-start ${dark ? 'text-[#CBD5E1]' : 'text-[#677388]'}`}>
                {t('التنبيهات معطّلة حالياً من تفضيلات الإعدادات.')}
              </span>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate(routePaths.settings);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-[12px] font-medium cursor-pointer ${
                  dark ? 'bg-[#1D2D45] text-[#93C5FD] hover:bg-[#243754]' : 'bg-[#EEF4FD] text-[#0037B0] hover:bg-[#E1ECFC]'
                }`}
              >
                <Icon name="cog-outline" size={14} color={dark ? '#93C5FD' : '#0037B0'} />
                <span>{t('تفعيل من الإعدادات')}</span>
              </button>
            </div>
          ) : loading && feed.items.length === 0 ? (
            <span className={`block pt-3 text-[12px] leading-[19px] text-start ${dark ? 'text-[#CBD5E1]' : 'text-[#677388]'}`}>
              {t('جارٍ تحميل التنبيهات...')}
            </span>
          ) : error && feed.items.length === 0 ? (
            <div className="pt-3 flex flex-col items-start gap-2">
              <span className={`text-[12px] leading-[19px] text-start ${dark ? 'text-[#FCA5A5]' : 'text-[#B91C1C]'}`}>
                {t('تعذر تحميل التنبيهات من الخادم.')}
              </span>
              <button
                type="button"
                onClick={() => void refresh()}
                className={`text-[12px] font-medium cursor-pointer hover:underline ${
                  dark ? 'text-[#60A5FA]' : 'text-[#0037B0]'
                }`}
              >
                {t('إعادة المحاولة')}
              </button>
            </div>
          ) : feed.items.length === 0 ? (
            <span className={`block pt-3 text-[12px] leading-[19px] text-start ${dark ? 'text-[#CBD5E1]' : 'text-[#677388]'}`}>
              {t('لا توجد تنبيهات معلّقة حالياً.')}
            </span>
          ) : (
            <div className="mt-2 max-h-[300px] overflow-y-auto flex flex-col gap-1.5 pe-0.5">
              {feed.items.map((item) => {
                const visual = notificationVisual(item, dark);
                return (
                  <div
                    key={item.id}
                    className={`w-full flex flex-row items-center gap-1 rounded-[12px] p-1 transition-colors ${
                      item.read
                        ? dark
                          ? 'opacity-75 hover:bg-white/[0.04]'
                          : 'opacity-80 hover:bg-black/[0.03]'
                        : dark
                          ? 'bg-[#1D2D45]/70 hover:bg-[#243754]'
                          : 'bg-[#F4F8FF] hover:bg-[#EBF2FE]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectItem(item)}
                      className="flex-1 min-w-0 flex flex-row items-start gap-2.5 p-1 rounded-[10px] text-start cursor-pointer"
                    >
                      <div className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 mt-0.5 ${visual.bg}`}>
                        <Icon name={visual.icon} size={17} color={visual.color} />
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col items-start gap-0.5">
                        <div className="w-full flex flex-row items-center justify-between gap-2">
                          <span className={`font-medium text-[12px] leading-[17px] truncate ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                            {t(notificationTitleKey(item))}
                          </span>
                          {!item.read && (
                            <span className="w-2 h-2 rounded-full bg-[#2563EB] shrink-0" />
                          )}
                        </div>
                        <span className={`text-[11px] leading-[16px] truncate max-w-full ${dark ? 'text-[#CBD5E1]' : 'text-[#475569]'}`}>
                          {item.patientName} · <span dir="ltr" className="font-mono-code">{item.patientCode}</span>
                        </span>
                        <span className={`text-[10px] leading-[14px] ${dark ? 'text-[#94A3B8]' : 'text-[#64748B]'}`}>
                          {/^\d{4}-\d{2}-\d{2}$/.test(item.date)
                            ? formatLongDate(new Date(`${item.date}T12:00:00Z`), locale)
                            : item.date}
                        </span>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={t('حذف التنبيه')}
                      title={t('حذف التنبيه')}
                      onClick={() => void dismissNotification(item.id)}
                      className={`p-1.5 rounded-[8px] shrink-0 cursor-pointer transition-colors ${
                        dark
                          ? 'text-[#94A3B8] hover:text-[#FCA5A5] hover:bg-white/[0.08]'
                          : 'text-[#64748B] hover:text-[#B91C1C] hover:bg-black/[0.05]'
                      }`}
                    >
                      <Icon name="delete-outline" size={16} color="currentColor" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
