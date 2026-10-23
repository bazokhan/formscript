import React, { createContext, useContext, useEffect, useState } from 'react';
import { Theme, getSystemTheme, getTheme, setTheme as setThemeUtil } from '../lib/utils';

interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<Theme>('system');

  useEffect(() => {
    // Initialize theme from localStorage or system preference
    const savedTheme = getTheme();
    setThemeState(savedTheme);
    
    // Apply the theme
    if (savedTheme === 'system') {
      const systemTheme = getSystemTheme();
      document.documentElement.classList.add(systemTheme);
    } else {
      document.documentElement.classList.add(savedTheme);
    }

    // Listen for system theme changes
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      if (getTheme() === 'system') {
        document.documentElement.classList.remove('light', 'dark');
        document.documentElement.classList.add(getSystemTheme());
      }
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const setTheme = (newTheme: Theme) => {
    setThemeState(newTheme);
    setThemeUtil(newTheme);
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}; 