import type { Config } from 'tailwindcss';
export default {
  darkMode: ['selector', '[data-theme="dark"]'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: 'var(--color-brand-50)',
          600: 'var(--color-brand-600)',
          700: 'var(--color-brand-700)',
          800: 'var(--color-brand-800)',
          900: 'var(--color-brand-900)',
        },
        gold: { 500: 'var(--color-gold-500)', 600: 'var(--color-gold-600)' },
        blush: { 100: 'var(--color-blush-100)' },
        ivory: { 50: 'var(--color-ivory-50)' },
      },
      fontFamily: {
        sans: ['var(--font-sans)'],
        display: ['var(--font-display)'],
      },
      borderRadius: { card: 'var(--radius-card)' },
      boxShadow: { card: 'var(--shadow-card)', lift: 'var(--shadow-lift)' },
    },
  },
  plugins: [],
} satisfies Config;
