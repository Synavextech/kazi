/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        main: 'rgb(var(--bg-main-rgb) / <alpha-value>)',
        surface: 'rgb(var(--bg-surface-rgb) / <alpha-value>)',
        subtle: 'rgb(var(--border-subtle-rgb) / <alpha-value>)',
        primary: 'rgb(var(--text-primary-rgb) / <alpha-value>)',
        muted: 'rgb(var(--text-muted-rgb) / <alpha-value>)',
        teal: {
          DEFAULT: 'rgb(var(--accent-secondary-rgb) / <alpha-value>)',
          soft: 'rgb(var(--accent-secondary-soft-rgb) / <alpha-value>)'
        },
        coral: {
          DEFAULT: 'rgb(var(--accent-tertiary-rgb) / <alpha-value>)',
          soft: 'rgb(var(--accent-tertiary-soft-rgb) / <alpha-value>)'
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif']
      }
    }
  },
  plugins: []
};
