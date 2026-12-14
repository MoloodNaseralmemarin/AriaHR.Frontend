import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterOutlet } from '@angular/router';

import { AuthService } from './core/auth/auth.service';
import { LogoutModalService } from './core/services/logout-modal.service';
import { PwaStartupService } from './core/services/pwa-startup.service';
import { SplashScreenComponent } from './shared/components/splash-screen/splash-screen.component';
import { LogoutModalComponent } from './shared/components/logout-modal/logout-modal.component';
import { ToastContainerComponent } from './shared/components/toast-container/toast-container.component';
import { SessionTimerComponent } from './shared/components/session-timer/session-timer.component';
import { SessionExpiredModalComponent } from './shared/components/session-expired-modal/session-expired-modal.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, SplashScreenComponent, LogoutModalComponent, ToastContainerComponent, SessionTimerComponent, SessionExpiredModalComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  protected readonly title = signal('AriaHR.Frontend');
  protected readonly authService = inject(AuthService);
  protected readonly pwaStartupService = inject(PwaStartupService);
  protected readonly logoutModal = inject(LogoutModalService);
  private readonly router = inject(Router);

  ngOnInit(): void {
    const isStandalone = this.pwaStartupService.isStandalone();

    if (isStandalone) {
      // 1. Standalone PWA cold start: keep a still-valid session and drop only
      //    an expired token, so reopening the app does not log the user out.
      this.authService.invalidateSessionOnStartup();

      // 2. Without a session, the login page is the only reachable screen.
      if (!this.authService.isAuthenticated()) {
        void this.router.navigate(['/login'], { replaceUrl: true });
      }
    }

    // 3. Keep splash screen visible for smooth experience (~1.6s minimum duration)
    this.pwaStartupService.dismissSplash();
  }
}
