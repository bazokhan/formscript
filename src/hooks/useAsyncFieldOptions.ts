import { useEffect, useState } from 'react';
import type { AsyncConfig, FieldConfiguration, FieldOption } from '../types/form';
import { fetchOptionsFromAsyncConfig } from '../services/asyncOptions';

function stableAsyncKey(options: FieldConfiguration['options']): string | null {
  if (!options || Array.isArray(options)) return null;
  try {
    return JSON.stringify(options as AsyncConfig);
  } catch {
    return null;
  }
}

/**
 * Resolves field.options: static array immediately, or fetches when options is an AsyncConfig.
 *
 * The fetch effect depends on a JSON string key, not the options object reference, so parent
 * re-renders that recreate the same config (e.g. context producing a new object each time)
 * do not refetch or toggle loading forever.
 */
export function useAsyncFieldOptions(options: FieldConfiguration['options']): {
  options: FieldOption[];
  loading: boolean;
  error: string | null;
  isAsync: boolean;
} {
  const isArray = Array.isArray(options);
  const fetchKey = stableAsyncKey(options);

  const [asyncOpts, setAsyncOpts] = useState<FieldOption[]>([]);
  const [loading, setLoading] = useState(() => fetchKey !== null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (fetchKey === null) {
      setAsyncOpts([]);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setAsyncOpts([]);

    const config = JSON.parse(fetchKey) as AsyncConfig;
    fetchOptionsFromAsyncConfig(config)
      .then((opts) => {
        if (!cancelled) setAsyncOpts(opts);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message || 'Failed to load options (check network / CORS / URL).');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [fetchKey]);

  const resolved = (isArray ? options : asyncOpts) as FieldOption[];
  return {
    options: resolved,
    loading: fetchKey !== null && loading,
    error,
    isAsync: fetchKey !== null,
  };
}
