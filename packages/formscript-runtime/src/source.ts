import { diagnostic, type Diagnostic } from '@formscript/errors';
import { cacheDurationMs, type SourceDeclaration } from './declaration.js';
import { buildSourceRequest } from './request.js';
import type { SourceState, SourceStatus } from './status.js';
import { isSuccessStatus, type Clock, type Transport } from './transport.js';

export interface SourceFetchResult {
  readonly status: SourceStatus;
  readonly value?: unknown;
  readonly diagnostic?: Diagnostic;
}

export interface SourceResolverOptions {
  readonly transport: Transport;
  readonly clock: Clock;
  readonly sources: ReadonlyMap<string, SourceDeclaration>;
}

interface CacheEntry {
  readonly value: unknown;
  readonly expiresAt: number;
}

/** Resolves the sources of a document; nothing is fetched until a source is referenced (Spec-11.5). */
export class SourceResolver {
  private readonly states = new Map<string, SourceState>();
  private readonly inflight = new Map<string, Promise<SourceFetchResult>>();
  private readonly cache = new Map<string, CacheEntry>();

  constructor(private readonly options: SourceResolverOptions) {}

  /** The status of a source; `idle` until it is referenced (Spec-11.7). */
  status(name: string): SourceStatus {
    return this.states.get(name)?.status ?? 'idle';
  }

  /** The value a source last produced, if it has produced one. */
  value(name: string): unknown {
    return this.states.get(name)?.value;
  }

  /** References a source, fetching it when the cache does not hold it. */
  resolve(name: string): Promise<SourceFetchResult> {
    const source = this.options.sources.get(name);
    if (source === undefined) throw new Error(`unknown source '${name}'`);

    const now = this.options.clock.now();
    const cached = this.cache.get(name);
    if (cached !== undefined && cached.expiresAt > now) {
      return Promise.resolve({ status: 'success', value: cached.value });
    }

    const inflight = this.inflight.get(name);
    if (inflight !== undefined) return inflight;

    const promise = this.fetch(source);
    this.inflight.set(name, promise);
    return promise;
  }

  private async fetch(source: SourceDeclaration): Promise<SourceFetchResult> {
    this.states.set(source.name, { name: source.name, status: 'pending' });

    const built = buildSourceRequest(source);
    if (!built.ok) {
      const failure = diagnostic('E-EVAL-07', { message: built.message });
      this.states.set(source.name, { name: source.name, status: 'error', diagnostic: failure });
      this.inflight.delete(source.name);
      return { status: 'error', diagnostic: failure };
    }

    try {
      const response = await this.options.transport.send({
        method: built.request.method,
        url: built.request.url,
        headers: built.request.headers,
        body: built.request.body,
        timeout: built.request.timeout,
      });

      if (!isSuccessStatus(response.status)) {
        const failure = diagnostic('E-IO-01', {
          message: `the source '${source.name}' failed`,
          context: { status: response.status },
        });
        this.states.set(source.name, { name: source.name, status: 'error', diagnostic: failure });
        return { status: 'error', diagnostic: failure };
      }

      const now = this.options.clock.now();
      const lifetime = cacheDurationMs(source.cache, now);
      if (lifetime > 0) {
        this.cache.set(source.name, { value: response.body, expiresAt: now + lifetime });
      }
      this.states.set(source.name, {
        name: source.name,
        status: 'success',
        value: response.body,
      });
      return { status: 'success', value: response.body };
    } catch {
      const failure = diagnostic('E-IO-01', {
        message: `the source '${source.name}' could not be fetched`,
      });
      this.states.set(source.name, { name: source.name, status: 'error', diagnostic: failure });
      return { status: 'error', diagnostic: failure };
    } finally {
      this.inflight.delete(source.name);
    }
  }
}

/** What a field bound with `optionsFrom` reads after a source outcome (Spec-5.8). */
export function fieldReadAfterSource(result: SourceFetchResult): 'unknown' | 'value' {
  return result.status === 'success' ? 'value' : 'unknown';
}
