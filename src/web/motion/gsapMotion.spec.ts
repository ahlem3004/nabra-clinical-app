import { describe, expect, it } from 'vitest';
import {
  animatePageEnter,
  animateWordsReveal,
  initialClipPath,
  splitWordsSafely,
} from './gsapMotion';

describe('gsapMotion (RTL-safe utilities)', () => {
  it('splits words by whitespace without breaking Arabic ligatures', () => {
    expect(splitWordsSafely('مرحباً   بعودتك في نبرة')).toEqual([
      'مرحباً',
      'بعودتك',
      'في',
      'نبرة',
    ]);
    expect(splitWordsSafely('   ')).toEqual([]);
  });

  it('uses direction-aware clipPath for RTL vs LTR typewriter reveals', () => {
    expect(initialClipPath(true)).toBe('inset(0 0 0 100%)');
    expect(initialClipPath(false)).toBe('inset(0 100% 0 0)');
  });

  it('no-ops safely when target elements are null (SSR/test safety)', () => {
    const cleanupPage = animatePageEnter(null);
    const cleanupWords = animateWordsReveal(null);
    expect(() => cleanupPage()).not.toThrow();
    expect(() => cleanupWords()).not.toThrow();
  });
});
