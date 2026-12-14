import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { SystemAdminSidebarNavComponent } from '../components/system-admin-sidebar-nav/system-admin-sidebar-nav.component';
import { SystemAdminBottomNavComponent } from '../components/system-admin-bottom-nav/system-admin-bottom-nav.component';
import { SessionTimerComponent } from '../../../shared/components/session-timer/session-timer.component';

@Component({
  selector: 'app-system-admin-layout',
  standalone: true,
  imports: [CommonModule, RouterOutlet, SystemAdminSidebarNavComponent, SystemAdminBottomNavComponent, SessionTimerComponent],
  template: `
    <div dir="rtl" class="flex min-h-screen bg-slate-50 text-slate-800">
      <app-system-admin-sidebar-nav></app-system-admin-sidebar-nav>

      <div class="flex min-h-screen w-full flex-1 flex-col">
        <div class="mx-auto flex w-full max-w-6xl items-center justify-end px-4 pt-4 sm:px-6 md:pt-6">
          <app-session-timer />
        </div>

        <main class="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-3 sm:px-6 md:pb-8">
          <router-outlet></router-outlet>
        </main>
      </div>

      <app-system-admin-bottom-nav></app-system-admin-bottom-nav>
    </div>
  `,
})
export class SystemAdminLayoutComponent {}
