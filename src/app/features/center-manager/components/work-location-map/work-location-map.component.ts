import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, map, of, switchMap } from 'rxjs';

import { environment } from '../../../../../environments/environment';
import { WorkLocationService } from '../../services/work-location.service';
import {
  REVERSE_GEOCODING_NOT_CONFIGURED_MESSAGE,
  describeReverseGeocodeFailure,
  toReverseGeocodeFailure,
} from '../../utils/reverse-geocode.util';
import {
  WORK_LOCATION_ASSET_LOAD_TIMEOUT_MS,
  WORK_LOCATION_CONTAINER_SIZE_TIMEOUT_MS,
  WORK_LOCATION_CURRENT_LOCATION_ZOOM,
  WORK_LOCATION_DEFAULT_RADIUS_METERS,
  WORK_LOCATION_DEFAULT_ZOOM,
  WORK_LOCATION_GEOLOCATION_TIMEOUT_MS,
  WORK_LOCATION_MAP_CENTER,
  WORK_LOCATION_MAP_READY_TIMEOUT_MS,
  WORK_LOCATION_MAX_RADIUS_METERS,
  WORK_LOCATION_MIN_RADIUS_METERS,
} from '../../utils/work-location.constants';
import {
  NESHAN_SDK_VERSION,
  NeshanAssetLoadError,
  describeMapFailure,
  extractProviderErrorCode,
  loadNeshanSdk,
  type MapFailureCode,
  type MapFailureInfo,
} from '../../utils/neshan-loader.util';
import {
  hostnameOfUrl,
  recordMapDiagnostic,
} from '../../utils/map-diagnostics.util';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';

export interface WorkLocationPoint {
  lat: number;
  lng: number;
}

interface DevicePosition {
  lat: number;
  lng: number;
  accuracy: number;
}

declare const L: any;

const ADDRESS_UNAVAILABLE_MESSAGE = 'آدرس این نقطه در دسترس نیست.';
const TILE_WARNING_MESSAGE =
  'بارگذاری برخی از تصاویر نقشه نشان انجام نشد. دسترسی دامنه یا اتصال شبکه را بررسی کنید.';

class MapContainerSizeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MapContainerSizeError';
  }
}

/**
 * Shared interactive map used by both the create and edit work-location pages.
 *
 * It owns every Leaflet/Neshan concern (asset loading, marker, radius circle,
 * reverse geocoding, browser geolocation and cleanup), so the pages only keep
 * form state. The component is deliberately standalone to keep the lazy-loaded
 * WorkLocations chunk independent from the rest of the center-manager module.
 *
 * Map rendering and browser geolocation are independent: a failed map never
 * blocks the geolocation permission flow, and a GPS reading is never treated
 * as a selected work location (the manager still picks the point explicitly).
 */
