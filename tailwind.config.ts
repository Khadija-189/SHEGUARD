import type { Config } from 'tailwindcss';
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        plum: { 50: '#faf5fb', 100: '#f1e4f4', 700: '#5b2262', 800: '#4a1a52', 900: '#3b1342' },
        brand: { 500: '#8e44ad', 600: '#7b3a99', 700: '#6a3185' },
        lavender: { 50: '#f7f3fc', 100: '#ede4f8', 200: '#dccdf1' },
        accent: { 500: '#d6307f', 600: '#be2670', 700: '#a11e5e' },
      },
      borderRadius: { card: '1rem' },
      boxShadow: { card: '0 2px 10px rgba(74, 26, 82, 0.08)' },
    },
  },
  plugins: [],
} satisfies Config;
