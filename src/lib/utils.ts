import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Theme utilities
export type Theme = 'dark' | 'light' | 'system';

export function getSystemTheme(): Theme {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function getTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  return (localStorage.getItem('theme') as Theme) || 'system';
}

export function setTheme(theme: Theme): void {
  const root = window.document.documentElement;
  
  // Remove the classes
  root.classList.remove('light', 'dark');
  
  // Add the appropriate class based on the theme
  if (theme === 'system') {
    const systemTheme = getSystemTheme();
    root.classList.add(systemTheme);
    localStorage.setItem('theme', 'system');
  } else {
    root.classList.add(theme);
    localStorage.setItem('theme', theme);
  }
} 