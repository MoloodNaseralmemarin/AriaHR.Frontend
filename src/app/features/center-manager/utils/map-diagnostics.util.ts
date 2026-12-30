/**
 * Privacy-safe diagnostics for the Neshan map integration.
 *
 * Only browser/OS capabilities, lifecycle events and sanitized provider
 * failures are recorded. API keys, session tokens, employee data, precise GPS
 * coordinates and full request URLs are never included.
 */

export type WebGLSupport = 'webgl2' | 'webgl' | 'unavailable' | 'unknown';

export interface BrowserFingerprint {
  browser: string;
  browserVersion: string | null;
  os: string;
  osVersion: string | null;
  /** True for an embedded Android WebView (for example inside an app shell). */
  webview: boolean;
}

export interface MapDiagnosticFailure {
  stage?: string;
  reason?: string;
  providerCode?: number | null;
  httpStatus?: number | null;
  resourceHost?: string | null;
  detail?: string | null;
}

export interface MapDiagnosticEntry {
  timestamp: string;
  source: 'work-location-map';
  event: string;
  attempt?: number;
  host: string | null;
  browser: string;
  browserVersion: string | null;
  os: string;
  osVersion: string | null;
  webview: boolean;
  webgl: WebGLSupport;
  sdkVersion: string | null;
  mapStatus?: 'loading' | 'ready' | 'error';
  elapsedMs?: number;
  failure?: MapDiagnosticFailure;
}

export interface MapDiagnosticData {
  attempt?: number;
  mapStatus?: 'loading' | 'ready' | 'error';
  sdkVersion?: string | null;
  elapsedMs?: number;
  failure?: MapDiagnosticFailure;
}

const MAX_STORED_EVENTS = 50;
const DIAGNOSTICS_GLOBAL_KEY = '__ariahrMapDiagnostics';

export function detectBrowserFingerprint(): BrowserFingerprint {
  const userAgent =
    typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string'
      ? navigator.userAgent
      : '';

  const isAndroid = /Android/i.test(userAgent);
  const isIos = /iP(hone|ad|od)/i.test(userAgent) || /iPhone|iPad|iPod/i.test(userAgent);
  const isSamsung = /SamsungBrowser\/([\d.]+)/i.exec(userAgent);
  const isEdge = /Edg(?:A|iOS)?\/([\d.]+)/i.exec(userAgent);
  const isOpera = /OPR\/([\d.]+)/i.exec(userAgent);
  const isFirefox = /(?:Firefox|FxiOS)\/([\d.]+)/i.exec(userAgent);
  const isChrome = /(?:Chrome|CriOS)\/([\d.]+)/i.exec(userAgent);
  const isSafari =
    !isChrome && !isFirefox && /Safari\//i.test(userAgent)
      ? /Version\/([\d.]+)/i.exec(userAgent)
      : null;

  const webview =
    isAndroid &&
    (/; wv\)/i.test(userAgent) || (/Version\/[\d.]+/.test(userAgent) && !!isChrome));

  let browser = 'Unknown';
  let browserVersion: string | null = null;

  if (isSamsung) {
    browser = 'Samsung Internet';
    browserVersion = isSamsung[1] ?? null;
  } else if (isEdge) {
    browser = 'Edge';
    browserVersion = isEdge[1] ?? null;
  } else if (isOpera) {
    browser = 'Opera';
    browserVersion = isOpera[1] ?? null;
  } else if (isFirefox) {
    browser = isAndroid || isIos ? 'Firefox Mobile' : 'Firefox';
    browserVersion = isFirefox[1] ?? null;
  } else if (isChrome) {
    browser = webview ? 'Android WebView' : isIos ? 'Chrome iOS' : 'Chrome';
    browserVersion = isChrome[1] ?? null;
  } else if (isSafari) {
    browser = 'Safari';
    browserVersion = isSafari[1] ?? null;
  }

  let os = 'Unknown';
  let osVersion: string | null = null;

  const android = /Android\s([\d.]+)/i.exec(userAgent);
  const ios = /OS\s([\d_]+)\slike Mac OS X/i.exec(userAgent);
  const windows = /Windows NT\s([\d.]+)/i.exec(userAgent);
  const mac = /Mac OS X\s([\d_]+)/i.exec(userAgent);

  if (isAndroid && android) {
    os = 'Android';
    osVersion = android[1]?.replace(/_/g, '.') ?? null;
  } else if (isIos && ios) {
    os = 'iOS';
    osVersion = ios[1]?.replace(/_/g, '.') ?? null;
  } else if (windows) {
    os = 'Windows';
    osVersion = windows[1] ?? null;
  } else if (mac) {
    const touchPoints =
      typeof navigator !== 'undefined' && typeof navigator.maxTouchPoints === 'number'
        ? navigator.maxTouchPoints
        : 0;
    os = /Macintosh/i.test(userAgent) && touchPoints > 1 ? 'iPadOS' : 'macOS';
    osVersion = mac[1]?.replace(/_/g, '.') ?? null;
  } else if (/CrOS/i.test(userAgent)) {
    os = 'ChromeOS';
  } else if (/Linux/i.test(userAgent)) {
    os = 'Linux';
  }

  return { browser, browserVersion, os, osVersion, webview };
}

