import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        cream: {
          50: "#FDFBF7",
          100: "#FAF7F2",
          200: "#F2ECE1",
        },
        sage: {
          50: "#EEF5F1",
          100: "#D5E6DC",
          600: "#2B654C",
          700: "#1F4D3A",
          800: "#16382A",
          900: "#0E251C",
        },
        coral: {
          400: "#EB826A",
          500: "#E06D53",
          600: "#C9573D",
        },
      },
      fontFamily: {
        sans: [
          "Inter",
          "PingFang SC",
          "Microsoft YaHei",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
      },
      boxShadow: {
        soft: "0 10px 30px -12px rgba(22, 56, 42, 0.12)",
        card: "0 2px 10px -2px rgba(22, 56, 42, 0.06)",
      },
    },
  },
  plugins: [],
};

export default config;
