import '@angular/compiler';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { of, throwError } from 'rxjs';

import { TrustedDeviceManagerComponent } from './trusted-device-manager.component';
import { TrustedDeviceService } from '../../../employee/services/trusted-device.service';
import { NotificationService } from '../../../../core/services/notification.service';

describe('TrustedDeviceManagerComponent (Isolated Unit Tests)', () => {
  let mockDeviceService: {
    activate: ReturnType<typeof vi.fn>;
    deactivate: ReturnType<typeof vi.fn>;
    revoke: ReturnType<typeof vi.fn>;
  };
  let mockNotifications: { showSuccess: ReturnType<typeof vi.fn> };

  function createComponent(): TrustedDeviceManagerComponent {
    const injector = Injector.create({
      providers: [
        { provide: TrustedDeviceService, useValue: mockDeviceService },
        { provide: NotificationService, useValue: mockNotifications },
      ],
    });
    let component!: TrustedDeviceManagerComponent;
    runInInjectionContext(injector, () => {
      component = new TrustedDeviceManagerComponent();
    });
    return component;
  }

  function setDeviceId(component: TrustedDeviceManagerComponent, value: string): void {
    component.onDeviceIdInput({ target: { value } } as unknown as Event);
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockDeviceService = {
      activate: vi.fn().mockReturnValue(of(undefined)),
      deactivate: vi.fn().mockReturnValue(of(undefined)),
      revoke: vi.fn().mockReturnValue(of(undefined)),
    };
    mockNotifications = { showSuccess: vi.fn() };
  });

  it('shows only valid actions per status', () => {
    const component = createComponent();

    component.status.set('Pending');
    expect(component.allowedActions()).toEqual(['activate', 'revoke']);

    component.status.set('Active');
    expect(component.allowedActions()).toEqual(['deactivate', 'revoke']);

    component.status.set('Deactivated');
    expect(component.allowedActions()).toEqual(['activate', 'revoke']);

    component.status.set('Revoked');
    expect(component.allowedActions()).toEqual([]);
  });

  it('rejects an empty device id and an action invalid for the status', () => {
    const component = createComponent();

    component.requestAction('activate');
    expect(component.pendingAction()).toBeNull();
    expect(component.errorMessage()).toBe('شناسه دستگاه را وارد کنید.');

    setDeviceId(component, 'dev-1');
    component.status.set('Revoked');
    component.requestAction('activate');
    expect(component.pendingAction()).toBeNull();
  });

  it('activates a device by id and moves the status to Active', () => {
    const component = createComponent();
    setDeviceId(component, 'dev-1');
    component.status.set('Pending');

    component.requestAction('activate');
    expect(component.pendingAction()?.action).toBe('activate');

    component.onConfirmAction();

    expect(mockDeviceService.activate).toHaveBeenCalledWith('dev-1', expect.anything());
    expect(component.status()).toBe('Active');
    expect(component.pendingAction()).toBeNull();
    expect(mockNotifications.showSuccess).toHaveBeenCalled();
  });

  it('deactivates with the optional reason and moves the status to Deactivated', () => {
    const component = createComponent();
    setDeviceId(component, 'dev-2');
    component.status.set('Active');

    component.requestAction('deactivate');
    component.onConfirmAction('  گوشی گم شد  ');

    expect(mockDeviceService.deactivate).toHaveBeenCalledWith(
      'dev-2',
      'گوشی گم شد',
      expect.anything(),
    );
    expect(component.status()).toBe('Deactivated');
  });

  it('revokes without a reason as an empty body', () => {
    const component = createComponent();
    setDeviceId(component, 'dev-3');
    component.status.set('Active');

    component.requestAction('revoke');
    component.onConfirmAction(undefined);

    expect(mockDeviceService.revoke).toHaveBeenCalledWith('dev-3', undefined, expect.anything());
    expect(component.status()).toBe('Revoked');
    expect(component.allowedActions()).toEqual([]);
  });

  it('shows the server message when a manager action fails', () => {
    mockDeviceService.activate.mockReturnValue(
      throwError(() => ({ status: 404, error: { title: 'دستگاه پیدا نشد.' } })),
    );
    const component = createComponent();
    setDeviceId(component, 'missing-id');
    component.status.set('Pending');

    component.requestAction('activate');
    component.onConfirmAction();

    expect(component.errorMessage()).toBe('دستگاه پیدا نشد.');
    expect(component.pendingAction()).toBeNull();
    expect(component.status()).toBe('Pending');
    expect(component.busy()).toBe(false);
  });

  it('cancels the confirm dialog', () => {
    const component = createComponent();
    setDeviceId(component, 'dev-1');
    component.requestAction('activate');

    component.onCancelAction();

    expect(component.pendingAction()).toBeNull();
    expect(mockDeviceService.activate).not.toHaveBeenCalled();
  });
});
