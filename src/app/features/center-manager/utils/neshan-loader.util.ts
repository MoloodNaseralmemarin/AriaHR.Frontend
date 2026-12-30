import { sanitizeDiagnosticText } from './map-diagnostics.util';

/**
 * Official Neshan Leaflet SDK (Leaflet 1.9.4 + Neshan map integration).
 * The SDK loads the Neshan basemap itself, so the application must not configure
 * a tile URL by hand (the previous raster.neshan.org host no longer resolves).
 */
export const NESHAN_SDK_VERSION = 'leaflet-1.9.4/neshan-sdk-1.0.8';
export const NESHAN_ASSET_HOST = 'static.neshan.org';
export const NESHAN_SDK_CSS_URL =
  'https://static.neshan.org/sdk/leaflet/v1.9.4/neshan-sdk/v1.0.8/index.css';
export const NESHAN_SDK_JS_URL =
  'https://static.neshan.org/sdk/leaflet/v1.9.4/neshan-sdk/v1.0.8/index.js';

const CSS_TAG_ID = 'neshan-sdk-css';
const JS_TAG_ID = 'neshan-sdk-js';

export type NeshanAssetFailureStage = 'css' | 'script' | 'timeout' | 'global' | 'unavailable';

export interface NeshanAssetFailure {
  stage: NeshanAssetFailureStage;
  resourceHost: string;
  detail: string;
}

export class NeshanAssetLoadError extends Error {
  readonly failure: NeshanAssetFailure;

  constructor(failure: NeshanAssetFailure) {
    super(failure.detail);
    this.name = 'NeshanAssetLoadError';
    this.failure = failure;
  }
}

export type MapFailureCode =
  | 'MAP_NOT_CONFIGURED'
  | 'MAP_SDK_CSS_FAILED'
  | 'MAP_SDK_SCRIPT_FAILED'
  | 'MAP_SDK_TIMEOUT'
  | 'MAP_SDK_GLOBAL_MISSING'
  | 'MAP_CONTAINER_SIZE'
  | 'MAP_INIT_FAILED'
  | 'MAP_TILE_TIMEOUT'
  | 'MAP_TILE_BLOCKED'
  | 'MAP_PROVIDER_ERROR';

export interface MapFailureInfo {
  code: MapFailureCode;
  stage: string;
  providerCode?: number | null;
  detail?: string | null;
}

export interface MapFailureMessage {
  code: MapFailureCode;
  message: string;
  hint: string;
}

let sdkLoadPromise: Promise<void> | null = null;

function leafletGlobal(): any {
  return (globalThis as unknown as { L?: unknown }).L;
}

function isLeafletApi(value: unknown): boolean {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const api = value as { map?: unknown; marker?: unknown };
  return typeof api.map === 'function' && typeof api.marker === 'function';
}

function toAssetError(error: unknown, stage: NeshanAssetFailureStage): NeshanAssetLoadError {
  if (error instanceof NeshanAssetLoadError) {
    return error;
  }
  return new NeshanAssetLoadError({
    stage,
    resourceHost: NESHAN_ASSET_HOST,
    detail: sanitizeDiagnosticText(error instanceof Error ? error.message : error) ?? 'Asset load failed.',
  });
}

function cleanupFailedTags(): void {
  if (typeof document === 'undefined') {
    return;
  }
  const script = document.getElementById(JS_TAG_ID);
  if (script && script.getAttribute('data-neshan-loaded') !== 'true') {
    script.remove();
  }
  const link = document.getElementById(CSS_TAG_ID);
  if (link && link.getAttribute('data-neshan-loaded') !== 'true') {
    link.remove();
  }
}

function ensureStylesheet(): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.getElementById(CSS_TAG_ID);
    if (existing && existing.getAttribute('data-neshan-loaded') === 'true') {
      resolve();
      return;
    }

    // A stale tag from a prior failed attempt never fires `load` again, so it
    // is replaced instead of reused.
    existing?.remove();

    const link = document.createElement('link');
    link.id = CSS_TAG_ID;
    link.rel = 'stylesheet';
    link.href = NESHAN_SDK_CSS_URL;

    let settled = false;
    link.addEventListener('load', () => {
      if (settled) return;
      settled = true;
      link.setAttribute('data-neshan-loaded', 'true');
      resolve();
    });
    link.addEventListener('error', () => {
      if (settled) return;
      settled = true;
      link.remove();
      reject(
        new NeshanAssetLoadError({
          stage: 'css',
          resourceHost: NESHAN_ASSET_HOST,
          detail: 'Neshan SDK stylesheet request failed.',
        })
      );
    });

    document.head.appendChild(link);
  });
}

