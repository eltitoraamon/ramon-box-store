/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: 'var(--color-brand)',
          hover: 'var(--color-brand-hover)',
          soft: 'var(--color-brand-soft)',
        },
        danger: {
          DEFAULT: 'var(--color-danger)',
          soft: 'var(--color-danger-soft)',
        },
        success: {
          DEFAULT: 'var(--color-success)',
          soft: 'var(--color-success-soft)',
        },
        warning: {
          DEFAULT: 'var(--color-warning)',
          soft: 'var(--color-warning-soft)',
        },
        canvas: 'var(--color-canvas)',
        surface: 'var(--color-surface)',
        elevated: 'var(--color-elevated)',
        ink: {
          primary: 'var(--color-text-primary)',
          secondary: 'var(--color-text-secondary)',
        },
      },
      fontFamily: {
        sans: ['var(--font-sans)'],
      },
      borderRadius: {
        outer: 'var(--radius-outer)',
        inner: 'var(--radius-inner)',
        'outer-compact': 'var(--radius-outer-compact)',
        'inner-compact': 'var(--radius-inner-compact)',
      },
      borderColor: {
        rest: 'var(--border-color-rest)',
        focus: 'var(--border-color-focus)',
      },
      spacing: {
        card: 'var(--padding-card)',
        'card-compact': 'var(--padding-card-compact)',
        'touch-min': 'var(--touch-target-min)',
        'touch-primary': 'var(--touch-target-primary)',
      },
      transitionTimingFunction: {
        standard: 'var(--ease-standard)',
        'out-expo': 'var(--ease-out-expo)',
        spring: 'var(--ease-spring)',
      },
      transitionDuration: {
        fast: 'var(--duration-fast)',
        normal: 'var(--duration-normal)',
        slow: 'var(--duration-slow)',
      },
    },
  },
  plugins: [],
};
