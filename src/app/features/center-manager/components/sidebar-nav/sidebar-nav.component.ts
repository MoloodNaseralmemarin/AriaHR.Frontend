import { Component, OnInit, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../../../core/auth/auth.service';
import { NotificationService } from '../../../notifications/services/notification.service';
import { LogoutButtonComponent } from '../../../../shared/components/logout-button/logout-button.component';
import { PersianDigitsPipe } from '../../../../shared/pipes/persian-digits.pipe';
import { ProfileImageComponent } from '../../../../shared/components/profile-image/profile-image.component';

interface NavItem {
  label: string;
  route: string;
  icon: string;
  badge?: number;
}

@Component({
  selector: 'app-sidebar-nav',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive, LogoutButtonComponent, PersianDigitsPipe, ProfileImageComponent],
  template: `
    <aside
      class="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-l border-slate-200 bg-white md:flex"
    >
      <div class="flex items-center gap-3 border-b border-slate-100 px-5 py-5">
        <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-sm font-bold text-white shadow-sm">
          A
        </div>
        <div>
          <p class="text-sm font-bold text-slate-800">آریا اچ‌آر</p>
          <p class="text-xs font-medium text-slate-400">پنل مدیر مرکز</p>
        </div>
      </div>

      <nav class="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        <a
          *ngFor="let item of navItems()"
          [routerLink]="item.route"
          routerLinkActive="bg-blue-50 text-blue-700 font-semibold"
          [routerLinkActiveOptions]="{ exact: false }"
          class="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-800"
        >
          <div class="flex items-center gap-3">
            <span class="flex h-5 w-5 items-center justify-center">
              <svg *ngIf="item.icon === 'dashboard'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>
              <svg *ngIf="item.icon === 'employees'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
              <svg *ngIf="item.icon === 'attendance'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
              <svg *ngIf="item.icon === 'shifts'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>
              <svg *ngIf="item.icon === 'leave-requests'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              <svg *ngIf="item.icon === 'leave-categories'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="M8 7h6"/><path d="M8 11h8"/></svg>
              <svg *ngIf="item.icon === 'work-location'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
              <svg *ngIf="item.icon === 'reports'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="6"/><rect x="12" y="8" width="3" height="10"/><rect x="17" y="5" width="3" height="13"/></svg>
              <svg *ngIf="item.icon === 'notifications'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
              <svg *ngIf="item.icon === 'settings'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            </span>
            <span>{{ item.label }}</span>
          </div>

          <span
            *ngIf="item.badge && item.badge > 0"
            class="flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1.5 text-[11px] font-bold text-white"
          >
            {{ item.badge | persianDigits }}
          </span>
        </a>
      </nav>

      <div class="border-t border-slate-100 px-4 py-4 space-y-2">
        <div class="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
          <div class="flex items-center gap-2.5 min-w-0">
            <app-profile-image
              [imageUrl]="profileImageUrl()"
              [initials]="avatarInitials"
              size="sm"
              [alt]="managerName"
            ></app-profile-image>
            <div class="min-w-0">
              <p class="truncate text-xs font-semibold text-slate-700">{{ managerName }}</p>
              <p class="truncate text-[11px] text-slate-400">مرکز: {{ centerName }}</p>
            </div>
          </div>
        </div>
        <app-logout-button></app-logout-button>
      </div>
    </aside>
  `,
})
export class SidebarNavComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly notificationService = inject(NotificationService);

  readonly unreadCount = this.notificationService.unreadCount;

  readonly managerNameSignal = computed(() => {
    const details = this.authService.userDetails();
    if (details) {
      const first = details.firstName ? details.firstName.trim() : '';
      const last = details.lastName ? details.lastName.trim() : '';
      const full = `${first} ${last}`.trim();
      if (full) {
        return full;
      }
    }

    const user = this.authService.currentUser();
    if (user && user.fullName && user.fullName.trim()) {
      return user.fullName.trim();
    }

    return 'مدیر مرکز';
  });

  get managerName(): string {
    return this.managerNameSignal();
  }

  readonly centerNameSignal = computed(() => {
    const details = this.authService.userDetails();
    if (details && details.organizationName && details.organizationName.trim()) {
      return details.organizationName.trim();
    }
    return 'تعیین نشده';
  });

  get centerName(): string {
    return this.centerNameSignal();
  }

  readonly avatarInitialsSignal = computed(() => {
    const name = this.managerNameSignal();
    if (!name || name === 'مدیر مرکز') {
      return 'م‌ک';
    }
    const parts = name.split(' ').filter((p) => p.trim().length > 0);
    if (parts.length >= 2) {
      return `${parts[0][0]}‌${parts[1][0]}`;
    }
    return parts[0].substring(0, 2);
  });

  get avatarInitials(): string {
    return this.avatarInitialsSignal();
  }

  readonly profileImageUrl = computed(() => this.authService.userDetails()?.profileImageUrl ?? null);

  readonly navItems = computed<NavItem[]>(() => [
    { label: 'داشبورد', route: '/center-manager/dashboard', icon: 'dashboard' },
    { label: 'کارکنان', route: '/center-manager/employees', icon: 'employees' },
    { label: 'حضور و غیاب', route: '/center-manager/attendance', icon: 'attendance' },
    { label: 'شیفت‌ها', route: '/center-manager/shifts', icon: 'shifts' },
    { label: 'درخواست‌های مرخصی', route: '/center-manager/leave-requests', icon: 'leave-requests' },
    { label: 'مرخصی تشویقی', route: '/center-manager/incentive-leave', icon: 'leave-requests' },
    { label: 'درخواست‌های تغییر دستگاه', route: '/center-manager/device-replacement-requests', icon: 'device-replacement' },
    { label: 'دسته‌بندی‌های مرخصی', route: '/center-manager/leave-categories', icon: 'leave-categories' },
    { label: 'محل کار', route: '/center-manager/work-locations', icon: 'work-location' },
    { label: 'گزارش‌ها', route: '/center-manager/reports', icon: 'reports' },
    { label: 'اعلان‌ها', route: '/center-manager/notifications', icon: 'notifications', badge: this.unreadCount() },
    { label: 'تنظیمات مرکز', route: '/center-manager/settings', icon: 'settings' },
  ]);

  get items(): NavItem[] {
    return this.navItems();
  }

  ngOnInit(): void {
    if (!this.authService.userDetails()) {
      this.authService.getCurrentUser().subscribe({
        error: () => {
          // Fallback handled gracefully in computed signals
        },
      });
    }
  }

  onLogout(): void {
    this.authService.logout();
  }
}
