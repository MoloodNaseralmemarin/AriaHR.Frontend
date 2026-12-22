import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';

import { environment } from '../../../../environments/environment';

type ProfileImageSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

/**
 * Authenticated profile image renderer.
 *
 * The backend profile-image endpoint requires the Bearer token, so a plain
 * `<img src>` cannot be used. This component fetches the image with Angular's
 * HttpClient (which runs through `authInterceptor`), converts the response to
 * an object URL, and revokes it again when the input changes or the component
 * is destroyed. When no URL is provided or the request fails, the supplied
 * initials are shown instead.
 */
@Component({
  selector: 'app-profile-image',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-50 font-bold text-blue-700"
      [class]="sizeClasses()"
      [attr.aria-label]="alt()"
    >
      @if (objectUrl(); as url) {
        <img
          [src]="url"
          [alt]="alt()"
          class="h-full w-full object-cover"
          (error)="handleError()"
        />
      } @else {
        <span aria-hidden="true">{{ initials() }}</span>
      }
    </span>
  `,
})
export class ProfileImageComponent {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  /** Relative or absolute URL returned by the backend. */
  readonly imageUrl = input<string | null | undefined>(null);
  /** Optional cache-busting value; change it to force a reload. */
  readonly cacheKey = input<string | number | null>(null);
  readonly alt = input<string>('تصویر پروفایل');
  readonly initials = input<string>('');
  readonly size = input<ProfileImageSize>('md');

  protected readonly objectUrl = signal<string | null>(null);
  private createdObjectUrl: string | null = null;
  private loadVersion = 0;

  constructor() {
    effect(() => {
      // Reading both inputs inside the effect makes it re-run on either change.
      const url = this.imageUrl();
      const key = this.cacheKey();
      this.load(url, key);
    });

    this.destroyRef.onDestroy(() => this.revoke());
  }

  readonly sizeClasses = computed(() => {
    switch (this.size()) {
      case 'xs':
        return 'h-7 w-7 text-[10px]';
      case 'sm':
        return 'h-9 w-9 text-xs';
      case 'lg':
        return 'h-12 w-12 text-sm';
      case 'xl':
        return 'h-20 w-20 text-2xl';
      default:
        return 'h-9 w-9 text-xs';
    }
  });

  handleError(): void {
    this.revoke();
    this.objectUrl.set(null);
  }

  private load(raw: string | null | undefined, cacheKey: string | number | null): void {
    this.revoke();
    this.objectUrl.set(null);

    if (!raw) {
      return;
    }

    const resolved = this.resolveUrl(raw);
    if (!resolved) {
      return;
    }

    if (/^(blob:|data:)/i.test(resolved)) {
      this.objectUrl.set(resolved);
      return;
    }

    const requestUrl =
      cacheKey == null
        ? resolved
        : `${resolved}${resolved.includes('?') ? '&' : '?'}v=${encodeURIComponent(String(cacheKey))}`;

    const version = ++this.loadVersion;
    this.http.get(requestUrl, { responseType: 'blob' }).subscribe({
      next: (blob) => {
        if (version !== this.loadVersion) {
          return;
        }
        if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
          return;
        }
        const created = URL.createObjectURL(blob);
        this.createdObjectUrl = created;
        this.objectUrl.set(created);
      },
      error: () => {
        if (version !== this.loadVersion) {
          return;
        }
        this.objectUrl.set(null);
      },
    });
  }

  private revoke(): void {
    if (this.createdObjectUrl && typeof URL !== 'undefined') {
      URL.revokeObjectURL(this.createdObjectUrl);
    }
    this.createdObjectUrl = null;
  }

  private resolveUrl(relativePath: string): string | null {
    if (/^(https?:)?\/\//i.test(relativePath)) {
      return relativePath;
    }
    const base = environment.apiUrl.replace(/\/+$/, '');
    if (!base) {
      return relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
    }
    return `${base}${relativePath.startsWith('/') ? '' : '/'}${relativePath}`;
  }
}
