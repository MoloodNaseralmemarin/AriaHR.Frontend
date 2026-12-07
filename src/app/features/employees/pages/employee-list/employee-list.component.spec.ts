import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, beforeEach, it, expect, vi } from 'vitest';

import { EmployeeListComponent } from './employee-list.component';
import { EmployeeService } from '../../services/employee.service';
import { AuthService } from '../../../../core/auth/auth.service';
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
    deleteEmployee: vi.fn().mockReturnValue(of(undefined)),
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

  it('should ask for confirmation and only then toggle the employee status', () => {
    fixture.detectChanges();

    component.requestToggleActive(mockEmployee);
    expect(component.pendingStatus()?.id).toBe('emp-1');
    expect(mockEmployeeService.deactivateEmployee).not.toHaveBeenCalled();

    component.confirmToggleActive();
    expect(mockEmployeeService.deactivateEmployee).toHaveBeenCalledWith('emp-1');
    expect(component.employees()[0].isActive).toBe(false);
    expect(component.pendingStatus()).toBeNull();
  });

  it('should keep the current status when the toggle API fails', () => {
    fixture.detectChanges();
    mockEmployeeService.deactivateEmployee.mockReturnValueOnce(
      throwError(() => ({ status: 403, error: { detail: 'شما دسترسی لازم را ندارید.' } }))
    );

    component.requestToggleActive(mockEmployee);
    component.confirmToggleActive();

    expect(component.employees()[0].isActive).toBe(true);
    expect(component.pendingStatus()).toBeNull();
    expect(component.toastTone()).toBe('error');
    expect(component.toastMessage()).toBe('شما دسترسی لازم را ندارید.');
  });

  it('should delete an employee only after confirmation and keep the search state', () => {
    fixture.detectChanges();
    component.onSearchInput('علی');

    component.requestDelete(mockEmployee);
    expect(component.pendingDelete()?.id).toBe('emp-1');
    expect(mockEmployeeService.deleteEmployee).not.toHaveBeenCalled();

    component.confirmDelete();

    expect(mockEmployeeService.deleteEmployee).toHaveBeenCalledWith('emp-1');
    expect(component.employees().length).toBe(0);
    expect(component.pendingDelete()).toBeNull();
    expect(component.searchTerm()).toBe('علی');
  });

  it('should not delete when the confirmation is cancelled', () => {
    fixture.detectChanges();

    component.requestDelete(mockEmployee);
    component.cancelDelete();

    expect(component.pendingDelete()).toBeNull();
    expect(mockEmployeeService.deleteEmployee).not.toHaveBeenCalled();
    expect(component.employees().length).toBe(1);
  });

  it('should handle error when loading employees fails', () => {
    mockEmployeeService.getEmployees.mockReturnValueOnce(
      throwError(() => ({ error: { message: 'خطا در شبکه' } }))
    );
    fixture.detectChanges();
    expect(component.errorMessage()).toBe('خطا در شبکه');
  });
});
