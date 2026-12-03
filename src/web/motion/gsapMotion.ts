import gsap from 'gsap';

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Splits text by whitespace ONLY so Arabic cursive letters stay connected
 * within each word (never split Arabic into individual char spans).
 */
export function splitWordsSafely(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  return trimmed.split(/\s+/);
}

export function initialClipPath(isRtl: boolean): string {
  return isRtl ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)';
}

export function animatePageEnter(container: HTMLElement | null): () => void {
  if (!container || prefersReducedMotion()) return () => {};

  const ctx = gsap.context(() => {
    gsap.fromTo(
      container,
      { opacity: 0, y: 12 },
      {
        opacity: 1,
        y: 0,
        duration: 0.34,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      },
    );

    const staggerTargets = container.querySelectorAll('[data-gsap-stagger]');
    if (staggerTargets.length > 0) {
      gsap.fromTo(
        Array.from(staggerTargets).slice(0, 12),
        { opacity: 0, y: 10 },
        {
          opacity: 1,
          y: 0,
          duration: 0.32,
          stagger: 0.04,
          delay: 0.04,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        },
      );
    }
  }, container);

  return () => ctx.revert();
}

export function animateTypewriterClip(
  element: HTMLElement | null,
  options: { isRtl: boolean; delay?: number; duration?: number },
): () => void {
  if (!element || prefersReducedMotion()) return () => {};

  const ctx = gsap.context(() => {
    gsap.fromTo(
      element,
      {
        clipPath: initialClipPath(options.isRtl),
        opacity: 0.35,
      },
      {
        clipPath: 'inset(0 0% 0 0%)',
        opacity: 1,
        duration: options.duration ?? 0.45,
        delay: options.delay ?? 0,
        ease: 'power2.out',
        clearProps: 'clipPath,opacity',
      },
    );
  }, element);

  return () => ctx.revert();
}

export function animateWordsReveal(
  container: HTMLElement | null,
  options: { delay?: number; stagger?: number } = {},
): () => void {
  if (!container || prefersReducedMotion()) return () => {};

  const words = container.querySelectorAll('[data-gsap-word]');
  if (words.length === 0) return () => {};

  const ctx = gsap.context(() => {
    gsap.fromTo(
      words,
      { opacity: 0, y: 6 },
      {
        opacity: 1,
        y: 0,
        duration: 0.28,
        stagger: options.stagger ?? 0.032,
        delay: options.delay ?? 0.04,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      },
    );
  }, container);

  return () => ctx.revert();
}

export function animateTypingPulse(element: HTMLElement | null): void {
  if (!element || prefersReducedMotion()) return;
  gsap.fromTo(
    element,
    { scale: 0.996 },
    {
      scale: 1,
      duration: 0.16,
      ease: 'power2.out',
      overwrite: 'auto',
      clearProps: 'transform',
    },
  );
}

export function animateInputFocus(element: HTMLElement | null): void {
  if (!element || prefersReducedMotion()) return;
  gsap.fromTo(
    element,
    { y: 1, scale: 0.996 },
    {
      y: 0,
      scale: 1,
      duration: 0.22,
      ease: 'power2.out',
      overwrite: 'auto',
      clearProps: 'transform',
    },
  );
}
