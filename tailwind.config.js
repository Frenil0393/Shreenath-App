/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        ios: {
          blue: '#3684F6',
          green: '#32C748',
          red: '#FF3B30',
          orange: '#FF9500',
          yellow: '#FFCC00',
          gray: {
            50: '#F2F2F7',
            100: '#E5E5EA',
            200: '#D1D1D6',
            300: '#C7C7CC',
            400: '#AEAEB2',
            500: '#8E8E93',
            600: '#636366',
            700: '#48484A',
            800: '#3A3A3C',
            900: '#2C2C2E',
            950: '#1C1C1E'
          }
        }
      },
      fontFamily: {
        'sans': ['var(--apple-font)', '-apple-system', 'BlinkMacSystemFont', 'SF Pro Text', 'SF Pro Display', 'SF Pro', 'Helvetica Neue', 'Helvetica', 'Arial', 'sans-serif'],
        'sf': ['var(--apple-font)', '-apple-system', 'BlinkMacSystemFont', 'SF Pro Text', 'SF Pro Display', 'SF Pro', 'Helvetica Neue', 'Helvetica', 'Arial', 'sans-serif'],
      },
      borderRadius: {
        'ios': '10px',
        'ios-lg': '14px',
        'ios-xl': '20px',
      },
      boxShadow: {
        'ios': '0 1px 3px rgba(0, 0, 0, 0.1)',
        'ios-lg': '0 4px 16px rgba(0, 0, 0, 0.12)',
      }
    },
  },
  plugins: [],
}
