import { Injectable, computed, signal } from '@angular/core';

import { environment } from '../../../environments/environment';

/** Metadata written into the deployment by `scripts/generate-build-info.mjs`. */
export interface AppBuildInfo {
  readonly version: string;
  readonly commit: string;
  readonly buildTime: string | null;
}

export type BuildInfoState = 'loading' | 'ready' | 'unavailable';
export type ApiHealthState = 'unknown' | 'loading' | 'online' | 'degraded' | 'offline';

/** Copied from `public/` into the build output, so it always describes the deployed bundle. */
const BUILD_INFO_PATH = 'build-info.json';

/**
 * Existing secured API endpoint used as a reachability probe.
 *
 * The probe deliberately runs through the raw Fetch API instead of Angular's
 * HttpClient: the global interceptors log the user out on any 401, and an
 * unauthenticated probe is expected to answer 401 while still proving that the
 * API pipeline is alive. A 401/403/2xx therefore counts as reachable.
 */
const API_PROBE_PATH = '/api/auth/me';
const API_PROBE_TIMEOUT_MS = 8_000;

/** Health results are reused for a minute so opening/​revisiting Settings does not hammer the API. */
const HEALTH_CACHE_TTL_MS = 60_000;

@Injectable({ providedIn: 'root' })
export class SystemHealthService {
  private readonly buildInfoSignal = signal<AppBuildInfo | null>(null);
  private readonly buildInfoStateSignal = signal<BuildInfoState>('loading');
  private readonly apiStateSignal = signal<ApiHealthState>('unknown');
  private readonly apiLatencySignal = signal<number | null>(null);
  private readonly lastCheckedAtSignal = signal<Date | null>(null);
  private readonly checkingSignal = signal(false);

  readonly buildInfo = this.buildInfoSignal.asReadonly();
  readonly buildInfoState = this.buildInfoStateSignal.asReadonly();
  readonly apiState = this.apiStateSignal.asReadonly();
  readonly apiLatencyMs = this.apiLatencySignal.asReadonly();
  readonly lastCheckedAt = this.lastCheckedAtSignal.asReadonly();
  readonly isChecking = this.checkingSignal.asReadonly();

  readonly isProduction = computed(() => environment.production === true);
  readonly environmentLabel = computed(() =>
    this.isProduction() ? 'تولید (Production)' : 'توسعه (Development)'
  );

  /**
   * The AriaHR API does not publish a database health endpoint, and inventing one
   * would mean either leaking infrastructure details or showing a fake status.
   * The card therefore reports the check as unavailable until the backend exposes
   * an authenticated, non-sensitive readiness endpoint.
   */
  readonly databaseState = signal<'unavailable'>('unavailable');

  private buildInfoRequest: Promise<void> | null = null;
  private apiRequest: Promise<void> | null = null;
  private lastCheckTimestamp: number | null = null;

  /** Loads build metadata and refreshes the API probe (respecting the cache TTL). */
  async refresh(force = false): Promise<void> {
    await Promise.all([this.loadBuildInfo(), this.checkApi(force)]);
  }

  private loadBuildInfo(): Promise<void> {
    if (this.buildInfoStateSignal() === 'ready') {
      return Promise.resolve();
    }
    if (this.buildInfoRequest) {
      return this.buildInfoRequest;
    }

    this.buildInfoRequest = (async () => {
      try {
        if (typeof fetch !== 'function') {
          throw new Error('Fetch API unavailable');
        }
        const response = await fetch(this.buildInfoUrl(), { cache: 'no-store' });
        if (!response.ok) {
          throw new Error(`Unexpected status ${response.status}`);
        }
        const payload = (await response.json()) as Partial<AppBuildInfo>;
        const version = typeof payload.version === 'string' ? payload.version.trim() : '';
        if (!version) {
          throw new Error('Build metadata without a version');
        }
        this.buildInfoSignal.set({
          version,
          commit: typeof payload.commit === 'string' ? payload.commit.trim() : '',
          buildTime: typeof payload.buildTime === 'string' ? payload.buildTime : null,
        });
        this.buildInfoStateSignal.set('ready');
      } catch {
        this.buildInfoSignal.set(null);
        this.buildInfoStateSignal.set('unavailable');
      } finally {
        this.buildInfoRequest = null;
      }
    })();

    return this.buildInfoRequest;
  }

  private checkApi(force: boolean): Promise<void> {
    if (this.apiRequest) {
      return this.apiRequest;
    }

    const lastCheck = this.lastCheckTimestamp;
    if (!force && lastCheck !== null && Date.now() - lastCheck < HEALTH_CACHE_TTL_MS) {
      return Promise.resolve();
    }

    this.apiStateSignal.set('loading');
    this.checkingSignal.set(true);

    this.apiRequest = this.probeApi().finally(() => {
      this.apiRequest = null;
      this.lastCheckTimestamp = Date.now();
      this.lastCheckedAtSignal.set(new Date(this.lastCheckTimestamp));
      this.checkingSignal.set(false);
    });

    return this.apiRequest;
  }

  private async probeApi(): Promise<void> {
    if (typeof fetch !== 'function') {
      this.apiLatencySignal.set(null);
      this.apiStateSignal.set('offline');
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), API_PROBE_TIMEOUT_MS);
    const startedAt = Date.now();

    try {
      const response = await fetch(this.apiProbeUrl(), {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      this.apiLatencySignal.set(Date.now() - startedAt);
      this.apiStateSignal.set(classifyStatus(response.status));
    } catch {
      this.apiLatencySignal.set(null);
      this.apiStateSignal.set('offline');
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private buildInfoUrl(): string {
    const base =
      typeof document !== 'undefined' && document.baseURI ? document.baseURI : 'http://localhost/';
    return new URL(BUILD_INFO_PATH, base).toString();
  }

  private apiProbeUrl(): string {
    const base = environment.apiUrl.trim().replace(/\/+$/, '');
    return `${base}${API_PROBE_PATH}`;
  }
}

/**
 * Any HTTP answer below 500 proves the API is serving requests. 401 is the
 * expected answer for this unauthenticated probe; 404 (route missing) and 5xx
 * responses mean the deployment is unhealthy rather than unreachable.
 */
function classifyStatus(status: number): ApiHealthState {
  return status === 404 || status >= 500 ? 'degraded' : 'online';
}
