import '@angular/compiler';
import { describe, it, expect, vi } from 'vitest';

import {
  DEFAULT_MAX_GPS_ACCURACY_METERS,
  acquireBestCurrentPosition,
  haversineDistanceMeters,
  isValidCoordinate,
  resolveMaxGpsAccuracy,
  validateGeolocationReading,
  toUtcIsoTimestamp,
} from './geo.util';

describe('geo.util', () => {
  it('computes haversine distance', () => {
    const d = haversineDistanceMeters({ latitude: 35.6892, longitude: 51.389 }, { latitude: 35.6892, longitude: 51.389 });
    expect(d).toBeCloseTo(0, 5);
  });

  it('returns null for invalid coords', () => {
    expect(haversineDistanceMeters({ latitude: 200, longitude: 0 }, { latitude: 0, longitude: 0 })).toBeNull();
  });

  it('validates coordinate ranges', () => {
    expect(isValidCoordinate({ latitude: 35, longitude: 51 })).toBe(true);
    expect(isValidCoordinate({ latitude: 91, longitude: 51 })).toBe(false);
    expect(isValidCoordinate({ latitude: 35, longitude: 181 })).toBe(false);
  });

  it('validates geolocation reading', () => {
    const r = validateGeolocationReading({ coords: { latitude: 35, longitude: 51, accuracy: 10 }, timestamp: Date.now() });
    expect(r.valid).toBe(true);
    const bad = validateGeolocationReading({ coords: { latitude: 200, longitude: 51, accuracy: 10 }, timestamp: Date.now() });
    expect(bad.valid).toBe(false);
  });

  it('converts timestamp to UTC ISO', () => {
    const iso = toUtcIsoTimestamp(1763281800000);
    expect(iso).toBe(new Date(1763281800000).toISOString());
  });

  it('resolves the server accuracy limit and never uses the radius', () => {
    expect(resolveMaxGpsAccuracy(75)).toBe(75);
    expect(resolveMaxGpsAccuracy(undefined)).toBe(DEFAULT_MAX_GPS_ACCURACY_METERS);
    expect(resolveMaxGpsAccuracy(0)).toBe(DEFAULT_MAX_GPS_ACCURACY_METERS);
    expect(resolveMaxGpsAccuracy(-5)).toBe(DEFAULT_MAX_GPS_ACCURACY_METERS);
    expect(resolveMaxGpsAccuracy(Number.NaN)).toBe(DEFAULT_MAX_GPS_ACCURACY_METERS);
  });

  it('picks the most accurate reading from multiple samples', () => {
    const handlers: PositionCallback[] = [];
    let clearedWatch: number | null = null;
    const geolocation = {
      watchPosition: vi.fn((success: PositionCallback) => {
        handlers.push(success);
        return 7;
      }),
      clearWatch: vi.fn((id: number) => {
        clearedWatch = id;
      }),
      getCurrentPosition: vi.fn(),
    } as unknown as Geolocation;

    let result: GeolocationPosition | null = null;
    const cancel = acquireBestCurrentPosition((position) => { result = position; }, () => undefined, {
      geolocation,
      desiredAccuracyMeters: 5,
      maxWaitMs: 50,
    });

    const success = handlers[0];
    success({ coords: { latitude: 35, longitude: 51, accuracy: 20 }, timestamp: 1 } as unknown as GeolocationPosition);
    success({ coords: { latitude: 35, longitude: 51, accuracy: 8 }, timestamp: 2 } as unknown as GeolocationPosition);
    expect(result).toBeNull();

    success({ coords: { latitude: 35, longitude: 51, accuracy: 4 }, timestamp: 3 } as unknown as GeolocationPosition);
    expect(result).not.toBeNull();
    expect((result as unknown as GeolocationPosition).coords.accuracy).toBe(4);
    expect(clearedWatch).toBe(7);
    cancel();
  });

  it('uses a fresh high-accuracy single reading when watchPosition is unavailable', () => {
    const getCurrentPosition = vi.fn((success: PositionCallback, _error: PositionErrorCallback, options?: PositionOptions) => {
      expect(options?.enableHighAccuracy).toBe(true);
      expect(options?.maximumAge).toBe(0);
      success({ coords: { latitude: 35, longitude: 51, accuracy: 6 }, timestamp: 1 } as unknown as GeolocationPosition);
    });

    let result: GeolocationPosition | null = null;
    acquireBestCurrentPosition(
      (position) => { result = position; },
      () => undefined,
      { geolocation: { getCurrentPosition } as unknown as Geolocation },
    );

    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(result).not.toBeNull();
  });
});