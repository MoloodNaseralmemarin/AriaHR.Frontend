import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VerifyOtpPageComponent } from './verify-otp-page.component';
import { AuthService } from '../../../../core/auth/auth.service';
import { TrustedDeviceFlowService } from '../../../employee/services/trusted-device-flow.service';
import { Router, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { vi } from 'vitest';

describe('VerifyOtpPageComponent (OTP flow & LTR alignment)', () => {
  let component: VerifyOtpPageComponent;
  let fixture: ComponentFixture<VerifyOtpPageComponent>;
  let mockAuthService: { verifyOtp: any; resendOtp: any; getDefaultDashboardRoute: any };
  let mockTrustedDeviceFlow: { ensureDevice: any; persistForAuthenticatedUser: any };
  let navigateSpy: any;
  const mockDevice = {
    deviceId: 'test-device-thumbprint',
    deviceName: 'Chrome on Windows',
    platform: 'web',
    publicKeyPem: '-----BEGIN PUBLIC KEY-----\\nTEST\\n-----END PUBLIC KEY-----',
    keyAlgorithm: 'RS256',
    keyId: 'test-device-thumbprint',
    status: 'Active',
    createdAtUtc: '2026-12-24T00:00:00.000Z',
  };

  beforeEach(async () => {
    // The page only works when the login flow handed it a mobile number.
    history.replaceState({ mobileNumber: '09123456789' }, '');

    mockAuthService = {
      verifyOtp: vi.fn().mockReturnValue(of({ success: true })),
      resendOtp: vi.fn().mockReturnValue(of({ success: true })),
      getDefaultDashboardRoute: vi.fn().mockReturnValue('/employee/dashboard'),
    };
    mockTrustedDeviceFlow = {
      ensureDevice: vi.fn().mockResolvedValue(mockDevice),
      persistForAuthenticatedUser: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [VerifyOtpPageComponent],
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        {
          provide: TrustedDeviceFlowService,
          useValue: mockTrustedDeviceFlow,
        },
        provideRouter([]),
      ],
    }).compileComponents();

    navigateSpy = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(VerifyOtpPageComponent);
    component = fixture.componentInstance;
    // Submit-button clicks only dispatch a form submission while the form is in the document.
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    fixture.nativeElement.remove();
    history.replaceState(null, '');
    vi.restoreAllMocks();
  });

  it('should create component', () => {
    expect(component).toBeTruthy();
  });

  it('should display the masked mobile number in Persian digits', () => {
    expect(component.mobileNumber()).toBe('09123456789');
    expect(component.maskedMobileNumber()).toBe('۰۹۱۲••••۷۸۹');
    expect(fixture.nativeElement.textContent).not.toContain('09123456789');
  });

  it('should redirect to /login when no mobile number was provided', () => {
    history.replaceState(null, '');
    navigateSpy.mockClear();

    const redirectFixture = TestBed.createComponent(VerifyOtpPageComponent);
    redirectFixture.detectChanges();

    expect(navigateSpy).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
    expect(redirectFixture.componentInstance.mobileNumber()).toBe('');
    expect(redirectFixture.nativeElement.querySelector('input')).toBeNull();
  });

  it('should redirect to /login when the provided mobile number is invalid', () => {
    history.replaceState({ mobileNumber: '12345' }, '');
    navigateSpy.mockClear();

    TestBed.createComponent(VerifyOtpPageComponent).detectChanges();

    expect(navigateSpy).toHaveBeenCalledWith(['/login'], { replaceUrl: true });
  });

  it('should navigate back to /login from the edit action', () => {
    component.onChangeMobileNumber();

    expect(navigateSpy).toHaveBeenCalledWith(['/login']);
  });

  it('should render 4 input elements with LTR dir attribute', () => {
    const inputs: HTMLInputElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('input')
    );
    expect(inputs.length).toBe(4);
    inputs.forEach((input) => {
      expect(input.getAttribute('dir')).toBe('ltr');
    });
  });

  it('Test A & Fresh Entry: should auto-verify when typing 2565 fresh from index 0 to 3', async () => {
    const inputs: HTMLInputElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('input')
    );

    const code = ['2', '5', '6', '5'];
    for (let i = 0; i < 4; i++) {
      inputs[i].focus();
      inputs[i].value = code[i];
      inputs[i].dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    await fixture.whenStable();
    expect(mockAuthService.verifyOtp).toHaveBeenCalledTimes(1);
    expect(mockAuthService.verifyOtp).toHaveBeenCalledWith('09123456789', '2565', mockDevice);
    // A successful verification clears the boxes while navigating to the dashboard.
    expect(component.digits()).toEqual(['', '', '', '']);
  });

  it('Test B & Persian OTP: should accept Persian digits and verify the normalized ASCII payload', async () => {
    const inputs: HTMLInputElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('input')
    );

    const pDigits = ['۲', '۵', '۶', '۵'];
    for (let i = 0; i < 4; i++) {
      inputs[i].focus();
      inputs[i].value = pDigits[i];
      inputs[i].dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    await fixture.whenStable();
    // Any digit script is accepted and normalized to ASCII for the API payload.
    expect(mockAuthService.verifyOtp).toHaveBeenCalledWith('09123456789', '2565', mockDevice);
    expect(component.digits()).toEqual(['', '', '', '']);
  });

  it('should accept Arabic-Indic digits typed into the boxes', async () => {
    const inputs: HTMLInputElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('input')
    );

    const arabicDigits = ['٧', '٨', '٩', '٠'];
    for (let i = 0; i < 4; i++) {
      inputs[i].focus();
      inputs[i].value = arabicDigits[i];
      inputs[i].dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    await fixture.whenStable();
    expect(mockAuthService.verifyOtp).toHaveBeenCalledWith('09123456789', '7890', mockDevice);
    expect(component.digits()).toEqual(['', '', '', '']);
  });

  it('Test C & D: should NOT auto-verify while editing after a failed OTP verification', async () => {
    mockAuthService.verifyOtp.mockReturnValueOnce(of({ success: false, message: 'کد اشتباه است' }));

    const inputs: HTMLInputElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('input')
    );

    // Initial fresh entry 1234 -> fails
    const initialCode = ['1', '2', '3', '4'];
    for (let i = 0; i < 4; i++) {
      inputs[i].focus();
      inputs[i].value = initialCode[i];
      inputs[i].dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    await fixture.whenStable();
    expect(mockAuthService.verifyOtp).toHaveBeenCalledTimes(1);
    expect(mockAuthService.verifyOtp).toHaveBeenCalledWith('09123456789', '1234', mockDevice);
    expect(component.submitState()).toBe('error');
    expect(component.hasFailedAttempt()).toBe(true);

    // Reset spy call count
    mockAuthService.verifyOtp.mockClear();

    // User edits digit 1 from 2 to 5 -> [1, 5, 3, 4]
    inputs[1].focus();
    inputs[1].value = '5';
    inputs[1].dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(component.digits()).toEqual(['1', '5', '3', '4']);
    expect(mockAuthService.verifyOtp).not.toHaveBeenCalled();

    // User edits digit 2 from 3 to 6 -> [1, 5, 6, 4]
    inputs[2].focus();
    inputs[2].value = '6';
    inputs[2].dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(component.digits()).toEqual(['1', '5', '6', '4']);
    expect(mockAuthService.verifyOtp).not.toHaveBeenCalled();

    // User edits digit 3 from 4 to 5 -> [1, 5, 6, 5]
    inputs[3].focus();
    inputs[3].value = '5';
    inputs[3].dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(component.digits()).toEqual(['1', '5', '6', '5']);
    // STILL no auto-submit during editing after failure!
    expect(mockAuthService.verifyOtp).not.toHaveBeenCalled();
  });

  it('Test E: should verify edited OTP when pressing Enter key or clicking submit button', async () => {
    mockAuthService.verifyOtp.mockReturnValueOnce(of({ success: false, message: 'کد اشتباه است' }));

    const inputs: HTMLInputElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('input')
    );

    // Initial failed attempt 1234
    for (let i = 0; i < 4; i++) {
      inputs[i].focus();
      inputs[i].value = `${i + 1}`;
      inputs[i].dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    await fixture.whenStable();
    mockAuthService.verifyOtp.mockClear();
    mockAuthService.verifyOtp.mockReturnValue(of({ success: true }));

    // User edits second digit to 5
    inputs[1].focus();
    inputs[1].value = '5';
    inputs[1].dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(mockAuthService.verifyOtp).not.toHaveBeenCalled();

    // Pressing Enter key triggers verification exactly once
    inputs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(mockAuthService.verifyOtp).toHaveBeenCalledTimes(1);
    expect(mockAuthService.verifyOtp).toHaveBeenCalledWith('09123456789', '1534', mockDevice);
  });

  it('Test F & Backspace: should move focus LEFT and clear digits correctly', () => {
    component.digits.set(['1', '2', '3', '4']);
    fixture.detectChanges();

    const inputs: HTMLInputElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('input')
    );
    inputs[3].focus();

    // Backspace when box 3 has '4'
    inputs[3].value = '';
    inputs[3].dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(component.digits()).toEqual(['1', '2', '3', '']);

    // Backspace keydown when box 3 is empty -> clear box 2 and move focus to box 2
    inputs[3].dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace' }));
    fixture.detectChanges();

    expect(document.activeElement).toBe(inputs[2]);
    expect(component.digits()).toEqual(['1', '2', '', '']);
  });

  it('Test G & Arrow Keys: ArrowRight moves index 0->1, ArrowLeft moves index 1->0', () => {
    const inputs: HTMLInputElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('input')
    );
    inputs[0].focus();

    inputs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(inputs[1]);

    inputs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(inputs[0]);
  });

  it('Test H & Paste: pasting Persian ۲۵۶۵ fills boxes in LTR order [2, 5, 6, 5] and triggers verify once', async () => {
    const inputs: HTMLInputElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('input')
    );
    inputs[0].focus();

    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true }) as any;
    pasteEvent.clipboardData = {
      getData: (format: string) => (format === 'text' || format === 'text/plain' ? '۲۵۶۵' : ''),
    };

    inputs[0].dispatchEvent(pasteEvent);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(mockAuthService.verifyOtp).toHaveBeenCalledTimes(1);
    expect(mockAuthService.verifyOtp).toHaveBeenCalledWith('09123456789', '2565', mockDevice);
    expect(component.digits()).toEqual(['', '', '', '']);
  });

  it('should offer resend after the countdown and restart it on resend', () => {
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('ارسال مجدد کد تا');

    component.digits.set(['1', '2', '3', '4']);
    component.countdown.set(0);
    fixture.detectChanges();

    const buttons = Array.from(
      fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>
    );
    const resendBtn = buttons.find((btn) => btn.textContent?.includes('ارسال مجدد کد تایید'));
    expect(resendBtn).toBeTruthy();

    resendBtn!.click();
    fixture.detectChanges();

    expect(mockAuthService.resendOtp).toHaveBeenCalledWith('09123456789');
    expect(component.digits()).toEqual(['', '', '', '']);
    expect(component.countdown()).toBe(120);
    expect(fixture.nativeElement.textContent).toContain('ارسال مجدد کد تا');
  });

  it('should link the error alert to the OTP inputs', () => {
    component.digits.set(['1', '2', '3', '4']);
    component.submitState.set('error');
    component.errorMessage.set('کد وارد شده معتبر نیست.');
    fixture.detectChanges();

    const alert = fixture.nativeElement.querySelector('#otp-error') as HTMLElement;
    expect(alert).toBeTruthy();
    expect(alert.getAttribute('role')).toBe('alert');

    const inputs: HTMLInputElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('input')
    );
    inputs.forEach((input) => {
      expect(input.getAttribute('aria-describedby')).toBe('otp-error');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.classList.contains('otp-input--error')).toBe(true);
    });
  });

  it('should prevent duplicate verification requests when submit button is clicked multiple times while loading', async () => {
    const responseSubject = new Subject<any>();
    mockAuthService.verifyOtp.mockReturnValue(responseSubject.asObservable());

    component.digits.set(['2', '5', '6', '5']);
    fixture.detectChanges();

    const submitBtn: HTMLButtonElement = fixture.nativeElement.querySelector('button[type="submit"]');

    submitBtn.click();
    fixture.detectChanges();
    submitBtn.click();
    fixture.detectChanges();
    submitBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(mockAuthService.verifyOtp).toHaveBeenCalledTimes(1);
  });

  it('should send complete trusted-device metadata with OTP verification and persist it for the authenticated user', async () => {
    const device = {
      deviceId: 'device-key-thumbprint',
      deviceName: 'Chrome on Windows',
      platform: 'web',
      publicKeyPem: '-----BEGIN PUBLIC KEY-----\\nTEST\\n-----END PUBLIC KEY-----',
      keyAlgorithm: 'RS256',
      keyId: 'device-key-thumbprint',
      status: 'Active',
      createdAtUtc: new Date().toISOString(),
    };
    mockTrustedDeviceFlow.ensureDevice.mockResolvedValue(device);
    component.digits.set(['2', '4', '6', '8']);

    await component.onSubmit();

    expect(mockAuthService.verifyOtp).toHaveBeenCalledWith('09123456789', '2468', device);
    expect(mockTrustedDeviceFlow.persistForAuthenticatedUser).toHaveBeenCalledWith(device);
  });
});
