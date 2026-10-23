import type { AsyncConfig, FieldOption } from '../types/form';

function getByPath(obj: unknown, path: string): unknown {
  if (!path.trim()) return obj;
  const parts = path.split('.').filter(Boolean);
  let cur: unknown = obj;
  for (const p of parts) {
    if (cur === null || cur === undefined) return undefined;
    if (typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

/**
 * Load dropdown options from an async config. May throw on network/CORS errors.
 */
export async function fetchOptionsFromAsyncConfig(config: AsyncConfig): Promise<FieldOption[]> {
  const { url, method, headers, body, responseMapping } = config;
  const res = await fetch(url, {
    method,
    headers: headers ?? { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${res.statusText}`);
  }
  const json: unknown = await res.json();
  const atPath = getByPath(json, responseMapping.path);
  const arr = Array.isArray(atPath) ? atPath : [];
  const vk = responseMapping.valueKey ?? 'value';
  const lk = responseMapping.labelKey ?? 'label';
  return arr.map((item) => {
    if (item && typeof item === 'object') {
      const o = item as Record<string, unknown>;
      return {
        label: String(o[lk] ?? o[vk] ?? ''),
        value: o[vk] as string | number | boolean,
      };
    }
    return { label: String(item), value: String(item) };
  });
}
