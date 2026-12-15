/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/webview/index.html', './src/webview/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        cs: {
          bg: 'var(--cs-bg)',
          surface: 'var(--cs-surface)',
          surfaceAlt: 'var(--cs-surface-alt)',
          border: 'var(--cs-border)',
          text: 'var(--cs-text)',
          muted: 'var(--cs-muted)',
          accent: 'var(--cs-accent)',
          accentText: 'var(--cs-accent-text)',
          input: 'var(--cs-input)',
          danger: 'var(--cs-danger)',
          warn: 'var(--cs-warn)',
          success: 'var(--cs-success)',
        },
      },
      fontFamily: {
        sans: ['var(--vscode-font-family)', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['var(--vscode-editor-font-family)', 'JetBrains Mono', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};
