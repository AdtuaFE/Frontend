import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        sans: ["Instrument Sans", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      // Adtua Design System tokens (tokens.json v5), under a `ds-` prefix so they only add
      // names and never change an existing class. Colors read as text-ds-text-primary,
      // bg-ds-surface-subtle, border-ds-border-default and so on.
      fontSize: {
        "ds-stat-xl": ["44px", { lineHeight: "52px", fontWeight: "600", letterSpacing: "-0.02em" }],
        "ds-stat-lg": ["32px", { lineHeight: "40px", fontWeight: "600", letterSpacing: "-0.02em" }],
        "ds-heading-lg": ["24px", { lineHeight: "32px", fontWeight: "600", letterSpacing: "-0.01em" }],
        "ds-heading-md": ["20px", { lineHeight: "28px", fontWeight: "600", letterSpacing: "-0.01em" }],
        "ds-heading-sm": ["16px", { lineHeight: "24px", fontWeight: "600" }],
        "ds-body-lg": ["16px", { lineHeight: "24px", fontWeight: "400" }],
        "ds-body-md": ["14px", { lineHeight: "20px", fontWeight: "400" }],
        "ds-label-md": ["14px", { lineHeight: "20px", fontWeight: "500" }],
        "ds-body-sm": ["12px", { lineHeight: "16px", fontWeight: "400" }],
        "ds-label-sm": ["12px", { lineHeight: "16px", fontWeight: "500" }],
        "ds-caption": ["12px", { lineHeight: "16px", fontWeight: "500" }],
      },
      boxShadow: {
        "ds-media": "0 1px 3px rgba(26,29,37,0.16)",
        "ds-popover": "0 8px 24px rgba(26,29,37,0.16)",
        "ds-toast": "0 8px 24px rgba(26,29,37,0.24)",
      },
      colors: {
        ds: {
          "text-primary": "#1A1D25",
          "text-secondary": "#4A4D56",
          "text-tertiary": "#656972",
          "text-disabled": "#8F929D",
          "icon-subtle": "#7D808A",
          "text-inverse": "#FFFFFF",
          "text-brand": "#3A47C2",
          "text-link": "#3A47C2",
          "text-link-hover": "#2E399F",
          "text-success": "#016D36",
          "text-warning": "#7C5003",
          "text-danger": "#AA0F16",
          "surface-page": "#FFFFFF",
          "surface-subtle": "#F8FAFF",
          "surface-muted": "#F1F2F7",
          "surface-brand-subtle": "#F2F5FF",
          "surface-brand-muted": "#E3EAFE",
          "surface-success": "#EDFAF0",
          "surface-warning": "#FEF4E8",
          "surface-danger": "#FEF3F1",
          "border-subtle": "#F1F2F7",
          "border-default": "#E3E5EA",
          "border-strong": "#D2D4D9",
          "border-input": "#8F929D",
          "border-focus": "#3A47C2",
          "border-brand": "#CAD6FE",
          "border-danger": "#C92324",
          "action-primary": "#3A47C2",
          "action-primary-hover": "#2E399F",
          "action-primary-pressed": "#232C7B",
          "action-primary-disabled": "#CAD6FE",
          overlay: "rgba(26,29,37,0.4)",
          "budget-spent": "#232C7B",
          "budget-booked": "#3A47C2",
          "budget-hold": "#CAD6FE",
          "budget-left": "#F1F2F7",
        },
        brand: {
          DEFAULT: "#3a47c2",
          hover: "#2f3a9e",
          subtle: "#f2f5ff",
        },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        "ds-sm": "4px",
        "ds-md": "8px",
        "ds-lg": "12px",
        "ds-xl": "16px",
        "ds-full": "999px",
      },
      keyframes: {
        "accordion-down": {
          from: {
            height: "0",
          },
          to: {
            height: "var(--radix-accordion-content-height)",
          },
        },
        "accordion-up": {
          from: {
            height: "var(--radix-accordion-content-height)",
          },
          to: {
            height: "0",
          },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config;
