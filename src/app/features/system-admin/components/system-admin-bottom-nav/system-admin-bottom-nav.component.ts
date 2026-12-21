import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NotificationService } from '../../../notifications/services/notification.service';
import { MobileNavDrawerComponent, MobileDrawerNavItem } from '../../../../shared/components/mobile-nav-drawer/mobile-nav-drawer.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';

interface BottomNavItem {
  label: string;
  route: string;
  icon: string;
  badge?: number;
}

@Component({
  selector: 'app-system-admin-bottom-nav',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive, MobileNavDrawerComponent, PersianDigitsPipe],
  template: `
    <nav
      class="fixed inset-x-0 bottom-0 z-30 flex items-stretch justify-around border-t border-slate-200 bg-white/95 px-1 pb-[max(env(safe-area-inset-bottom),0.25rem)] backdrop-blur md:hidden"
    >
      <a
        *ngFor="let item of primaryItems()"
        [routerLink]="item.route"
        routerLinkActive="text-blue-600 font-semibold"
        class="relative flex min-h-[48px] flex-1 flex-col items-center justify-center gap-1 overflow-hidden px-1 py-2 text-[11px] font-medium text-slate-500 transition-colors whitespace-nowrap"
      >
        <span class="relative flex h-5 w-5 items-center justify-center">
          <svg *ngIf="item.icon === 'dashboard'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>
          <svg *ngIf="item.icon === 'centers'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18M5 21V7l7-4 7 4v14M9 9h1m4 0h1m-6 4h1m4 0h1m-6 4h1m4 0h1"/></svg>
          <svg *ngIf="item.icon === 'notifications'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
          <svg *ngIf="item.icon === 'settings'" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>

          <span
            *ngIf="item.badge && item.badge > 0"
            class="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[9px] font-bold text-white ring-2 ring-white"
          >
            {{ item.badge | persianDigits }}
          </span>
        </span>
        <span class="max-w-full truncate">{{ item.label }}</span>
      </a>

      <!-- 5th Item: "More" Menu Toggle -->
      <button
        type="button"
        (click)="openMoreDrawer()"
        class="relative flex min-h-[48px] flex-1 flex-col items-center justify-center gap-1 overflow-hidden px-1 py-2 text-[11px] font-medium text-slate-500 transition-colors hover:text-slate-700 cursor-pointer whitespace-nowrap"
        aria-label="سایر بخش‌ها"
      >
        <span class="relative flex h-5 w-5 items-center justify-center">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="1"/>
            <circle cx="19" cy="12" r="1"/>
            <circle cx="5" cy="12" r="1"/>
          </svg>
        </span>
        <span class="max-w-full truncate">بیشتر</span>
      </button>
    </nav>

    <!-- Drawer with quick admin shortcuts and logout -->
    <app-mobile-nav-drawer
      [isOpen]="isMoreOpen()"
      title="منوی مدیر سیستم"
      [items]="drawerItems()"
      (close)="closeMoreDrawer()"
    ></app-mobile-nav-drawer>
  `,
})
export class SystemAdminBottomNavComponent {
  private readonly notificationService = inject(NotificationService);

  readonly isMoreOpen = signal(false);
  readonly unreadCount = this.notificationService.unreadCount;

  readonly primaryItems = computed<BottomNavItem[]>(() => [
    { label: 'داشبورد', route: '/system-admin/dashboard', icon: 'dashboard' },
    { label: 'مراکز', route: '/system-admin/centers', icon: 'centers' },
    { label: 'پیام‌ها', route: '/system-admin/notifications', icon: 'notifications', badge: this.unreadCount() },
    { label: 'تنظیمات', route: '/system-admin/settings', icon: 'settings' },
  ]);

  readonly drawerItems = computed<MobileDrawerNavItem[]>(() => [
    { label: 'ثبت مرکز جدید', route: '/system-admin/centers/create', icon: 'centers' },
    { label: 'مشاهده لیست مراکز', route: '/system-admin/centers', icon: 'centers' },
    { label: 'تنظیمات و مشخصات سیستم', route: '/system-admin/settings', icon: 'settings' },
  ]);

  openMoreDrawer(): void {
    this.isMoreOpen.set(true);
  }

  closeMoreDrawer(): void {
    this.isMoreOpen.set(false);
  }
}
