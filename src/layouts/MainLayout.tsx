import React from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  BookOpen,
  Code2,
  Eye,
  Home,
  LayoutGrid,
  LayoutList,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { FormBuilderProvider } from '../context/FormBuilderContext';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider } from '../context/ToastContext';
import { ThemeToggle } from '../components/ui/theme-toggle';
import { ToastViewport } from '../components/ui/toast-viewport';
import { cn } from '../lib/utils';

const navClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors',
    isActive
      ? 'bg-primary/12 text-foreground shadow-sm'
      : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
  );

export const MainLayout: React.FC = () => {
  return (
    <ThemeProvider>
      <ToastProvider>
        <FormBuilderProvider>
          <div className="flex min-h-screen flex-col bg-background text-foreground">
            <header className="sticky top-0 z-40 border-b border-border/80 bg-card/90 shadow-sm backdrop-blur-md supports-[backdrop-filter]:bg-card/75">
              <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="flex h-16 items-center justify-between gap-4">
                  <div className="flex min-w-0 flex-1 items-center gap-8">
                    <NavLink
                      to="/"
                      className="group flex shrink-0 items-center gap-2 font-semibold tracking-tight transition-colors hover:text-primary"
                      end
                    >
                      <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl bg-primary/10 ring-1 ring-primary/20">
                        <img
                          src="/formscript-mark.svg"
                          alt=""
                          width={28}
                          height={28}
                          className="h-7 w-7"
                          aria-hidden
                        />
                      </span>
                      <span className="hidden text-lg sm:inline">FormScript</span>
                    </NavLink>
                    <nav className="hidden flex-wrap items-center gap-0.5 md:flex lg:gap-1">
                      <NavLink to="/" end className={navClass}>
                        <Home className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                        Home
                      </NavLink>
                      <NavLink to="/forms" className={navClass}>
                        <LayoutList className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                        Forms
                      </NavLink>
                      <NavLink to="/preview" className={navClass}>
                        <Eye className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                        Preview
                      </NavLink>
                      <NavLink to="/embed/renderers" className={navClass}>
                        <Code2 className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                        Embed
                      </NavLink>
                      <NavLink to="/examples" className={navClass}>
                        <LayoutGrid className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                        Examples
                      </NavLink>
                      <NavLink to="/field-types" className={navClass}>
                        <Sparkles className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                        Field types
                      </NavLink>
                      <NavLink to="/props" className={navClass}>
                        <SlidersHorizontal className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                        Props
                      </NavLink>
                      <NavLink to="/docs" className={navClass}>
                        <BookOpen className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                        Docs
                      </NavLink>
                    </nav>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <ThemeToggle />
                  </div>
                </div>
                <nav className="flex flex-wrap gap-1 border-t border-border/60 py-2 md:hidden">
                  <NavLink to="/" end className={navClass}>
                    <Home className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                    Home
                  </NavLink>
                  <NavLink to="/forms" className={navClass}>
                    <LayoutList className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                    Forms
                  </NavLink>
                  <NavLink to="/preview" className={navClass}>
                    <Eye className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                    Preview
                  </NavLink>
                  <NavLink to="/embed/renderers" className={navClass}>
                    <Code2 className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                    Embed
                  </NavLink>
                  <NavLink to="/examples" className={navClass}>
                    <LayoutGrid className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                    Examples
                  </NavLink>
                  <NavLink to="/field-types" className={navClass}>
                    <Sparkles className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                    Types
                  </NavLink>
                  <NavLink to="/props" className={navClass}>
                    <SlidersHorizontal className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                    Props
                  </NavLink>
                  <NavLink to="/docs" className={navClass}>
                    <BookOpen className="h-4 w-4 shrink-0 opacity-80" aria-hidden />
                    Docs
                  </NavLink>
                </nav>
              </div>
            </header>

            <main className="flex-1 bg-muted/25">
              <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
                <Outlet />
              </div>
            </main>

            <footer className="border-t border-border/80 bg-card/50">
              <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
                <p className="text-center text-sm text-muted-foreground">
                  FormScript · versioned JSON for forms &amp; renderers · {new Date().getFullYear()}
                </p>
              </div>
            </footer>
          </div>
          <ToastViewport />
        </FormBuilderProvider>
      </ToastProvider>
    </ThemeProvider>
  );
};
