import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { SidebarNavComponent } from '../components/sidebar-nav/sidebar-nav.component';
import { BottomNavComponent } from '../components/bottom-nav/bottom-nav.component';
import { SessionTimerComponent } from '../../../shared/components/session-timer/session-timer.component';

@Component({
  selector: 'app-center-layout',
  standalone: true,
  imports: [CommonModule, RouterOutlet, SidebarNavComponent, BottomNavComponent, SessionTimerComponent],
  template: `
    <div dir="rtl" class="flex min-h-screen bg-slate-50 text-slate-800">
      <app-sidebar-nav></app-sidebar-nav>

      <div class="flex min-h-screen w-full flex-1 flex-col">
        <div class="mx-auto flex w-full max-w-6xl items-center justify-end px-4 pt-4 sm:px-6 md:pt-6">
          <app-session-timer />
        </div>

        <main class="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-3 sm:px-6 md:pb-8">
          <router-outlet></router-outlet>
        </main>
      </div>

      <app-bottom-nav></app-bottom-nav>
    </div>
  `,
})
export class CenterLayoutComponent {}
