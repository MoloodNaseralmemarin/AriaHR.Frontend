import '@angular/compiler';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { of, throwError } from 'rxjs';

import { ShiftsComponent } from './shifts.component';
import { ShiftService } from '../../services/shift.service';
import { ShiftDto } from '../../models/shift.dto';

describe('ShiftsComponent (Isolated Unit Tests)', () => {
  const mockShiftService = {
    getShifts: vi.fn(),
    activateShift: vi.fn(),
    deactivateShift: vi.fn(),
    updateShift: vi.fn(),
  };

  const dummyShifts: ShiftDto[] = [
    {
      id: 'shift-1',
      name: 'شیفت صبح',
      startTime: '08:00',
      endTime: '16:00',
      isActive: true,
      organizationId: 'org-100',
      durationMinutes: 480,
    },
    {
      id: 'shift-2',
      name: 'شیفت شب',
      startTime: '22:00',
      endTime: '06:00',
      isActive: false,
      organizationId: 'org-100',
      durationMinutes: 480,
      deactivationReason: 'این شیفت جایگزین شده است.',
    },
  ];

  function createComponent(): ShiftsComponent {
    const injector = Injector.create({
      providers: [{ provide: ShiftService, useValue: mockShiftService }],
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

  it('filteredShifts() should filter by status and search term', () => {
    const comp = createComponent();
    comp.shifts.set(dummyShifts);

    comp.setFilter('active');
    expect(comp.filteredShifts().map((s) => s.id)).toEqual(['shift-1']);

    comp.setFilter('inactive');
    expect(comp.filteredShifts().map((s) => s.id)).toEqual(['shift-2']);

    comp.setFilter('all');
    comp.onSearchInput('شب');
    expect(comp.filteredShifts().map((s) => s.id)).toEqual(['shift-2']);
  });

  it('showShiftDetails() should select the shift for the details modal', () => {
    const comp = createComponent();

    comp.showShiftDetails(dummyShifts[1]);

    expect(comp.selectedShift()).toEqual(dummyShifts[1]);
  });

  it('closeShiftDetailsOnEscape() should close the details modal', () => {
    const comp = createComponent();
    comp.showShiftDetails(dummyShifts[0]);

    comp.closeShiftDetailsOnEscape();

    expect(comp.selectedShift()).toBeNull();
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

    expect(mockShiftService.deactivateShift).toHaveBeenCalledWith(
      'shift-1',
      'test reason',
      expect.anything()
    );
    expect(comp.shifts().find((s) => s.id === 'shift-1')?.isActive).toBe(false);
    expect(comp.pendingStatus()).toBeNull();
  });

  it('confirmStatusChange() should reject a too-short deactivation reason without an API call', () => {
    const comp = createComponent();
    comp.shifts.set(dummyShifts);
    comp.requestStatusChange(dummyShifts[0]);

    comp.confirmStatusChange('ab');

    expect(mockShiftService.deactivateShift).not.toHaveBeenCalled();
    expect(comp.shifts().find((s) => s.id === 'shift-1')?.isActive).toBe(true);
    expect(comp.actionError()).toContain('حداقل ۳ کاراکتر');
  });

  it('confirmStatusChange() should activate an inactive shift', () => {
    mockShiftService.activateShift.mockReturnValue(of({ ...dummyShifts[1], isActive: true }));
    const comp = createComponent();
    comp.shifts.set(dummyShifts);
    comp.requestStatusChange(dummyShifts[1]);

    comp.confirmStatusChange();

    expect(mockShiftService.activateShift).toHaveBeenCalledWith('shift-2', expect.anything());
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

  it('display helpers should normalize times and format duration and overnight status', () => {
    const comp = createComponent();

    expect(comp.displayTime('08:00:00')).toBe('08:00');
    expect(comp.isOvernight(dummyShifts[1])).toBe(true);
    expect(comp.isOvernight(dummyShifts[0])).toBe(false);
    expect(comp.durationLabel(dummyShifts[0])).toBe('8 ساعت');
  });
});
