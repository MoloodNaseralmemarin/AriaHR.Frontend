/**
 * Geolocation helpers used by the attendance workflow.
 *
 * The backend remains the final authority for geofence validation; these
 * helpers only provide local, informational calculations (distance display)
 * and basic coordinate sanity checks.
 */

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface GeoValidationResult {
  valid: boolean;
  reason?: string;
}

const EARTH_RADIUS_METERS = 6_371_000;

/**
 * Fallback absolute GPS accuracy limit (metres) when the server does not provide one.
 * It matches the server default and is never derived from a work location's allowed radius.
 */
export const DEFAULT_MAX_GPS_ACCURACY_METERS = 100;

/** Time window used to sample multiple readings and pick the most accurate one. */
export const GPS_ACQUISITION_MAX_WAIT_MS = 8_000;

/** Accuracy (metres) at which sampling stops early because the fix is already good. */
export const GPS_DESIRED_ACCURACY_METERS = 10;

/** Single-reading fallback timeout when watchPosition is not available. */
export const GPS_SINGLE_READING_TIMEOUT_MS = 15_000;

/** Converts degrees to radians. */
function toRadians(value: number): number {
  return (value * Math.PI) / 180;
}

/**
 * Haversine great-circle distance between two points, in meters.
 * Returns null when either point is invalid.
 */
export function haversineDistanceMeters(
  from: GeoPoint,
  to: GeoPoint
): number | null {
  if (!isValidCoordinate(from) || !isValidCoordinate(to)) {
    return null;
  }

  const dLat = toRadians(to.latitude - from.latitude);
  const dLon = toRadians(to.longitude - from.longitude);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(from.latitude)) *
      Math.cos(toRadians(to.latitude)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

/** Basic sanity check for a latitude/longitude pair. */
export function isValidCoordinate(point: Partial<GeoPoint> | null | undefined): boolean {
  if (!point) return false;
  const { latitude, longitude } = point;
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return false;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
  if (latitude < -90 || latitude > 90) return false;
  if (longitude < -180 || longitude > 180) return false;
  return true;
}

/** Validates a browser GeolocationPosition-like reading. */
export function validateGeolocationReading(reading: {
  coords?: { latitude?: number; longitude?: number; accuracy?: number } | null;
  timestamp?: number;
} | null): GeoValidationResult {
  if (!reading || !reading.coords) {
    return { valid: false, reason: 'موقعیت مکانی دریافت نشد.' };
  }

  const { latitude, longitude, accuracy } = reading.coords;
  if (!isValidCoordinate({ latitude: latitude as number, longitude: longitude as number })) {
    return { valid: false, reason: 'مختصات موقعیت مکانی معتبر نیست.' };
  }

  if (typeof accuracy !== 'number' || !Number.isFinite(accuracy) || accuracy < 0) {
    return { valid: false, reason: 'دقت موقعیت مکانی معتبر نیست.' };
  }

  if (typeof reading.timestamp !== 'number' || !Number.isFinite(reading.timestamp)) {
    return { valid: false, reason: 'زمان ثبت موقعیت مکانی معتبر نیست.' };
  }

  return { valid: true };
}

/** Resolves the absolute GPS accuracy limit sent by the server, never the work location radius. */
export function resolveMaxGpsAccuracy(configuredMaxAccuracy: unknown): number {
  return typeof configuredMaxAccuracy === 'number' &&
    Number.isFinite(configuredMaxAccuracy) &&
    configuredMaxAccuracy > 0
    ? configuredMaxAccuracy
    : DEFAULT_MAX_GPS_ACCURACY_METERS;
}

export interface AcquireBestPositionOptions {
  /** Stop early once a reading has at least this accuracy (metres). */
  desiredAccuracyMeters?: number;
  /** Total time budget for sampling readings (milliseconds). */
  maxWaitMs?: number;
  /** Optional geolocation implementation (used by tests). */
  geolocation?: Geolocation | null;
}

/**
 * Acquires the most accurate GPS reading within a bounded time window.
 *
 * When watchPosition is available, multiple readings are sampled and the one
 * with the smallest reported accuracy wins. Sampling stops early when a reading
 * reaches the desired accuracy or when the time budget ends. When watchPosition
 * is not available (or the browser rejects it), a single fresh reading is used.
 *
 * Returns a cancel function that stops sampling and clears the timer.
 */
export function acquireBestCurrentPosition(
  onSuccess: (position: GeolocationPosition) => void,
  onError: (error: GeolocationPositionError) => void,
  options: AcquireBestPositionOptions = {},
): () => void {
  const geolocation =
    options.geolocation ?? (typeof navigator !== 'undefined' ? navigator.geolocation : null);

  if (!geolocation) {
    onError({ code: 2, message: 'Geolocation unavailable' } as GeolocationPositionError);
    return () => undefined;
  }

  const desiredAccuracy = options.desiredAccuracyMeters ?? GPS_DESIRED_ACCURACY_METERS;
  const maxWaitMs = options.maxWaitMs ?? GPS_ACQUISITION_MAX_WAIT_MS;
  const positionOptions: PositionOptions = {
    enableHighAccuracy: true,
    timeout: GPS_SINGLE_READING_TIMEOUT_MS,
    maximumAge: 0,
  };

  let finished = false;
  let best: GeolocationPosition | null = null;
  let watchId: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const cleanup = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (watchId !== null && typeof geolocation.clearWatch === 'function') {
      geolocation.clearWatch(watchId);
    }
    watchId = null;
  };

  const finishSuccess = (position: GeolocationPosition): void => {
    if (finished) return;
    finished = true;
    cleanup();
    onSuccess(position);
  };

  const finishError = (error: GeolocationPositionError): void => {
    if (finished) return;
    finished = true;
    cleanup();
    onError(error);
  };

  const cancel = (): void => {
    if (!finished) {
      finished = true;
      cleanup();
    }
  };

  if (typeof geolocation.watchPosition === 'function') {
    const consider = (position: GeolocationPosition): void => {
      const accuracy = Number(position?.coords?.accuracy);
      if (!Number.isFinite(accuracy) || accuracy < 0) {
        return;
      }
      if (!best || accuracy < Number(best.coords.accuracy)) {
        best = position;
      }
      if (accuracy <= desiredAccuracy) {
        finishSuccess(position);
      }
    };

    timer = setTimeout(() => {
      if (best) {
        finishSuccess(best);
      } else {
        finishError({ code: 3, message: 'timeout' } as GeolocationPositionError);
      }
    }, maxWaitMs);

    watchId = geolocation.watchPosition(
      consider,
      (error) => {
        if (error?.code === 1) {
          finishError(error);
          return;
        }
        if (best) {
          finishSuccess(best);
          return;
        }
        if (error?.code === 3) {
          finishError(error);
        }
      },
      { ...positionOptions, timeout: maxWaitMs },
    );

    return cancel;
  }

  try {
    geolocation.getCurrentPosition(
      (position) => finishSuccess(position),
      (error) => finishError(error),
      positionOptions,
    );
  } catch {
    finishError({ code: 2, message: 'Geolocation unavailable' } as GeolocationPositionError);
  }

  return cancel;
}

/** Formats a GeolocationPosition timestamp as a UTC ISO-8601 string. */
export function toUtcIsoTimestamp(timestamp: number | undefined | null): string {
  const ms = typeof timestamp === 'number' && Number.isFinite(timestamp) ? timestamp : Date.now();
  return new Date(ms).toISOString();
}