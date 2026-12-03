import { useEffect, useRef, type PropsWithChildren } from 'react';
import { useLocation } from 'react-router-dom';
import {
  animateInputFocus,
  animatePageEnter,
  animateTypewriterClip,
  animateTypingPulse,
  animateWordsReveal,
  splitWordsSafely,
} from '../motion/gsapMotion';
import { useTranslation } from './LocaleHelpers';

/**
 * Animates page transitions across React Router route changes without
 * leaving residual CSS transform stacking contexts on the wrapper.
 */
export function RouteTransitionContainer({ children }: PropsWithChildren) {
  const { pathname } = useLocation();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return animatePageEnter(containerRef.current);
  }, [pathname]);

  return (
    <div ref={containerRef} className="w-full min-h-screen min-w-0">
      {children}
    </div>
  );
}

/**
 * Global GSAP micro-animations for text typing and focus across all inputs
 * and textareas in the app (including FormTextField, search bars, and auth).
 */
export function GlobalTypingMotion() {
  useEffect(() => {
    const onInput = (event: Event) => {
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement
      ) {
        if (target.type === 'checkbox' || target.type === 'radio' || target.type === 'file') {
          return;
        }
        animateTypingPulse(target);
      }
    };

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement
      ) {
        if (target.type === 'checkbox' || target.type === 'radio' || target.type === 'file') {
          return;
        }
        animateInputFocus(target);
      }
    };

    document.addEventListener('input', onInput, { passive: true });
    document.addEventListener('focusin', onFocusIn, { passive: true });
    return () => {
      document.removeEventListener('input', onInput);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, []);

  return null;
}

/**
 * RTL-safe GSAP text animation for headings and subtitles.
 * - 'typewriter': reveals text smoothly along reading direction without breaking Arabic letters
 * - 'words': staggers word-by-word entrance
 */
export function AnimatedText({
  text,
  as = 'span',
  mode = 'words',
  className = '',
  delay = 0,
  triggerKey,
}: {
  text: string;
  as?: 'h1' | 'h2' | 'p' | 'span';
  mode?: 'words' | 'typewriter';
  className?: string;
  delay?: number;
  triggerKey?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const { isRtl, locale } = useTranslation();
  const words = mode === 'words' ? splitWordsSafely(text) : [];

  useEffect(() => {
    if (mode === 'typewriter') {
      return animateTypewriterClip(ref.current, { isRtl, delay });
    }
    return animateWordsReveal(ref.current, { delay });
  }, [delay, isRtl, locale, mode, text, triggerKey]);

  const Tag = as;

  if (mode === 'typewriter') {
    return (
      <Tag
        ref={(node: HTMLElement | null) => {
          ref.current = node;
        }}
        className={className}
      >
        {text}
      </Tag>
    );
  }

  return (
    <Tag
      ref={(node: HTMLElement | null) => {
        ref.current = node;
      }}
      className={className}
    >
      {words.map((word, index) => (
        <span key={`${index}-${word}`}>
          <span data-gsap-word className="inline-block">
            {word}
          </span>
          {index < words.length - 1 ? ' ' : ''}
        </span>
      ))}
    </Tag>
  );
}
