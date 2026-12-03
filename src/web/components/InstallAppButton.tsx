import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { useTranslation } from './LocaleHelpers';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const labels = {
  ar: {
    install: 'تثبيت التطبيق',
    installed: 'التطبيق مثبّت',
    modalTitle: 'تثبيت تطبيق نَبْرَة (NABRA)',
    modalSubtitle: 'ثبّت التطبيق على جهازك للوصول السريع مثل التطبيقات الأصلية.',
    iosTitle: 'على أجهزة iPhone و iPad (Safari)',
    iosStep1: 'اضغط على زر المشاركة (Share) في شريط المتصفح بالأسفل أو الأعلى.',
    iosStep2: 'مرّر للأسفل واختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).',
    iosStep3: 'اضغط على «إضافة» (Add) في الزاوية العلوية للتأكيد.',
    androidTitle: 'على أجهزة Android (Chrome / Edge)',
    androidStep1: 'افتح قائمة المتصفح (⋮) في الزاوية العلوية.',
    androidStep2: 'اختر «تثبيت التطبيق» (Install app) أو «إضافة إلى الشاشة الرئيسية».',
    desktopTitle: 'على الحاسوب (Chrome / Edge / Safari)',
    desktopStep1: 'في Chrome أو Edge: اضغط على أيقونة التثبيت في شريط العنوان أو من القائمة ⋮ ← تثبيت نَبْرَة.',
    desktopStep2: 'في Safari (macOS): من قائمة ملف (File) اختر «إضافة إلى Dock» (Add to Dock).',
    close: 'إغلاق',
  },
  fr: {
    install: 'Installer l’application',
    installed: 'Application installée',
    modalTitle: 'Installer NABRA',
    modalSubtitle: 'Installez l’application sur votre appareil pour un accès rapide.',
    iosTitle: 'Sur iPhone et iPad (Safari)',
    iosStep1: 'Appuyez sur le bouton Partager dans la barre du navigateur.',
    iosStep2: 'Faites défiler et sélectionnez « Sur l’écran d’accueil ».',
    iosStep3: 'Appuyez sur « Ajouter » pour confirmer.',
    androidTitle: 'Sur Android (Chrome / Edge)',
    androidStep1: 'Ouvrez le menu du navigateur (⋮) en haut de l’écran.',
    androidStep2: 'Sélectionnez « Installer l’application » ou « Ajouter à l’écran d’accueil ».',
    desktopTitle: 'Sur ordinateur (Chrome / Edge / Safari)',
    desktopStep1: 'Dans Chrome ou Edge : cliquez sur l’icône d’installation dans la barre d’adresse ou Menu ⋮ → Installer NABRA.',
    desktopStep2: 'Dans Safari (macOS) : Fichier → Ajouter au Dock.',
    close: 'Fermer',
  },
  en: {
    install: 'Install app',
    installed: 'App installed',
    modalTitle: 'Install NABRA',
    modalSubtitle: 'Install the app on your device for quick native-like access.',
    iosTitle: 'On iPhone & iPad (Safari)',
    iosStep1: 'Tap the Share button in Safari’s toolbar.',
    iosStep2: 'Scroll down and select “Add to Home Screen”.',
    iosStep3: 'Tap “Add” in the top corner to confirm.',
    androidTitle: 'On Android (Chrome / Edge)',
    androidStep1: 'Open the browser menu (⋮) in the top corner.',
    androidStep2: 'Tap “Install app” or “Add to Home screen”.',
    desktopTitle: 'On Desktop (Chrome / Edge / Safari)',
    desktopStep1: 'In Chrome or Edge: click the install icon in the address bar or Menu ⋮ → Install NABRA.',
    desktopStep2: 'In Safari (macOS): choose File → Add to Dock.',
    close: 'Close',
  },
} as const;

let savedDeferredPrompt: BeforeInstallPromptEvent | null = null;

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(savedDeferredPrompt);
  const [isInstalled, setIsInstalled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  });
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      savedDeferredPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };
    const onAppInstalled = () => {
      savedDeferredPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
      setShowGuide(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  useEffect(() => {
    if (!showGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [showGuide]);

  const triggerInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        savedDeferredPrompt = null;
        setDeferredPrompt(null);
      }
      return;
    }
    setShowGuide(true);
  };

  return { isInstalled, canPromptNatively: Boolean(deferredPrompt), showGuide, setShowGuide, triggerInstall };
}

