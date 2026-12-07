import '@angular/compiler';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { of, throwError } from 'rxjs';
import { Router } from '@angular/router';

import { ShiftsComponent } from './shifts.component';
import { ShiftService } from '../../services/shift.service';
import { ShiftDto } from '../../models/shift.dto';

describe('ShiftsComponent (Isolated Unit Tests)', () => {
  const mockShiftService = {
    getShifts: vi.fn(),
    activateShift: vi.fn(),
    deactivateShift: vi.fn(),
    deleteShift: vi.fn(),
    updateShift: vi.fn(),
  };

  const mockRouter = {
    navigate: vi.fn(),
  };

  const dummyShifts: ShiftDto[] = [
    {
      id: 'shift-1',
      name: 'شیفت صبح',
      startTime: '08:00',
      endTime: '16:00',
      isActive: true,
      organizationId: 'org-100',
    },
    {
      id: 'shift-2',
      name: 'شیفت شب',
      startTime: '22:00',
      endTime: '06:00',
      isActive: false,
      organizationId: 'org-100',
    },
  ];

  function createComponent(): ShiftsComponent {
    const injector = Injector.create({
      providers: [
        { provide: ShiftService, useValue: mockShiftService },
        { provide: Router, useValue: mockRouter },
      ],
    });

    return runInInjectionContext(injector, () => new ShiftsComponent());
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('ngOnInit() should load shifts from ShiftService', () => {
    mockShiftService.getShifts.mockReturnValue(of(dummyShifts));
    const comp = createComponent();

    comp.ngOnInit();

    expect(comp.shifts()).toEqual(dummyShifts);
    expect(comp.isLoading()).toBe(false);
    expect(comp.errorMessage()).toBeNull();
  });

  it('loadShifts() should handle error gracefully', () => {
    mockShiftService.getShifts.mockReturnValue(throwError(() => ({ error: { message: 'Failed to load' } })));
    const comp = createComponent();

    comp.loadShifts();

    expect(comp.isLoading()).toBe(false);
    expect(comp.errorMessage()).toBe('Failed to load');
  });

  it('requestStatusChange() should open the dialog without calling the API', () => {
    const comp = createComponent();
    comp.shifts.set(dummyShifts);

    comp.requestStatusChange(dummyShifts[0]);

    expect(comp.pendingStatus()).toEqual(dummyShifts[0]);
    expect(mockShiftService.deactivateShift).not.toHaveBeenCalled();
  });

  it('confirmStatusChange() should deactivate the shift with the given reason', () => {
    mockShiftService.deactivateShift.mockReturnValue(of({ ...dummyShifts[0], isActive: false }));
    const comp = createComponent();
    comp.shifts.set(dummyShifts);
    comp.requestStatusChange(dummyShifts[0]);

    comp.confirmStatusChange('test reason');

    expect(mockShiftService.deactivateShift).toHaveBeenCalledWith('shift-1', 'test reason');
    expect(comp.shifts().find((s) => s.id === 'shift-1')?.isActive).toBe(false);
    expect(comp.pendingStatus()).toBeNull();
  });

  it('confirmStatusChange() should activate an inactive shift', () => {
    mockShiftService.activateShift.mockReturnValue(of({ ...dummyShifts[1], isActive: true }));
    const comp = createComponent();
    comp.shifts.set(dummyShifts);
    comp.requestStatusChange(dummyShifts[1]);

    comp.confirmStatusChange();

    expect(mockShiftService.activateShift).toHaveBeenCalledWith('shift-2');
    expect(comp.shifts().find((s) => s.id === 'shift-2')?.isActive).toBe(true);
    expect(comp.pendingStatus()).toBeNull();
  });

  it('cancelStatusChange() should close the dialog without changing the shift', () => {
    const comp = createComponent();
    comp.shifts.set(dummyShifts);
    comp.requestStatusChange(dummyShifts[0]);

    comp.cancelStatusChange();

    expect(comp.pendingStatus()).toBeNull();
    expect(mockShiftService.deactivateShift).not.toHaveBeenCalled();
  });

  it('requestDelete() should open the delete dialog without calling the API', () => {
    const comp = createComponent();
    comp.shifts.set(dummyShifts);

    comp.requestDelete(dummyShifts[0]);

    expect(comp.pendingDelete()).toEqual(dummyShifts[0]);
    expect(mockShiftService.deleteShift).not.toHaveBeenCalled();
  });

  it('confirmDelete() should delete the shift and remove it from the list', () => {
    mockShiftService.deleteShift.mockReturnValue(of(undefined));
    const comp = createComponent();
    comp.shifts.set(dummyShifts);
    comp.requestDelete(dummyShifts[0]);

    comp.confirmDelete();

    expect(mockShiftService.deleteShift).toHaveBeenCalledWith('shift-1');
    expect(comp.shifts().map((s) => s.id)).toEqual(['shift-2']);
    expect(comp.pendingDelete()).toBeNull();
    expect(comp.toastMessage()).toBe('شیفت با موفقیت حذف شد.');
  });

  it('confirmDelete() should keep the shift and report an error when the API fails', () => {
    mockShiftService.deleteShift.mockReturnValue(
      throwError(() => ({ error: { message: 'Delete failed' } }))
    );
    const comp = createComponent();
    comp.shifts.set(dummyShifts);
    comp.requestDelete(dummyShifts[1]);

    comp.confirmDelete();

    expect(comp.shifts().map((s) => s.id)).toEqual(['shift-1', 'shift-2']);
    expect(comp.pendingDelete()).toBeNull();
    expect(comp.actionError()).toBe('Delete failed');
  });

  it('cancelDelete() should close the dialog without deleting', () => {
    const comp = createComponent();
    comp.shifts.set(dummyShifts);
    comp.requestDelete(dummyShifts[0]);

    comp.cancelDelete();

    expect(comp.pendingDelete()).toBeNull();
    expect(mockShiftService.deleteShift).not.toHaveBeenCalled();
  });

  it('onAddShift() should navigate to /center-manager/shifts/create', () => {
    const comp = createComponent();

    comp.onAddShift();

    expect(mockRouter.navigate).toHaveBeenCalledWith(['/center-manager/shifts/create']);
  });
});
