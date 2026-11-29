import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      // Theme tokens as real Tailwind colours so opacity modifiers (border-theme-primary/30) generate CSS.
      borderColor: {
        DEFAULT: 'color-mix(in srgb, var(--primary) 12%, transparent)',
        // borders read heavier than fills, so /30 maps to ~12% for a hairline look
        'theme-primary': 'color-mix(in srgb, var(--primary) calc(<alpha-value> * 40%), transparent)',
      },
      colors: {
        theme: {
          bg: 'color-mix(in srgb, var(--bg) calc(<alpha-value> * 100%), transparent)',
          primary: 'color-mix(in srgb, var(--primary) calc(<alpha-value> * 100%), transparent)',
          secondary: 'color-mix(in srgb, var(--secondary) calc(<alpha-value> * 100%), transparent)',
          accent: 'color-mix(in srgb, var(--accent) calc(<alpha-value> * 100%), transparent)',
          dim: 'color-mix(in srgb, var(--dim) calc(<alpha-value> * 100%), transparent)',
          text: 'color-mix(in srgb, var(--text) calc(<alpha-value> * 100%), transparent)',
          brand: 'color-mix(in srgb, var(--brand) calc(<alpha-value> * 100%), transparent)',
        },
        // Matrix theme
        matrix: {
          bg: '#000000',
          primary: '#30d158',
          secondary: '#8e8e93',
          accent: '#26262a',
          text: '#f5f5f7',
          dim: '#161618',
        },
        // Hacker theme
        hacker: {
          bg: '#0a0e14',
          primary: '#ff3e3e',
          secondary: '#ff8c00',
          accent: '#ffcc00',
          text: '#e6e6e6',
          dim: '#1a1f29',
        },
        // Glyph theme
        glyph: {
          bg: '#1a1a2e',
          primary: '#e94560',
          secondary: '#0f3460',
          accent: '#16213e',
          text: '#eaeaea',
          dim: '#0f0f1a',
        },
        // Minimal theme
        minimal: {
          bg: '#fafafa',
          primary: '#171717',
          secondary: '#737373',
          accent: '#e5e5e5',
          text: '#171717',
          dim: '#f5f5f5',
        },
      },
      borderRadius: {
        lg: '0.75rem',
        xl: '1rem',
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', 'SF Pro Text', 'Inter', 'Segoe UI', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'Monaco', 'Consolas', 'monospace'],
        terminal: ['VT323', 'monospace'],
        glitch: ['Share Tech Mono', 'monospace'],
      },
      animation: {
        'matrix-rain': 'matrix-rain 20s linear infinite',
        'glitch': 'glitch 1s linear infinite',
        'pulse-glow': 'pulse-glow 2s ease-in-out infinite',
        'typing': 'typing 3.5s steps(40, end)',
        'blink': 'blink 1s step-end infinite',
        'scanline': 'scanline 8s linear infinite',
        'flicker': 'flicker 0.15s infinite',
      },
      keyframes: {
        'matrix-rain': {
          '0%': { transform: 'translateY(-100%)' },
          '100%': { transform: 'translateY(100%)' },
        },
        'glitch': {
          '0%, 100%': { transform: 'translate(0)' },
          '20%': { transform: 'translate(-2px, 2px)' },
          '40%': { transform: 'translate(-2px, -2px)' },
          '60%': { transform: 'translate(2px, 2px)' },
          '80%': { transform: 'translate(2px, -2px)' },
        },
        'pulse-glow': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '1' },
        },
        'typing': {
          'from': { width: '0' },
          'to': { width: '100%' },
        },
        'blink': {
          '0%, 100%': { borderColor: 'transparent' },
          '50%': { borderColor: 'currentColor' },
        },
        'scanline': {
          '0%': { transform: 'translateY(-100%)' },
          '100%': { transform: 'translateY(100vh)' },
        },
        'flicker': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.8' },
        },
      },
    },
  },
  plugins: [],
}

export default config