let cachedWebGLSupport: WebGLSupport | null = null;

/** Detects WebGL availability once per page without keeping a canvas alive. */
export function detectWebGLSupport(): WebGLSupport {
  if (cachedWebGLSupport !== null) {
    return cachedWebGLSupport;
  }

  if (typeof document === 'undefined') {
    return 'unknown';
  }

  try {
    const canvas = document.createElement('canvas');
    if (typeof canvas.getContext !== 'function') {
      cachedWebGLSupport = 'unknown';
    } else if (canvas.getContext('webgl2')) {
      cachedWebGLSupport = 'webgl2';
    } else if (canvas.getContext('webgl') || canvas.getContext('experimental-webgl')) {
      cachedWebGLSupport = 'webgl';
    } else {
      cachedWebGLSupport = 'unavailable';
    }
  } catch {
    cachedWebGLSupport = 'unavailable';
  }
  return cachedWebGLSupport;
}

/** Extracts only the hostname of a URL; query strings and fragments are dropped. */
export function hostnameOfUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }

  try {
    const base =
      typeof window !== 'undefined' && window.location?.href
        ? window.location.href
        : undefined;
    const parsed = new URL(value, base);
    return parsed.hostname || null;
  } catch {
    return null;
  }
}

/**
 * Removes credentials, API keys and URL query strings from free-form text
 * before it is written to diagnostics.
 */
export function sanitizeDiagnosticText(value: unknown, maxLength = 240): string | null {
  if (value === null || value === undefined) {
    return null;
  }

  let text = String(value).replace(/\s+/g, ' ').trim();
  if (!text) {
    return null;
  }

  text = text.replace(/https?:\/\/[^\s"'<>]+/gi, (match) => {
    try {
      const url = new URL(match);
      return `${url.protocol}//${url.hostname}${url.pathname}`.slice(0, 120);
    } catch {
      return '[url]';
    }
  });
  text = text.replace(/\b(web|service)\.[A-Za-z0-9]{8,}\b/gi, '[api-key]');
  text = text.replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[redacted]');

  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}

/**
 * Records one structured diagnostic event in the console and in a bounded
 * in-memory buffer that support can read with `window.__ariahrMapDiagnostics`.
 */
export function recordMapDiagnostic(event: string, data: MapDiagnosticData = {}): void {
  const fingerprint = detectBrowserFingerprint();
  const failure = data.failure
    ? {
        stage: data.failure.stage,
        reason: data.failure.reason,
        providerCode: data.failure.providerCode ?? null,
        httpStatus: data.failure.httpStatus ?? null,
        resourceHost: data.failure.resourceHost ?? null,
        detail: sanitizeDiagnosticText(data.failure.detail),
      }
    : undefined;

  const entry: MapDiagnosticEntry = {
    timestamp: new Date().toISOString(),
    source: 'work-location-map',
    event,
    attempt: data.attempt,
    host:
      typeof window !== 'undefined' && window.location?.hostname
        ? window.location.hostname
        : null,
    browser: fingerprint.browser,
    browserVersion: fingerprint.browserVersion,
    os: fingerprint.os,
    osVersion: fingerprint.osVersion,
    webview: fingerprint.webview,
    webgl: detectWebGLSupport(),
    sdkVersion: data.sdkVersion ?? null,
    mapStatus: data.mapStatus,
    elapsedMs: data.elapsedMs,
    failure,
  };

  const scope = globalThis as unknown as Record<string, unknown>;
  const buffer = Array.isArray(scope[DIAGNOSTICS_GLOBAL_KEY])
    ? (scope[DIAGNOSTICS_GLOBAL_KEY] as MapDiagnosticEntry[])
    : [];
  buffer.push(entry);
  while (buffer.length > MAX_STORED_EVENTS) {
    buffer.shift();
  }
  scope[DIAGNOSTICS_GLOBAL_KEY] = buffer;

  if (typeof console === 'undefined') {
    return;
  }

  const isFailure = event.includes('failed') || event.includes('blocked');
  if (isFailure) {
    console.warn(`[neshan-map] ${event}`, entry);
  } else {
    console.info(`[neshan-map] ${event}`, entry);
  }
}
