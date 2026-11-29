import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { CurrentUserDto } from './auth.models';
import { AuthApiService } from './auth-api.service';
import { AuthService } from './auth.service';
import { authInterceptor } from './auth.interceptor';
import { SystemAdminDashboardComponent } from '../../features/system-admin/pages/dashboard/system-admin-dashboard.component';
import { SystemAdminDataService } from '../../features/system-admin/services/system-admin-data.service';
import { DashboardService } from '../../features/system-admin/services/dashboard.service';
import { OrganizationService } from '../../features/organizations/services/organization.service';

describe('Authenticated User Information Flow', () => {
  let authService: AuthService;
  let authApiService: AuthApiService;
  let httpMock: HttpTestingController;
  let router: Router;

  const mockUser: CurrentUserDto = {
    id: '1f3aa1c6-4943-47ce-941e-e6288df133c2',
    firstName: 'مولود',
    lastName: 'ناصرالمعمارین',
    phoneNumber: '09376421351',
    roles: ['SystemAdmin'],
    organizationId: null,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [SystemAdminDashboardComponent],
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'login', component: class DummyComponent {} },
        ]),
        {
          provide: SystemAdminDataService,
          useValue: {
            stats: () => ({ totalCenters: 10, activeCenters: 8, totalManagers: 5, totalEmployees: 100, newCentersThisMonth: 2 }),
            getRecentCenters: () => [],
            getRecentActivity: () => [],
          },
        },
        // The dashboard loads its own data; stub it so these tests only exercise the auth flow.
        {
          provide: DashboardService,
          useValue: {
            getOverview: () => of(null),
            getRecentActivities: () => of([]),
          },
        },
        {
          provide: OrganizationService,
          useValue: {
            getRecentOrganizations: () => of([]),
          },
        },
      ],
    });

    authService = TestBed.inject(AuthService);
    authApiService = TestBed.inject(AuthApiService);
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);

    // Reset local session state without issuing a logout request the test would
    // have to answer (a pending request fails httpMock.verify() in afterEach).
    authService.clearClientSession();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should attach Authorization Bearer header when token exists', () => {
    authService.saveAuthentication('my-test-jwt-token');

    authApiService.getCurrentUser().subscribe((res) => {
      expect(res).toEqual(mockUser);
    });

    const req = httpMock.expectOne('https://localhost:7151/api/auth/me');
    expect(req.request.headers.has('Authorization')).toBe(true);
    expect(req.request.headers.get('Authorization')).toBe('Bearer my-test-jwt-token');

    req.flush(mockUser);
  });

  it('should logout and redirect to /login when /api/auth/me returns 401 Unauthorized', () => {
    authService.saveAuthentication('expired-jwt-token');
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    authService.getCurrentUser().subscribe((res) => {
      expect(res).toBeNull();
    });

    const req = httpMock.expectOne('https://localhost:7151/api/auth/me');
    req.flush('Unauthorized', { status: 401, statusText: 'Unauthorized' });

    // The 401 handler also asks the backend to end the session; complete that
    // request so the logout finalizer can clear local state.
    const logoutReq = httpMock.expectOne('https://localhost:7151/api/auth/logout');
    logoutReq.flush({});

    expect(authService.token()).toBeNull();
    expect(authService.userDetails()).toBeNull();
    expect(navigateSpy).toHaveBeenCalledWith(['/login']);
  });

  it('should display First Name + Last Name and the avatar initial on SystemAdminDashboardComponent', () => {
    authService.saveAuthentication('valid-jwt-token');

    const fixture: ComponentFixture<SystemAdminDashboardComponent> = TestBed.createComponent(
      SystemAdminDashboardComponent
    );
    fixture.detectChanges();

    const req = httpMock.expectOne('https://localhost:7151/api/auth/me');
    req.flush(mockUser);
    fixture.detectChanges();

    const compiled: HTMLElement = fixture.nativeElement;
    const normalizedText = (compiled.textContent || '').replace(/\s+/g, ' ');
    expect(normalizedText).toContain('سلام، مولود ناصرالمعمارین');
    expect(fixture.componentInstance.avatarInitial()).toBe('م');

    fixture.destroy();
  });
});
