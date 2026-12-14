import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { EmployeeSidebarNavComponent } from '../components/employee-sidebar-nav/employee-sidebar-nav.component';
import { EmployeeBottomNavComponent } from '../components/employee-bottom-nav/employee-bottom-nav.component';
import { SessionTimerComponent } from '../../../shared/components/session-timer/session-timer.component';

@Component({
  selector: 'app-employee-layout',
  standalone: true,
  imports: [CommonModule, RouterOutlet, EmployeeSidebarNavComponent, EmployeeBottomNavComponent, SessionTimerComponent],
  template: `
    <div dir="rtl" class="flex min-h-screen bg-slate-50 text-slate-800">
      <app-employee-sidebar-nav></app-employee-sidebar-nav>

      <div class="flex min-h-screen w-full flex-1 flex-col">
        <div class="mx-auto flex w-full max-w-6xl items-center justify-end px-4 pt-4 sm:px-6 md:pt-6">
          <app-session-timer />
        </div>

        <main class="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-3 sm:px-6 md:pb-8">
          <router-outlet></router-outlet>
        </main>
      </div>

      <app-employee-bottom-nav></app-employee-bottom-nav>
    </div>
  `,
})
export class EmployeeLayoutComponent {}
