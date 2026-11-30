import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SystemHealthService } from './system-health.service';
import { environment } from '../../../environments/environment';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const BUILD_INFO = {
  name: 'AriaHR',
  version: '2.4.1',
  commit: 'abc1234',
  buildTime: '2026-11-30T08:15:00.000Z',
};

describe('SystemHealthService', () => {
  const fetchMock = vi.fn();
  let service: SystemHealthService;

  const apiCalls = (): number =>
    fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/auth/me')).length;

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    service = new SystemHealthService();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads the deployed version from the build metadata file', async () => {
    fetchMock.mockImplementation((url: RequestInfo | URL) =>
      Promise.resolve(
        String(url).endsWith('build-info.json')
          ? jsonResponse(BUILD_INFO)
          : new Response(null, { status: 401 })
      )
    );

    await service.refresh();

    expect(service.buildInfoState()).toBe('ready');
    expect(service.buildInfo()).toEqual({
      version: '2.4.1',
      commit: 'abc1234',
      buildTime: BUILD_INFO.buildTime,
    });
  });

  it('reports the version as unavailable when the metadata file is missing', async () => {
    fetchMock.mockImplementation((url: RequestInfo | URL) =>
      Promise.resolve(
        String(url).endsWith('build-info.json')
          ? new Response(null, { status: 404 })
          : new Response(null, { status: 401 })
      )
    );

    await service.refresh();

    expect(service.buildInfoState()).toBe('unavailable');
    expect(service.buildInfo()).toBeNull();
  });

  it('treats the expected 401 probe answer as a reachable API', async () => {
    fetchMock.mockImplementation((url: RequestInfo | URL) =>
      Promise.resolve(
        String(url).endsWith('build-info.json')
          ? jsonResponse(BUILD_INFO)
          : new Response(null, { status: 401 })
      )
    );

    await service.refresh();

    expect(service.apiState()).toBe('online');
    expect(service.apiLatencyMs()).not.toBeNull();
    expect(service.lastCheckedAt()).toBeInstanceOf(Date);
  });

  it('reports a degraded API when the server answers with an error', async () => {
    fetchMock.mockImplementation((url: RequestInfo | URL) =>
      Promise.resolve(
        String(url).endsWith('build-info.json')
          ? jsonResponse(BUILD_INFO)
          : new Response(null, { status: 503 })
      )
    );

    await service.refresh();

    expect(service.apiState()).toBe('degraded');
  });

  it('reports an offline API when the request fails', async () => {
    fetchMock.mockImplementation((url: RequestInfo | URL) => {
      if (String(url).endsWith('build-info.json')) {
        return Promise.resolve(jsonResponse(BUILD_INFO));
      }
      return Promise.reject(new TypeError('Failed to fetch'));
    });

    await service.refresh();

    expect(service.apiState()).toBe('offline');
    expect(service.apiLatencyMs()).toBeNull();
  });

  it('caches the health probe so repeated settings visits do not re-call the API', async () => {
    fetchMock.mockImplementation((url: RequestInfo | URL) =>
      Promise.resolve(
        String(url).endsWith('build-info.json')
          ? jsonResponse(BUILD_INFO)
          : new Response(null, { status: 401 })
      )
    );

    await service.refresh();
    await service.refresh();

    expect(apiCalls()).toBe(1);
  });

  it('re-probes the API when a refresh is forced', async () => {
    fetchMock.mockImplementation((url: RequestInfo | URL) =>
      Promise.resolve(
        String(url).endsWith('build-info.json')
          ? jsonResponse(BUILD_INFO)
          : new Response(null, { status: 401 })
      )
    );

    await service.refresh();
    await service.refresh(true);

    expect(apiCalls()).toBe(2);
  });

  it('reports the environment from the build configuration', () => {
    expect(service.environmentLabel()).toBe(
      environment.production ? 'تولید (Production)' : 'توسعه (Development)'
    );
    expect(service.databaseState()).toBe('unavailable');
  });
});
