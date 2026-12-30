import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, beforeEach, it, expect, vi } from 'vitest';

import { EmployeeListComponent } from './employee-list.component';
import { EmployeeService } from '../../services/employee.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { NotificationService } from '../../../../core/services/notification.service';
import { EmployeeResponseDto } from '../../models/employee-response.dto';

describe('EmployeeListComponent', () => {
  let component: EmployeeListComponent;
  let fixture: ComponentFixture<EmployeeListComponent>;

  const mockEmployee: EmployeeResponseDto = {
    id: 'emp-1',
    userId: 'user-1',
    organizationId: 'org-1',
    firstName: 'علی',
    lastName: 'علوی',
    phoneNumber: '09121234567',
    email: 'ali@example.com',
    personnelCode: '1001',
    nationalCode: '1234567890',
    birthDate: '1990-01-01',
    hireDate: '2022-01-01',
    gender: 'Male',
    isActive: true,
  };

  const mockEmployeeService = {
    getEmployees: vi.fn().mockReturnValue(of([mockEmployee])),
    activateEmployee: vi.fn().mockReturnValue(of({ ...mockEmployee, isActive: true })),
    deactivateEmployee: vi.fn().mockReturnValue(of({ ...mockEmployee, isActive: false })),
    updateEmployee: vi.fn().mockReturnValue(of(mockEmployee)),
  };

  const mockNotificationService = {
    showSuccess: vi.fn(),
    showError: vi.fn(),
    showInfo: vi.fn(),
  };

  const mockAuthService = {
    userDetails: vi.fn().mockReturnValue({
      id: 'usr-1',
      firstName: 'مدیر',
      lastName: 'مرکز',
      organizationId: 'org-1',
      roles: ['CenterManager'],
    }),
    getCurrentUser: vi.fn().mockReturnValue(of(null)),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    await TestBed.configureTestingModule({
      imports: [EmployeeListComponent],
      providers: [
        provideRouter([]),
        { provide: EmployeeService, useValue: mockEmployeeService },
        { provide: AuthService, useValue: mockAuthService },
        { provide: NotificationService, useValue: mockNotificationService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(EmployeeListComponent);
    component = fixture.componentInstance;
  });

  it('should create component and load employees on init', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
    expect(mockEmployeeService.getEmployees).toHaveBeenCalled();
    expect(component.employees().length).toBe(1);
    expect(component.getFullName(mockEmployee)).toBe('علی علوی');
  });

  it('should handle search input change and filter locally', () => {
    fixture.detectChanges();
    component.onSearchInput('1001');
    expect(component.searchTerm()).toBe('1001');
    expect(component.filteredEmployees().length).toBe(1);

    component.onSearchInput('99999');
    expect(component.filteredEmployees().length).toBe(0);
  });

  it('should filter by status and reset the page on filter change', () => {
    fixture.detectChanges();
    component.setFilter('inactive');
    expect(component.filteredEmployees().length).toBe(0);
    component.setFilter('active');
    expect(component.filteredEmployees().length).toBe(1);
    expect(component.page()).toBe(1);
  });

  it('should ask for confirmation and only then activate an inactive employee', () => {
    const inactiveEmployee = { ...mockEmployee, isActive: false };
    mockEmployeeService.getEmployees.mockReturnValueOnce(of([inactiveEmployee]));
    fixture.detectChanges();

    component.requestStatusChange(inactiveEmployee);
    expect(component.pendingStatus()?.id).toBe('emp-1');
    expect(mockEmployeeService.activateEmployee).not.toHaveBeenCalled();

    component.confirmStatusChange();
    expect(mockEmployeeService.activateEmployee).toHaveBeenCalledWith('emp-1');
    expect(component.employees()[0].isActive).toBe(true);
    expect(component.pendingStatus()).toBeNull();
    expect(mockNotificationService.showSuccess).toHaveBeenCalled();
  });

  it('should keep the current status when the activation API fails', () => {
    const inactiveEmployee = { ...mockEmployee, isActive: false };
    mockEmployeeService.getEmployees.mockReturnValueOnce(of([inactiveEmployee]));
    fixture.detectChanges();
    mockEmployeeService.activateEmployee.mockReturnValueOnce(
      throwError(() => ({ status: 403, error: { detail: 'شما دسترسی لازم را ندارید.' } }))
    );

    component.requestStatusChange(inactiveEmployee);
    component.confirmStatusChange();

    expect(component.employees()[0].isActive).toBe(false);
    expect(component.pendingStatus()).toBeNull();
    expect(mockNotificationService.showError).toHaveBeenCalledWith('شما دسترسی لازم را ندارید.');
  });

  it('should not open the activation dialog for an active employee', () => {
    fixture.detectChanges();
    component.requestStatusChange(mockEmployee);
    expect(component.pendingStatus()).toBeNull();
  });

  it('should handle error when loading employees fails', () => {
    mockEmployeeService.getEmployees.mockReturnValueOnce(
      throwError(() => ({ error: { message: 'خطا در شبکه' } }))
    );
    fixture.detectChanges();
    expect(component.errorMessage()).toBe('خطا در شبکه');
  });
});
