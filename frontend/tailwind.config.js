/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Graphite ramp: page → panel → raised → control
        ink: {
          950: '#0E1013',
          900: '#121418',
          850: '#16191E',
          800: '#1C2026',
          750: '#22272E',
          700: '#2A3039',
          600: '#363D48',
        },
        fg: {
          DEFAULT: '#E7E9EC',
          2: '#A3A9B3',
          3: '#717884',
        },
        brass: {
          DEFAULT: '#D6A54A',
          soft: '#E2BC74',
          deep: '#8A6A2C',
        },
        up: '#3DB88B',
        down: '#E5636B',
      },
      borderColor: {
        line: 'rgba(231, 233, 236, 0.08)',
        'line-strong': 'rgba(231, 233, 236, 0.14)',
      },
      fontFamily: {
        sans: ['"Hanken Grotesk"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      fontSize: {
        '2xs': ['11px', '16px'],
        xs: ['12px', '16px'],
        sm: ['13px', '20px'],
        base: ['14px', '22px'],
        md: ['16px', '24px'],
        lg: ['18px', '26px'],
        xl: ['22px', '28px'],
        '2xl': ['28px', '34px'],
        '3xl': ['36px', '40px'],
        '4xl': ['48px', '52px'],
      },
      borderRadius: {
        ctl: '8px',
        panel: '14px',
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      },
    },
  },
  plugins: [],
}