@Component({
  selector: 'app-work-location-map',
  standalone: true,
  imports: [PersianDigitsPipe],
  templateUrl: './work-location-map.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkLocationMapComponent implements AfterViewInit, OnChanges, OnDestroy {
  @ViewChild('mapContainer', { static: true }) mapContainer!: ElementRef<HTMLDivElement>;

  /** Point loaded from the API (edit) or set by the parent after a reset. */
  @Input() initialLocation: WorkLocationPoint | null = null;
  @Input() radiusMeters: number | null = WORK_LOCATION_DEFAULT_RADIUS_METERS;
  @Input() disabled = false;

  @Output() locationChange = new EventEmitter<WorkLocationPoint>();

  private readonly workLocationService = inject(WorkLocationService);
  private readonly destroyRef = inject(DestroyRef);

  readonly isMapLoading = signal(true);
  readonly mapError = signal<string | null>(null);
  readonly mapErrorHint = signal<string | null>(null);
  readonly mapErrorCode = signal<string | null>(null);
  readonly mapWarning = signal<string | null>(null);
  readonly isResolvingAddress = signal(false);
  readonly resolvedAddress = signal<string | null>(null);
  readonly isLocatingCurrentPosition = signal(false);
  readonly locationError = signal<string | null>(null);
  readonly devicePositionNotice = signal<string | null>(null);
  readonly selectedLocation = signal<WorkLocationPoint | null>(null);

  private mapInstance: any = null;
  private markerInstance: any = null;
  private circleInstance: any = null;
  /** Detected device position — deliberately separate from the draggable selection marker. */
  private currentPositionMarker: any = null;
  private accuracyCircle: any = null;
  private initialized = false;
  private destroyed = false;

  /** Monotonic token; stale async work from an older attempt is ignored. */
  private attemptId = 0;
  private mapStartedAt = 0;
  private mapReady = false;
  private tilesLoaded = 0;
  private tileErrors = 0;
  private providerCode: number | null = null;
  private mapReadyTimer: number | null = null;
  private resizeInvalidateTimer: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private sizeWaitCleanup: (() => void) | null = null;

  private devicePosition: DevicePosition | null = null;
  private pendingDeviceFocus = false;

  private readonly addressRequests = new Subject<WorkLocationPoint | null>();

  private readonly onDocumentVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      this.invalidateMapSize();
    }
  };

  constructor() {
    this.addressRequests
      .pipe(
        switchMap((point) => {
          if (!point) {
            return of({ message: null, loading: false });
          }

          this.isResolvingAddress.set(true);
          this.resolvedAddress.set(null);

          // Reverse geocoding requires a "Services" key; a Web Map key is rejected
          // by api.neshan.org, so skip the call and explain why instead of failing
          // silently. The subscription below always clears the loading state.
          if (!this.workLocationService.hasReverseGeocodingKey) {
            return of({ message: REVERSE_GEOCODING_NOT_CONFIGURED_MESSAGE, loading: false });
          }

          return this.workLocationService.reverseGeocode(point.lat, point.lng).pipe(
            map((address) => ({
              message: address ?? ADDRESS_UNAVAILABLE_MESSAGE,
              loading: false,
            })),
            catchError((error: unknown) => {
              // Never swallow the provider's reason: record the code in the
              // privacy-safe diagnostics and show the user an actionable message
              // (a rejected key scope, quota, network failure, ...).
              const failure = toReverseGeocodeFailure(error);
              recordMapDiagnostic('reverse_geocode_failed', {
                failure: {
                  stage: 'reverse-geocode',
                  reason: failure.reason,
                  providerCode: failure.code,
                  detail: failure.detail,
                },
              });
              return of({
                message: describeReverseGeocodeFailure(failure, this.currentHostname()),
                loading: false,
              });
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ message, loading }) => {
        this.isResolvingAddress.set(loading);
        this.resolvedAddress.set(message);
      });
  }

  ngAfterViewInit(): void {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onDocumentVisibilityChange);
    }
    this.initMap();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['radiusMeters']) {
      this.updateRadiusCircle(this.radiusMeters);
    }

    if (changes['initialLocation']) {
      this.applyInitialLocation();
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.attemptId += 1;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onDocumentVisibilityChange);
    }
    this.addressRequests.complete();
    this.destroyMap();
  }

  /**
   * Retries map loading after a failure. It is a no-op while a load is already
   * in flight, and the previous instance is always removed before a new one is
   * created, so a retry can never produce duplicate map instances.
   */
  retryMap(): void {
    if (this.destroyed || this.isMapLoading()) {
      return;
    }

    recordMapDiagnostic('map_retry_requested', { sdkVersion: NESHAN_SDK_VERSION });
    this.attemptId += 1;
    this.destroyMap();
    this.initialized = false;
    this.mapError.set(null);
    this.mapErrorHint.set(null);
    this.mapErrorCode.set(null);
    this.mapWarning.set(null);
    this.initMap();
  }

  /**
   * Moves the map to the browser-reported position and marks it with its own dot
   * and accuracy circle, leaving the selection marker under the user's control.
   * Geolocation works independently from map rendering; the reading is stored
   * and drawn as soon as the map is ready. It is never used as a fallback
   * selected work location.
   */
  useCurrentLocation(): void {
    if (this.disabled || this.isLocatingCurrentPosition()) {
      return;
    }

    this.locationError.set(null);
    this.devicePositionNotice.set(null);

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      this.locationError.set('مرورگر شما از قابلیت موقعیت مکانی پشتیبانی نمی‌کند.');
      return;
    }

    // The Geolocation API is only exposed on secure origins (HTTPS or localhost).
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      this.locationError.set(
        'دریافت موقعیت مکانی فقط روی اتصال امن (HTTPS) امکان‌پذیر است. لطفاً آدرس سایت را با https باز کنید.'
      );
      return;
    }

    this.isLocatingCurrentPosition.set(true);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        this.isLocatingCurrentPosition.set(false);
        const lat = this.roundCoordinate(position.coords.latitude);
        const lng = this.roundCoordinate(position.coords.longitude);
        const accuracy = position.coords.accuracy;

        this.devicePosition = { lat, lng, accuracy };

        if (this.mapInstance && this.mapReady) {
          this.showCurrentPosition(lat, lng, accuracy);
          this.focusMapOn(lat, lng, WORK_LOCATION_CURRENT_LOCATION_ZOOM);
          this.pendingDeviceFocus = false;
          this.devicePositionNotice.set(null);
        } else {
          this.pendingDeviceFocus = true;
          this.devicePositionNotice.set(
            this.mapError()
              ? 'موقعیت فعلی شما دریافت شد، اما نقشه در دسترس نیست. برای انتخاب محل کار، ابتدا نقشه را دوباره بارگذاری کنید.'
              : 'موقعیت فعلی شما دریافت شد؛ به‌محض آماده‌شدن نقشه روی آن نمایش داده می‌شود.'
          );
        }
      },
      (error) => {
        this.isLocatingCurrentPosition.set(false);

        const reason =
          error.code === error.PERMISSION_DENIED
            ? 'permission-denied'
            : error.code === error.POSITION_UNAVAILABLE
              ? 'position-unavailable'
              : error.code === error.TIMEOUT
                ? 'timeout'
                : 'unknown';

        // Only the failure category is recorded; coordinates are never logged.
        recordMapDiagnostic('geolocation_failed', {
          failure: { stage: 'geolocation', reason },
        });

        if (error.code === error.PERMISSION_DENIED) {
          this.locationError.set(
            'دسترسی به موقعیت مکانی رد شده است. برای استفاده از این قابلیت، از تنظیمات مرورگر اجازهٔ دسترسی به موقعیت مکانی را برای این سایت فعال کنید.'
          );
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          this.locationError.set(
            'موقعیت مکانی شما در دسترس نیست. لطفاً اتصال اینترنت یا GPS دستگاه را بررسی کنید.'
          );
        } else if (error.code === error.TIMEOUT) {
          this.locationError.set('زمان دریافت موقعیت مکانی به پایان رسید. لطفاً دوباره تلاش کنید.');
        } else {
          this.locationError.set('دریافت موقعیت مکانی با خطا مواجه شد. لطفاً دوباره تلاش کنید.');
        }
      },
      {
        enableHighAccuracy: true,
        timeout: WORK_LOCATION_GEOLOCATION_TIMEOUT_MS,
        maximumAge: 0,
      }
    );
  }

  /** Places (or moves) the selection marker; used by clicks and marker drag. */
  selectLocation(lat: number, lng: number): void {
    if (this.disabled) {
      return;
    }

    const point: WorkLocationPoint = {
      lat: this.roundCoordinate(lat),
      lng: this.roundCoordinate(lng),
    };

    this.selectedLocation.set(point);
    this.drawSelection(point);
    this.resolveAddress(point);
    this.locationChange.emit(point);
  }

  /** Clears the selection and the device-position overlays for a new registration. */
  reset(): void {
    this.clearSelection();
    this.locationError.set(null);
    this.devicePositionNotice.set(null);
    this.devicePosition = null;
    this.pendingDeviceFocus = false;

    if (this.mapInstance) {
      if (this.currentPositionMarker) {
        this.mapInstance.removeLayer(this.currentPositionMarker);
        this.currentPositionMarker = null;
      }
      if (this.accuracyCircle) {
        this.mapInstance.removeLayer(this.accuracyCircle);
        this.accuracyCircle = null;
      }
    }
  }

  /** Clears only the selected work location, keeping the map viewport intact. */
  clearSelection(): void {
    if (this.mapInstance) {
      if (this.markerInstance) {
        this.mapInstance.removeLayer(this.markerInstance);
        this.markerInstance = null;
      }
      if (this.circleInstance) {
        this.mapInstance.removeLayer(this.circleInstance);
        this.circleInstance = null;
      }
    }

    this.selectedLocation.set(null);
    this.resolvedAddress.set(null);
    this.isResolvingAddress.set(false);
    this.addressRequests.next(null);
  }

  private applyInitialLocation(): void {
    const point = this.initialLocation;

    if (!point) {
      this.clearSelection();
      return;
    }

    const current = this.selectedLocation();
    if (current && this.isSamePoint(current, point)) {
      return;
    }

    const normalized: WorkLocationPoint = {
      lat: this.roundCoordinate(point.lat),
      lng: this.roundCoordinate(point.lng),
    };

    this.selectedLocation.set(normalized);
    this.drawSelection(normalized);
    this.resolveAddress(normalized);
    this.focusMapOn(normalized.lat, normalized.lng, WORK_LOCATION_CURRENT_LOCATION_ZOOM);
  }

  private resolveAddress(point: WorkLocationPoint): void {
    this.addressRequests.next(point);
  }

  /** Host shown in key-scope errors so the missing domain is obvious. */
  private currentHostname(): string | null {
    if (typeof window === 'undefined') {
      return null;
    }
    return window.location?.hostname || null;
  }

  private isCurrentAttempt(attempt: number): boolean {
    return !this.destroyed && attempt === this.attemptId;
  }

  private initMap(): void {
    if (this.destroyed || this.initialized) {
      return;
    }

    this.initialized = true;
    const attempt = ++this.attemptId;
    this.mapStartedAt = Date.now();
    this.mapReady = false;
    this.tilesLoaded = 0;
    this.tileErrors = 0;
    this.providerCode = null;

    this.isMapLoading.set(true);
    this.mapError.set(null);
    this.mapErrorHint.set(null);
    this.mapErrorCode.set(null);
    this.mapWarning.set(null);

    recordMapDiagnostic('map_init_started', {
      attempt,
      mapStatus: 'loading',
      sdkVersion: NESHAN_SDK_VERSION,
    });

    const apiKey = environment.neshanMapApiKey?.trim();
    if (!apiKey) {
      this.failMap(attempt, {
        code: 'MAP_NOT_CONFIGURED',
        stage: 'config',
        detail: 'neshanMapApiKey is empty.',
      });
      return;
    }

    void this.initializeMap(attempt, apiKey);
  }

  private async initializeMap(attempt: number, apiKey: string): Promise<void> {
    try {
      await loadNeshanSdk(WORK_LOCATION_ASSET_LOAD_TIMEOUT_MS);
      if (!this.isCurrentAttempt(attempt)) {
        return;
      }

      recordMapDiagnostic('sdk_assets_loaded', {
        attempt,
        mapStatus: 'loading',
        sdkVersion: NESHAN_SDK_VERSION,
        elapsedMs: Date.now() - this.mapStartedAt,
      });

      const container = this.mapContainer?.nativeElement;
      if (!container) {
        this.failMap(attempt, {
          code: 'MAP_CONTAINER_SIZE',
          stage: 'container',
          detail: 'Map container element is missing.',
        });
        return;
      }

      // Wait for a real layout size: a hidden or not-yet-laid-out container
      // produces a map with broken tiles and controls.
      await this.waitForContainerSize(container, attempt);
      if (!this.isCurrentAttempt(attempt)) {
        return;
      }

      this.createMap(container, apiKey, attempt);
    } catch (error) {
      if (!this.isCurrentAttempt(attempt)) {
        return;
      }
      this.failMap(attempt, this.classifyInitError(error));
    }
  }

  private classifyInitError(error: unknown): MapFailureInfo {
    if (error instanceof NeshanAssetLoadError) {
      const failure = error.failure;
      let code: MapFailureCode;
      switch (failure.stage) {
        case 'css':
          code = 'MAP_SDK_CSS_FAILED';
          break;
        case 'timeout':
          code = 'MAP_SDK_TIMEOUT';
          break;
        case 'global':
          code = 'MAP_SDK_GLOBAL_MISSING';
          break;
        case 'script':
        case 'unavailable':
        default:
          code = 'MAP_SDK_SCRIPT_FAILED';
          break;
      }
      return {
        code,
        stage: `assets:${failure.stage}`,
        detail: failure.detail,
      };
    }

    if (error instanceof MapContainerSizeError) {
      return { code: 'MAP_CONTAINER_SIZE', stage: 'container', detail: error.message };
    }

    return {
      code: 'MAP_INIT_FAILED',
      stage: 'map-init',
      providerCode: extractProviderErrorCode(error),
      detail: error instanceof Error ? error.message : String(error),
    };
  }

  private waitForContainerSize(container: HTMLElement, attempt: number): Promise<void> {
    if (this.hasValidContainerSize(container)) {
      return Promise.resolve();
    }

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let observer: ResizeObserver | null = null;
      let interval = 0;
      let timeout = 0;
      let cancel: () => void = () => undefined;

      const cleanup = (): void => {
        if (interval) window.clearInterval(interval);
        if (timeout) window.clearTimeout(timeout);
        observer?.disconnect();
        if (this.sizeWaitCleanup === cancel) {
          this.sizeWaitCleanup = null;
        }
      };

      const succeed = (): void => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve();
      };

      const fail = (error: Error): void => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      };

      cancel = (): void => fail(new MapContainerSizeError('Map initialization was cancelled.'));

      const check = (): void => {
        if (settled) return;
        if (!this.isCurrentAttempt(attempt)) {
          cancel();
          return;
        }
        if (this.hasValidContainerSize(container)) {
          succeed();
        }
      };

      this.sizeWaitCleanup = cancel;

      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(check);
        observer.observe(container);
      }
      interval = window.setInterval(check, 100);
      timeout = window.setTimeout(
        () => fail(new MapContainerSizeError('Map container has zero size.')),
        WORK_LOCATION_CONTAINER_SIZE_TIMEOUT_MS
      );

      check();
    });
  }

  private hasValidContainerSize(container: HTMLElement | null | undefined): boolean {
    if (!container) {
      return false;
    }
    // Unit-test stubs have no layout API; treat them as visible.
    if (typeof container.getBoundingClientRect !== 'function') {
      return true;
    }
    const rect = container.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  private createMap(container: HTMLDivElement, apiKey: string, attempt: number): void {
    let map: any;
    try {
      map = L.map(container, {
        key: apiKey,
        maptype: 'neshan',
        poi: true,
        traffic: false,
        center: WORK_LOCATION_MAP_CENTER,
        zoom: WORK_LOCATION_DEFAULT_ZOOM,
      });
    } catch (error) {
      this.failMap(attempt, {
        code: 'MAP_INIT_FAILED',
        stage: 'map-create',
        providerCode: extractProviderErrorCode(error),
        detail: error instanceof Error ? error.message : String(error),
      });
      return;
    }

    if (!this.isCurrentAttempt(attempt)) {
      try {
        map?.remove?.();
      } catch {
        // The stale instance is already unusable.
      }
      return;
    }

    this.mapInstance = map;

    recordMapDiagnostic('map_created', {
      attempt,
      mapStatus: 'loading',
      sdkVersion: NESHAN_SDK_VERSION,
      elapsedMs: Date.now() - this.mapStartedAt,
    });

    // The official Neshan SDK renders the Neshan basemap itself (host, tile
    // encoding and styling are owned by the SDK), so no manual tile URL is
    // configured here.
    map.on('tileload', () => this.handleTileLoad(attempt));
    map.on('tileerror', (event: any) => this.handleTileError(attempt, event));
    map.on('load', () => this.handleTileLoad(attempt));
    map.on('error', (event: any) => this.handleMapError(attempt, event));
    map.on('click', (event: any) => {
      this.selectLocation(event.latlng.lat, event.latlng.lng);
    });

    this.observeContainerResize(container);
    this.scheduleMapReadyTimeout(attempt);
  }

  private handleTileLoad(attempt: number): void {
    if (!this.isCurrentAttempt(attempt) || !this.mapInstance) {
      return;
    }

    this.tilesLoaded += 1;
    if (this.mapReady) {
      return;
    }

    this.mapReady = true;
    this.clearMapReadyTimer();
    this.isMapLoading.set(false);

    recordMapDiagnostic('map_ready', {
      attempt,
      mapStatus: 'ready',
      sdkVersion: NESHAN_SDK_VERSION,
      elapsedMs: Date.now() - this.mapStartedAt,
    });

    // A container that was resized while the SDK loaded keeps a stale size,
    // which shows only part of the map. Recompute once after mounting.
    window.setTimeout(() => {
      if (this.isCurrentAttempt(attempt)) {
        this.invalidateMapSize();
      }
    }, 0);

    this.renderMapOverlays();
  }

  private handleTileError(attempt: number, event: any): void {
    if (!this.isCurrentAttempt(attempt) || !this.mapInstance) {
      return;
    }

    this.tileErrors += 1;

    if (this.tileErrors === 1) {
      recordMapDiagnostic('tile_load_failed', {
        attempt,
        mapStatus: this.mapReady ? 'ready' : 'loading',
        sdkVersion: NESHAN_SDK_VERSION,
        failure: {
          stage: 'tiles',
          reason: 'tileerror',
          resourceHost: hostnameOfUrl(event?.tile?.src),
          detail: event?.error?.message ?? 'Tile image request failed.',
        },
      });
    }

    if (this.mapReady) {
      // A tile failure after the map rendered does not make it unusable: the
      // user can still move the viewport or choose a point. Show a non-blocking
      // warning instead of covering the map with an error overlay.
      this.mapWarning.set(TILE_WARNING_MESSAGE);
      return;
    }

    // Several failed tiles and not a single success usually means the key
    // scope/domain or the network is blocking the tile server; fail fast.
    if (this.tilesLoaded === 0 && this.tileErrors >= 3) {
      this.failMap(attempt, {
        code: 'MAP_TILE_BLOCKED',
        stage: 'tiles',
        providerCode: this.providerCode,
        detail: `No tile loaded after ${this.tileErrors} tile errors.`,
      });
    }
  }

  private handleMapError(attempt: number, event: any): void {
    if (!this.isCurrentAttempt(attempt) || !this.mapInstance) {
      return;
    }

    const providerCode = extractProviderErrorCode(
      event?.code,
      event?.status,
      event?.message,
      event?.error
    );
    if (providerCode !== null) {
      this.providerCode = providerCode;
    }

    recordMapDiagnostic('map_error', {
      attempt,
      mapStatus: this.mapReady ? 'ready' : 'loading',
      sdkVersion: NESHAN_SDK_VERSION,
      failure: {
        stage: 'sdk',
        reason: 'map-error',
        providerCode,
        detail: event?.message ?? event?.error?.message ?? null,
      },
    });

    if (this.mapReady) {
      this.mapWarning.set(TILE_WARNING_MESSAGE);
      return;
    }

    this.failMap(attempt, {
      code: 'MAP_PROVIDER_ERROR',
      stage: 'sdk',
      providerCode,
      detail: event?.message ?? event?.error?.message ?? 'The map SDK reported an error.',
    });
  }

  private scheduleMapReadyTimeout(attempt: number): void {
    this.clearMapReadyTimer();
    this.mapReadyTimer = window.setTimeout(() => {
      if (!this.isCurrentAttempt(attempt) || this.mapReady || !this.mapInstance) {
        return;
      }

      // Background tabs/phones pause image loading; do not fail a hidden page.
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        this.scheduleMapReadyTimeout(attempt);
        return;
      }

      const blocked = this.tileErrors > 0;
      this.failMap(attempt, {
        code: blocked ? 'MAP_TILE_BLOCKED' : 'MAP_TILE_TIMEOUT',
        stage: 'tiles',
        providerCode: this.providerCode,
        detail: `Map was not ready within ${WORK_LOCATION_MAP_READY_TIMEOUT_MS} ms (tileErrors=${this.tileErrors}).`,
      });
    }, WORK_LOCATION_MAP_READY_TIMEOUT_MS);
  }

  private clearMapReadyTimer(): void {
    if (this.mapReadyTimer !== null) {
      window.clearTimeout(this.mapReadyTimer);
      this.mapReadyTimer = null;
    }
  }

  private renderMapOverlays(): void {
    const point = this.selectedLocation();
    if (point) {
      this.drawSelection(point);
      this.focusMapOn(point.lat, point.lng, WORK_LOCATION_CURRENT_LOCATION_ZOOM);
    }

    const device = this.devicePosition;
    if (device) {
      this.showCurrentPosition(device.lat, device.lng, device.accuracy);
      if (this.pendingDeviceFocus && !point) {
        this.focusMapOn(device.lat, device.lng, WORK_LOCATION_CURRENT_LOCATION_ZOOM);
      }
      this.pendingDeviceFocus = false;
      this.devicePositionNotice.set(null);
    }
  }

  private failMap(attempt: number, failure: MapFailureInfo): void {
    if (!this.isCurrentAttempt(attempt)) {
      return;
    }

    const described = describeMapFailure(failure, { hostname: this.currentHostname() });

    recordMapDiagnostic('map_init_failed', {
      attempt,
      mapStatus: 'error',
      sdkVersion: NESHAN_SDK_VERSION,
      elapsedMs: this.mapStartedAt ? Date.now() - this.mapStartedAt : undefined,
      failure: {
        stage: failure.stage,
        reason: failure.code,
        providerCode: failure.providerCode ?? null,
        detail: failure.detail ?? null,
      },
    });

    // Invalidate pending async work before tearing the map down so its
    // callbacks cannot create a second instance after this failure.
    this.attemptId += 1;
    this.destroyMap();
    this.initialized = false;
    this.isMapLoading.set(false);
    this.mapError.set(described.message);
    this.mapErrorHint.set(described.hint);
    this.mapErrorCode.set(described.code);
  }

  private observeContainerResize(container: HTMLElement): void {
    this.disconnectResizeObserver();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    this.resizeObserver = new ResizeObserver(() => this.scheduleInvalidateSize());
    this.resizeObserver.observe(container);
  }

  private disconnectResizeObserver(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
  }

  private scheduleInvalidateSize(): void {
    if (this.resizeInvalidateTimer !== null) {
      return;
    }
    this.resizeInvalidateTimer = window.setTimeout(() => {
      this.resizeInvalidateTimer = null;
      this.invalidateMapSize();
    }, 50);
  }

  private invalidateMapSize(): void {
    if (!this.mapInstance) {
      return;
    }
    const container = this.mapContainer?.nativeElement;
    if (!this.hasValidContainerSize(container)) {
      return;
    }
    try {
      if (typeof this.mapInstance.invalidateSize === 'function') {
        this.mapInstance.invalidateSize();
      }
    } catch {
      // A failing resize call must never break the page.
    }
  }

  private destroyMap(): void {
    this.clearMapReadyTimer();
    if (this.sizeWaitCleanup) {
      const cancel = this.sizeWaitCleanup;
      this.sizeWaitCleanup = null;
      cancel();
    }
    this.disconnectResizeObserver();
    if (this.resizeInvalidateTimer !== null) {
      window.clearTimeout(this.resizeInvalidateTimer);
      this.resizeInvalidateTimer = null;
    }

    if (this.mapInstance) {
      try {
        this.mapInstance.remove();
      } catch {
        // The container may already be removed by Angular.
      }
    }

    this.mapInstance = null;
    this.markerInstance = null;
    this.circleInstance = null;
    this.currentPositionMarker = null;
    this.accuracyCircle = null;
    this.mapReady = false;
    this.tilesLoaded = 0;
    this.tileErrors = 0;
    this.providerCode = null;
  }

  private drawSelection(point: WorkLocationPoint): void {
    if (!this.mapInstance) {
      return;
    }

    const latLng: [number, number] = [point.lat, point.lng];

    if (this.markerInstance) {
      this.markerInstance.setLatLng(latLng);
    } else {
      this.markerInstance = L.marker(latLng, { draggable: true }).addTo(this.mapInstance);
      this.markerInstance.on('dragend', (event: any) => {
        const position = event.target.getLatLng();
        this.selectLocation(position.lat, position.lng);
      });
    }

    this.updateRadiusCircle(this.radiusMeters);
  }

  private updateRadiusCircle(radius: number | null): void {
    const location = this.selectedLocation();

    if (
      !location ||
      !this.mapInstance ||
      radius === null ||
      !Number.isFinite(radius) ||
      radius < WORK_LOCATION_MIN_RADIUS_METERS ||
      radius > WORK_LOCATION_MAX_RADIUS_METERS
    ) {
      if (this.circleInstance && this.mapInstance) {
        this.mapInstance.removeLayer(this.circleInstance);
        this.circleInstance = null;
      }
      return;
    }

    if (this.circleInstance) {
      this.circleInstance.setLatLng([location.lat, location.lng]);
      this.circleInstance.setRadius(radius);
    } else {
      this.circleInstance = L.circle([location.lat, location.lng], {
        color: '#2563eb',
        fillColor: '#3b82f6',
        fillOpacity: 0.2,
        radius,
      }).addTo(this.mapInstance);
    }
  }

  /**
   * Renders the detected position as a blue dot (vector circle marker, so it
   * cannot be confused with the pin icon of the selection marker) plus a circle
   * whose radius is the accuracy reported by the browser.
   */
  private showCurrentPosition(lat: number, lng: number, accuracy: number): void {
    if (!this.mapInstance) {
      return;
    }

    const point: [number, number] = [lat, lng];

    if (this.currentPositionMarker) {
      this.currentPositionMarker.setLatLng(point);
    } else {
      this.currentPositionMarker = L.circleMarker(point, {
        radius: 7,
        color: '#ffffff',
        weight: 3,
        fillColor: '#2563eb',
        fillOpacity: 1,
        interactive: false,
      }).addTo(this.mapInstance);
    }

    if (Number.isFinite(accuracy) && accuracy > 0) {
      if (this.accuracyCircle) {
        this.accuracyCircle.setLatLng(point);
        this.accuracyCircle.setRadius(accuracy);
      } else {
        this.accuracyCircle = L.circle(point, {
          radius: accuracy,
          color: '#2563eb',
          weight: 1,
          fillColor: '#3b82f6',
          fillOpacity: 0.12,
          interactive: false,
        }).addTo(this.mapInstance);
      }
    }
  }

  private focusMapOn(lat: number, lng: number, zoom: number): void {
    if (!this.mapInstance) {
      return;
    }

    if (typeof this.mapInstance.flyTo === 'function') {
      this.mapInstance.flyTo([lat, lng], zoom, { animate: true, duration: 0.8 });
    } else {
      this.mapInstance.setView([lat, lng], zoom);
    }
  }

  private roundCoordinate(value: number): number {
    return parseFloat(value.toFixed(6));
  }

  private isSamePoint(a: WorkLocationPoint, b: WorkLocationPoint): boolean {
    return a.lat === b.lat && a.lng === b.lng;
  }
}
