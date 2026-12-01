import '@angular/compiler';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { FormControl } from '@angular/forms';

import { JalaliDateTimePickerComponent } from './jalali-datetime-picker.component';
import { PersianDateService } from '../../../core/services/persian-date.service';

describe('JalaliDateTimePickerComponent', () => {
  let component: JalaliDateTimePickerComponent;
  let service: PersianDateService;
  let emitted: Array<string | null>;

  const pad = (value: number) => String(value).padStart(2, '0');

  beforeEach(() => {
    const injector = Injector.create({
      providers: [{ provide: PersianDateService, useClass: PersianDateService }],
    });

    runInInjectionContext(injector, () => {
      component = new JalaliDateTimePickerComponent();
    });

    service = injector.get(PersianDateService);
    emitted = [];
    component.registerOnChange((value) => emitted.push(value));
  });

  it('converts a stored UTC instant into the same local Jalali date and 24h time', () => {
    const iso = '2026-05-05T10:30:00.000Z';
    const local = new Date(iso);

    component.writeValue(iso);

    expect(component.datePart()).toBe(
      `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}`
    );
    expect(component.timePart()).toBe(`${pad(local.getHours())}:${pad(local.getMinutes())}`);
    expect(component.valueIso()).toBe(local.toISOString());
    expect(component.summary()).toBe(service.formatJalaliDateTime(iso));
  });

  it('re-emits the same UTC instant after re-selecting the displayed date and time', () => {
    const iso = '2026-05-05T10:30:00.000Z';
    component.writeValue(iso);

    component.onDateChange(component.datePart());
    component.onTimeChange(component.timePart());

    expect(emitted.at(-1)).toBe(iso);
  });

  it('builds the UTC value from the local wall clock, never shifting the picked time', () => {
    component.onDateChange('2026-05-05');
    component.onTimeChange('09:45');

    const expected = new Date(2026, 4, 5, 9, 45, 0, 0).toISOString();

    expect(emitted.at(-1)).toBe(expected);
    expect(component.summary()).toContain('۰۹:۴۵');
  });

  it('rejects a partial selection and reports it as invalid', () => {
    component.onDateChange('2026-05-05');
    component.onTimeChange('');

    expect(emitted.at(-1)).toBeNull();
    expect(component.errorVisible()).toBe(false);
    expect(component.validate(new FormControl(null))).toEqual({ invalidDateTime: true });

    component.onFocusOut();
    expect(component.errorVisible()).toBe(true);
  });

  it('rejects an overflowing calendar date such as 2026-02-31', () => {
    component.onDateChange('2026-02-31');
    component.onTimeChange('10:30');

    expect(emitted.at(-1)).toBeNull();
    expect(component.validate(new FormControl(null))).toEqual({ invalidDateTime: true });
  });

  it('stays valid while empty and clears the selection on request', () => {
    expect(component.validate(new FormControl(null))).toBeNull();

    component.writeValue('2026-05-05T10:30:00.000Z');
    component.clear();

    expect(component.datePart()).toBeNull();
    expect(component.timePart()).toBe('');
    expect(emitted.at(-1)).toBeNull();
    expect(component.validate(new FormControl(null))).toBeNull();
  });

  it('renders a read-only summary when the control is disabled', () => {
    component.writeValue('2026-05-05T10:30:00.000Z');
    component.setDisabledState(true);

    expect(component.disabled()).toBe(true);
    expect(component.summary()).toBe(service.formatJalaliDateTime('2026-05-05T10:30:00.000Z'));
  });
});
