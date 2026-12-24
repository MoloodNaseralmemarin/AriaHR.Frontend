import '@angular/compiler';
import { describe, it, expect, vi } from 'vitest';
import { EnvironmentInjector, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { JalaliDatePickerComponent } from './jalali-date-picker.component';
import { PersianDateService } from '../../../core/services/persian-date.service';

describe('JalaliDatePickerComponent', () => {
  function createComponent(): JalaliDatePickerComponent {
    const injector = createEnvironmentInjector([
      { provide: PersianDateService, useClass: PersianDateService },
    ], {} as EnvironmentInjector);

    let component!: JalaliDatePickerComponent;
    runInInjectionContext(injector, () => {
      component = new JalaliDatePickerComponent();
    });
    return component;
  }

  it('should write value in Gregorian and set display value in Jalali ASCII digits', () => {
    const comp = createComponent();
    comp.writeValue('2026-05-05');
    expect(comp.displayValue()).toBe('1405/02/15');
  });

  it('should write null/empty value and clear display value', () => {
    const comp = createComponent();
    comp.writeValue(null);
    expect(comp.displayValue()).toBe('');
  });

  it('should build the date from the day, month and year fields', () => {
    const comp = createComponent();
    const onChangeSpy = vi.fn();
    comp.registerOnChange(onChangeSpy);

    comp.onSegmentInput('day', { target: { value: '15' } } as unknown as Event);
    comp.onSegmentSelect('month', { target: { value: '2' } } as unknown as Event);
    comp.onSegmentInput('year', { target: { value: '1405' } } as unknown as Event);

    expect(comp.dayInput()).toBe('15');
    expect(comp.monthSelect()).toBe('2');
    expect(comp.yearInput()).toBe('1405');
    expect(onChangeSpy).toHaveBeenLastCalledWith('2026-05-05');
  });

  it('should return error validation object if Jalali date is invalid', () => {
    const comp = createComponent();
    // Month 7 has a maximum of 30 days; exercise the current segmented-input API.
    comp.onSegmentInput('day', { target: { value: '31' } } as unknown as Event);
    comp.onSegmentSelect('month', { target: { value: '7' } } as unknown as Event);
    comp.onSegmentInput('year', { target: { value: '1403' } } as unknown as Event);

    const mockControl = { value: '31-07-1403' } as any;
    expect(comp.validate(mockControl)).toEqual({ invalidJalaliDate: true });
  });
});
