/**
 * Shared focus-visible ring for every interactive UI_Kit control.
 * gold-600 (#a86858) on white/ivory = 4.39:1 (>= 3:1 non-text requirement).
 *
 * Documented text/background contrast ratios (WCAG relative luminance):
 *  white on brand-700 (#682838)      10.77:1
 *  white on brand-800 (#580828)      14.19:1
 *  brand-700 on ivory-50 (#f8f8f0)   10.09:1
 *  brand-800 on blush-100 (#f3e3e6)  11.44:1
 *  brand-800 on ivory-50             13.29:1
 *  white on red-700 (#b91c1c)         6.47:1
 *  red-900 on red-100                 8.20:1
 *  green-900 on green-100             8.30:1
 *  amber-900 on amber-100             8.15:1
 * All text pairs are >= 4.5:1.
 */
export const focusRing =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-600';