export function InstallAppButton({ variant = 'sidebar' }: { variant?: 'sidebar' | 'compact' | 'button' }) {
  const { locale, dark, isRtl } = useTranslation();
  const { isInstalled, showGuide, setShowGuide, triggerInstall } = usePwaInstall();
  const copy = labels[locale];

  if (isInstalled && variant !== 'button') {
    return null;
  }

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={() => void triggerInstall()}
          aria-label={copy.install}
          title={copy.install}
          className={`w-[38px] h-[38px] sm:w-[42px] sm:h-[42px] shrink-0 rounded-[11px] border flex items-center justify-center cursor-pointer transition-transform active:scale-[0.985] ${
            dark ? 'bg-[#202D42] border-[#35445A] hover:bg-[#273852]' : 'bg-white/80 border-white/92 hover:bg-white'
          }`}
        >
          <Icon name="download-outline" size={20} color={dark ? '#60A5FA' : '#0037B0'} />
        </button>
      ) : variant === 'button' ? (
        <button
          type="button"
          disabled={isInstalled}
          onClick={() => void triggerInstall()}
          className={`max-w-full min-w-0 min-h-[42px] px-4 py-[9px] rounded-[12px] inline-flex flex-row items-center justify-center gap-2 border transition-all ${
            isInstalled
              ? dark
                ? 'opacity-75 cursor-default bg-[#133838] border-[#2DD4BF]/30 text-[#5EEAD4]'
                : 'opacity-60 cursor-default bg-[#CCFBF1] border-[#0F766E]/30 text-[#115E59]'
              : dark
                ? 'bg-[#1D2D45] border-[#35445A] text-[#93C5FD] cursor-pointer hover:bg-[#243754]'
                : 'bg-[#E7F2FF] border-[#B8CDF5] text-[#0037B0] cursor-pointer hover:bg-[#DCEBFF]'
          }`}
        >
          <Icon
            name={isInstalled ? 'check-circle-outline' : 'download-outline'}
            size={18}
            color={isInstalled ? (dark ? '#2DD4BF' : '#0F766E') : dark ? '#93C5FD' : '#0037B0'}
          />
          <span className="font-semibold text-[12px] leading-[18px]">
            {isInstalled ? copy.installed : copy.install}
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void triggerInstall()}
          className={`w-full min-h-[42px] px-3 py-2 rounded-[12px] border flex flex-row items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.985] ${
            dark
              ? 'bg-[#1D2D45] border-[#35445A] text-[#93C5FD] hover:bg-[#253854]'
              : 'bg-[#E7F2FF] border-[#CFDCFA] text-[#0037B0] hover:bg-[#DCEBFF]'
          }`}
        >
          <Icon name="download-outline" size={18} color={dark ? '#93C5FD' : '#0037B0'} />
          <span className="font-semibold text-[12px] leading-[18px]">{copy.install}</span>
        </button>
      )}

      {showGuide && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-xs" onClick={() => setShowGuide(false)} />
          <div
            dir={isRtl ? 'rtl' : 'ltr'}
            role="dialog"
            aria-modal="true"
            className={`relative z-10 w-full max-w-[460px] rounded-[22px] border p-5 flex flex-col gap-4 shadow-[0_18px_40px_rgba(15,23,42,0.22)] ${
              dark ? 'bg-[#172235] border-[#35445A] text-[#E2E8F0]' : 'bg-white border-white/95 text-[#161C22]'
            }`}
          >
            <div className="flex flex-row items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h3 className={`font-bold text-[17px] leading-[24px] m-0 ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>
                  {copy.modalTitle}
                </h3>
                <p className={`text-[12px] leading-[19px] m-0 ${dark ? 'text-[#CBD5E1]' : 'text-[#5D6779]'}`}>
                  {copy.modalSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label={copy.close}
                className={`w-9 h-9 rounded-[11px] flex items-center justify-center shrink-0 cursor-pointer ${
                  dark ? 'bg-[#202D42]' : 'bg-[#EEF4FD]'
                }`}
              >
                <Icon name="close" size={19} color={dark ? '#F1F5F9' : '#0F172A'} />
              </button>
            </div>

            <div className="flex flex-col gap-3">
              <PlatformBox title={copy.iosTitle} steps={[copy.iosStep1, copy.iosStep2, copy.iosStep3]} dark={dark} icon="export-variant" />
              <PlatformBox title={copy.androidTitle} steps={[copy.androidStep1, copy.androidStep2]} dark={dark} icon="download-outline" />
              <PlatformBox title={copy.desktopTitle} steps={[copy.desktopStep1, copy.desktopStep2]} dark={dark} icon="download-outline" />
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[42px] rounded-[12px] bg-[#0037B0] text-white font-semibold text-[13px] cursor-pointer hover:opacity-95"
            >
              {copy.close}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function PlatformBox({
  title,
  steps,
  dark,
  icon,
}: {
  title: string;
  steps: string[];
  dark: boolean;
  icon: 'export-variant' | 'download-outline';
}) {
  return (
    <div
      className={`p-3 rounded-[14px] border flex flex-col gap-[6px] ${
        dark ? 'bg-[#202D42]/80 border-[#35445A]' : 'bg-[#EEF4FD]/75 border-[#CFDCFA]/70'
      }`}
    >
      <div className="flex flex-row items-center gap-2">
        <Icon name={icon} size={16} color={dark ? '#60A5FA' : '#0037B0'} />
        <span className={`font-semibold text-[12px] ${dark ? 'text-[#F1F5F9]' : 'text-[#0F172A]'}`}>{title}</span>
      </div>
      <ol className={`m-0 ps-4 flex flex-col gap-1 text-[11px] leading-[18px] ${dark ? 'text-[#CBD5E1]' : 'text-[#434655]'}`}>
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </div>
  );
}
