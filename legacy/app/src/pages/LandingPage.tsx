import React from 'react';
import { Link } from 'react-router-dom';
import { OnboardingBanner } from '../components/OnboardingBanner';
import { Button } from '../components/ui/button';
import { 
  FileJson, 
  Layers, 
  Sliders, 
  Code, 
  Workflow, 
  Palette, 
  Search 
} from 'lucide-react';

export const LandingPage: React.FC = () => {
  return (
    <div className="rounded-2xl border border-border/80 bg-card px-4 py-12 shadow-sm sm:px-6 lg:px-8">
      <OnboardingBanner />
      {/* Hero Section */}
      <div className="relative mb-16 overflow-hidden rounded-2xl border border-primary/15 bg-gradient-to-br from-primary/[0.08] via-transparent to-violet-500/[0.06] px-4 py-12 sm:px-8 sm:py-14">
        <div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-[1fr_1.05fr] lg:gap-12">
          <div className="text-center lg:text-left">
            <img
              src="/formscript-icon.svg"
              alt=""
              width={80}
              height={80}
              decoding="async"
              className="mx-auto mb-6 h-20 w-20 rounded-2xl shadow-lg shadow-primary/20 ring-1 ring-border/50 dark:shadow-teal-500/15 lg:mx-0"
            />
            <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl md:text-6xl">
              <span className="block">FormScript</span>
              <span className="mt-2 block bg-gradient-to-r from-primary to-violet-500 bg-clip-text text-transparent dark:from-primary dark:to-violet-400">
                Build complex forms with ease
              </span>
            </h1>
            <p className="mx-auto mt-6 max-w-lg text-lg text-muted-foreground sm:text-xl lg:mx-0">
              Versioned JSON, a live preview, and an editor that puts structure first—so you spend time on the form, not the chrome.
            </p>
            <div className="mt-10 flex flex-wrap justify-center gap-3 lg:justify-start">
              <Button asChild size="lg" className="gap-2 shadow-md shadow-primary/20">
                <Link to="/forms">
                  <FileJson className="h-4 w-4" aria-hidden />
                  Open forms
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="gap-2">
                <Link to="/preview">
                  <Palette className="h-4 w-4" aria-hidden />
                  Try preview
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="gap-2">
                <Link to="/embed/renderers">
                  <Code className="h-4 w-4" aria-hidden />
                  Embed source
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="gap-2">
                <Link to="/docs">
                  <Search className="h-4 w-4" aria-hidden />
                  Docs
                </Link>
              </Button>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-md lg:max-w-none">
            <img
              src="/hero-illustration.svg"
              alt=""
              className="w-full drop-shadow-lg dark:opacity-95"
              width={480}
              height={320}
              loading="eager"
            />
          </div>
        </div>
      </div>

      {/* Features Section */}
      <div className="py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="lg:text-center">
            <h2 className="text-base text-primary font-semibold tracking-wide uppercase">Features</h2>
            <p className="mt-2 text-3xl leading-8 font-extrabold tracking-tight sm:text-4xl">
              Everything you need to build complex forms
            </p>
            <p className="mt-4 max-w-2xl text-xl text-muted-foreground lg:mx-auto">
              FormScript gives you a full toolkit to create, configure, and preview dynamic forms with complex conditions and validations.
            </p>
          </div>

          <div className="mt-10">
            <div className="space-y-10 md:space-y-0 md:grid md:grid-cols-2 md:gap-x-8 md:gap-y-10">
              <div className="relative">
                <div className="absolute flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm ring-1 ring-primary/20">
                  <Layers className="h-6 w-6" />
                </div>
                <div className="ml-16">
                  <h3 className="text-lg font-medium">Field Types Management</h3>
                  <p className="mt-2 text-base text-muted-foreground">
                    Define and manage various field types with different properties and behaviors.
                  </p>
                </div>
              </div>

              <div className="relative">
                <div className="absolute flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm ring-1 ring-primary/20">
                  <Sliders className="h-6 w-6" />
                </div>
                <div className="ml-16">
                  <h3 className="text-lg font-medium">Conditional Logic</h3>
                  <p className="mt-2 text-base text-muted-foreground">
                    Create forms with conditional visibility, validation, and behavior based on field values or props.
                  </p>
                </div>
              </div>

              <div className="relative">
                <div className="absolute flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm ring-1 ring-primary/20">
                  <FileJson className="h-6 w-6" />
                </div>
                <div className="ml-16">
                  <h3 className="text-lg font-medium">JSON Configuration</h3>
                  <p className="mt-2 text-base text-muted-foreground">
                    Generate JSON configurations that can be used by your application to render forms.
                  </p>
                </div>
              </div>

              <div className="relative">
                <div className="absolute flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm ring-1 ring-primary/20">
                  <Code className="h-6 w-6" />
                </div>
                <div className="ml-16">
                  <h3 className="text-lg font-medium">Multiple Form Libraries</h3>
                  <p className="mt-2 text-base text-muted-foreground">
                    Preview forms using different form libraries like Formik, React Hook Form, or vanilla JavaScript.
                  </p>
                </div>
              </div>

              <div className="relative">
                <div className="absolute flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm ring-1 ring-primary/20">
                  <Workflow className="h-6 w-6" />
                </div>
                <div className="ml-16">
                  <h3 className="text-lg font-medium">Asynchronous Data</h3>
                  <p className="mt-2 text-base text-muted-foreground">
                    Support for asynchronous data loading for field options and other configurations.
                  </p>
                </div>
              </div>

              <div className="relative">
                <div className="absolute flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm ring-1 ring-primary/20">
                  <Palette className="h-6 w-6" />
                </div>
                <div className="ml-16">
                  <h3 className="text-lg font-medium">Dark Mode</h3>
                  <p className="mt-2 text-base text-muted-foreground">
                    Switch between light and dark modes for a comfortable editing experience.
                  </p>
                </div>
              </div>

              <div className="relative">
                <div className="absolute flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm ring-1 ring-primary/20">
                  <Search className="h-6 w-6" />
                </div>
                <div className="ml-16">
                  <h3 className="text-lg font-medium">Comprehensive Documentation</h3>
                  <p className="mt-2 text-base text-muted-foreground">
                    Detailed documentation with global search for easy access to information.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* CTA Section */}
      <div className="mt-16 rounded-2xl border border-primary/20 bg-primary/[0.06] px-6 py-12 dark:bg-primary/10">
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="text-3xl font-extrabold tracking-tight">Ready to build your forms?</h2>
          <p className="mt-4 text-lg text-muted-foreground">
            Open the library, create or import a form, then edit JSON or use the visual editor.
          </p>
          <div className="mt-8">
            <Button asChild size="lg" className="gap-2">
              <Link to="/forms">
                <Layers className="h-4 w-4" aria-hidden />
                Start building
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}; 