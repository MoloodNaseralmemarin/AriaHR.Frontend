import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';

/**
 * Functional guard that protects routes requiring authentication.
 *
 * A token that is missing or past its expiry cannot open a dashboard, so an
 * expired session is cleared here before the page renders.
 */
export const authGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (authService.isAuthenticated() && !authService.isTokenExpired()) {
    return true;
  }

  authService.clearClientSession();
  return router.createUrlTree(['/login']);
};
