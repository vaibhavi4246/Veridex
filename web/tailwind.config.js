/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        glass: 'rgba(255,255,255,0.08)',
        glassBorder: 'rgba(255,255,255,0.18)',
        accent: '#6366f1',
        accentLight: '#818cf8',
        tier5: '#10b981',
        tier4: '#3b82f6',
        tier3: '#f59e0b',
        tier2: '#f97316',
        tier1: '#ef4444',
        tier0: '#6b7280',
      },
      backdropBlur: { glass: '16px' },
      boxShadow: {
        glass: '0 8px 32px 0 rgba(31,38,135,0.37)',
        glassHover: '0 8px 32px 0 rgba(99,102,241,0.3)',
      },
    },
  },
  plugins: [],
}