function ensureScript(): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.getElementById(JS_TAG_ID) as HTMLScriptElement | null;
    if (existing && existing.getAttribute('data-neshan-loaded') === 'true') {
      if (isLeafletApi(leafletGlobal())) {
        resolve();
      } else {
        existing.remove();
        reject(
          new NeshanAssetLoadError({
            stage: 'global',
            resourceHost: NESHAN_ASSET_HOST,
            detail: 'Leaflet global (L) is missing despite a loaded SDK script tag.',
          })
        );
      }
      return;
    }

    existing?.remove();

    const script = document.createElement('script');
    script.id = JS_TAG_ID;
    script.src = NESHAN_SDK_JS_URL;

    let settled = false;
    script.addEventListener('load', () => {
      if (settled) return;
      settled = true;
      if (!isLeafletApi(leafletGlobal())) {
        script.remove();
        reject(
          new NeshanAssetLoadError({
            stage: 'global',
            resourceHost: NESHAN_ASSET_HOST,
            detail: 'Neshan SDK loaded but did not expose the Leaflet global (L).',
          })
        );
        return;
      }
      script.setAttribute('data-neshan-loaded', 'true');
      resolve();
    });
    script.addEventListener('error', () => {
      if (settled) return;
      settled = true;
      script.remove();
      reject(
        new NeshanAssetLoadError({
          stage: 'script',
          resourceHost: NESHAN_ASSET_HOST,
          detail: 'Neshan SDK script request failed.',
        })
      );
    });

    document.head.appendChild(script);
  });
}

function loadNeshanAssets(timeoutMs: number): Promise<void> {
  if (typeof document === 'undefined') {
    return Promise.reject(
      new NeshanAssetLoadError({
        stage: 'unavailable',
        resourceHost: NESHAN_ASSET_HOST,
        detail: 'Document is not available in this runtime.',
      })
    );
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer = 0;

    const finish = (error?: NeshanAssetLoadError): void => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    };

    timer = window.setTimeout(() => {
      finish(
        new NeshanAssetLoadError({
          stage: 'timeout',
          resourceHost: NESHAN_ASSET_HOST,
          detail: `Neshan SDK assets did not load within ${timeoutMs} ms.`,
        })
      );
    }, timeoutMs);

    Promise.all([
      ensureStylesheet().catch((error: unknown) => {
        throw toAssetError(error, 'css');
      }),
      ensureScript().catch((error: unknown) => {
        throw toAssetError(error, 'script');
      }),
    ]).then(
      () => finish(),
      (error: unknown) => finish(toAssetError(error, 'script'))
    );
  });
}

/**
 * Loads the Neshan Leaflet SDK exactly once. Concurrent callers share the same
 * promise, and a failed attempt clears the cached promise and its broken tags
 * so a retry starts from a clean state.
 */
export function loadNeshanSdk(timeoutMs: number): Promise<void> {
  if (isLeafletApi(leafletGlobal())) {
    return Promise.resolve();
  }

  if (sdkLoadPromise) {
    return sdkLoadPromise;
  }

  sdkLoadPromise = loadNeshanAssets(timeoutMs).catch((error: unknown) => {
    sdkLoadPromise = null;
    cleanupFailedTags();
    throw toAssetError(error, 'script');
  });

  return sdkLoadPromise;
}

/** Extracts a documented Neshan error code (for example 484) when present. */
export function extractProviderErrorCode(...inputs: unknown[]): number | null {
  for (const input of inputs) {
    if (input === null || input === undefined) {
      continue;
    }

    if (typeof input === 'number' && Number.isFinite(input)) {
      if (input >= 400 && input < 600) {
        return input;
      }
      continue;
    }

    if (typeof input === 'object') {
      const record = input as Record<string, unknown>;
      const direct =
        extractProviderErrorCode(record['code']) ??
        extractProviderErrorCode(record['status']) ??
        extractProviderErrorCode(record['message']) ??
        extractProviderErrorCode(record['error']);
      if (direct !== null) {
        return direct;
      }
      continue;
    }

    if (typeof input === 'string') {
      const match = /\b(4(?:00|29|70|8[0-5]))\b/.exec(input);
      if (match) {
        return Number(match[1]);
      }
    }
  }

  return null;
}

