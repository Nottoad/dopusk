import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";

export type UiTheme = "light" | "dark";

interface ThemeContextValue {
  theme: UiTheme;
  setTheme: (theme: UiTheme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export interface ThemeProviderProps {
  defaultTheme?: UiTheme;
  theme?: UiTheme;
  onThemeChange?: (theme: UiTheme) => void;
  className?: string;
  children: ReactNode;
}

export function ThemeProvider({
  defaultTheme = "light",
  theme: controlledTheme,
  onThemeChange,
  className,
  children,
}: ThemeProviderProps) {
  const [uncontrolledTheme, setUncontrolledTheme] = useState<UiTheme>(defaultTheme);
  const theme = controlledTheme ?? uncontrolledTheme;

  const setTheme = useCallback(
    (next: UiTheme) => {
      if (controlledTheme === undefined) {
        setUncontrolledTheme(next);
      }
      onThemeChange?.(next);
    },
    [controlledTheme, onThemeChange],
  );

  const toggleTheme = useCallback(() => {
    setTheme(theme === "light" ? "dark" : "light");
  }, [setTheme, theme]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    root.classList.add("dk");
    root.classList.toggle("dark", theme === "dark");
  }, [theme]);

  const rootClasses = ["dk", theme === "dark" ? "dark" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      <div className={rootClasses} data-theme={theme}>
        {children}
      </div>
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return ctx;
}