/** Translates a map failure into a professional, actionable Persian message. */
export function describeMapFailure(
  failure: MapFailureInfo,
  context: { hostname?: string | null } = {}
): MapFailureMessage {
  const host = context.hostname ? ` (${context.hostname})` : '';
  const providerSuffix = failure.providerCode
    ? ` (کد نشان: ${toPersianDigits(failure.providerCode)})`
    : '';

  switch (failure.code) {
    case 'MAP_NOT_CONFIGURED':
      return {
        code: failure.code,
        message: 'کلید API نقشه نشان تنظیم نشده است و نقشه قابل نمایش نیست.',
        hint: 'لطفاً کلید neshanMapApiKey را در تنظیمات محیطی پروژه وارد کنید.',
      };
    case 'MAP_SDK_CSS_FAILED':
      return {
        code: failure.code,
        message: 'فایل استایل نقشه نشان بارگذاری نشد و نقشه به‌درستی نمایش داده نمی‌شود.',
        hint: 'دسترسی به دامنهٔ static.neshan.org را بررسی کنید؛ افزونه‌های مسدودکننده یا شبکهٔ محدودشده می‌توانند این درخواست را ببندند.',
      };
    case 'MAP_SDK_SCRIPT_FAILED':
      return {
        code: failure.code,
        message: 'کتابخانهٔ نقشه نشان بارگذاری نشد.',
        hint: 'اتصال اینترنت و دسترسی به دامنهٔ static.neshan.org را بررسی کنید و دوباره تلاش کنید.',
      };
    case 'MAP_SDK_TIMEOUT':
      return {
        code: failure.code,
        message: 'بارگذاری کتابخانهٔ نقشه نشان بیش از حد طول کشید.',
        hint: 'اتصال اینترنت یا دسترسی به دامنهٔ static.neshan.org را بررسی کنید و دوباره تلاش کنید.',
      };
    case 'MAP_SDK_GLOBAL_MISSING':
      return {
        code: failure.code,
        message: 'کتابخانهٔ نقشه نشان بارگذاری شد اما مقداردهی آن کامل نشد.',
        hint: 'ممکن است اسکریپت توسط شبکه یا افزونه‌ای تغییر داده شده باشد؛ صفحه را دوباره بارگذاری کنید.',
      };
    case 'MAP_CONTAINER_SIZE':
      return {
        code: failure.code,
        message: 'محفظهٔ نقشه اندازهٔ معتبری ندارد و نقشه نمی‌تواند رسم شود.',
        hint: 'صفحه را دوباره بارگذاری کنید؛ اگر مشکل ادامه داشت با پشتیبانی تماس بگیرید.',
      };
    case 'MAP_INIT_FAILED':
      return {
        code: failure.code,
        message: `راه‌اندازی نقشه نشان با خطا مواجه شد${providerSuffix}.`,
        hint: 'کلید Web Map و دامنهٔ مجاز آن در پنل نشان را بررسی کنید و دوباره تلاش کنید.',
      };
    case 'MAP_TILE_BLOCKED':
      return {
        code: failure.code,
        message: `دریافت تصاویر نقشه از سرور نشان انجام نشد${providerSuffix}.`,
        hint: `دامنهٔ جاری${host} را در پنل نشان به فهرست دامنه‌های مجاز کلید Web Map اضافه کنید و اتصال شبکه را بررسی کنید.`,
      };
    case 'MAP_TILE_TIMEOUT':
      return {
        code: failure.code,
        message: 'بارگذاری تصاویر نقشه بیش از حد طول کشید.',
        hint: 'اتصال اینترنت یا دسترسی به سرورهای نقشهٔ نشان را بررسی کنید و دوباره تلاش کنید.',
      };
    case 'MAP_PROVIDER_ERROR':
    default:
      return {
        code: failure.code,
        message: `سرویس نقشه نشان خطا برگرداند${providerSuffix}.`,
        hint: 'سهمیه، اعتبار و دامنهٔ مجاز کلید نقشه را در پنل نشان بررسی کنید و دوباره تلاش کنید.',
      };
  }
}

function toPersianDigits(value: number): string {
  const digits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return String(value).replace(/\d/g, (digit) => digits[Number(digit)]);
}
