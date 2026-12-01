import { Component, Input, computed, forwardRef, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  AbstractControl,
  ControlValueAccessor,
  FormsModule,
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  ValidationErrors,
  Validator,
} from '@angular/forms';

import { PersianDateService } from '../../../core/services/persian-date.service';
import { JalaliDatePickerComponent } from '../jalali-date-picker/jalali-date-picker.component';
import { TimeInputComponent } from '../time-input/time-input.component';

/**
 * Jalali date + 24-hour time picker.
 *
 * The form value is a UTC ISO timestamp (`2026-05-05T10:30:00.000Z`): the user
 * picks a Jalali calendar date and a local `HH:mm` time, both are combined with
 * the browser's local timezone and converted once to UTC. Displaying the value
 * again converts that UTC instant back to the same local wall clock, so saving,
 * reloading and re-saving never shift the date or the time.
 *
 * Reuses the existing `app-jalali-date-picker` and `app-time-input` controls so
 * no additional date library is introduced.
 */
@Component({
  selector: 'app-jalali-datetime-picker',
  standalone: true,
  imports: [CommonModule, FormsModule, JalaliDatePickerComponent, TimeInputComponent],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => JalaliDateTimePickerComponent),
      multi: true,
    },
    {
      provide: NG_VALIDATORS,
      useExisting: forwardRef(() => JalaliDateTimePickerComponent),
      multi: true,
    },
  ],
  host: {
    '(focusout)': 'onFocusOut()',
  },
  template: `
    <div dir="rtl" class="w-full space-y-2">
      @if (disabled()) {
        <div
          class="w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-2.5 text-xs font-medium text-slate-500"
          [attr.aria-label]="dateAriaLabel || null"
        >
          {{ summary() || 'ثبت نشده' }}
        </div>
      } @else {
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_7.5rem]">
          <div class="min-w-0 space-y-1">
            <span class="block text-[11px] font-medium text-slate-500">تاریخ (شمسی)</span>
            <app-jalali-date-picker
              [id]="id ? id + '-date' : ''"
              [placeholder]="placeholder"
              [ngModel]="datePart()"
              [ngModelOptions]="{ standalone: true }"
              (ngModelChange)="onDateChange($event)"
            />
          </div>

          <div class="min-w-0 space-y-1">
            <span class="block text-[11px] font-medium text-slate-500">ساعت (۲۴ ساعته)</span>
            <app-time-input
              [id]="id ? id + '-time' : ''"
              [placeholder]="timePlaceholder"
              [ariaLabel]="dateAriaLabel ? dateAriaLabel + ' — ساعت' : 'ساعت'"
              [ngModel]="timePart()"
              [ngModelOptions]="{ standalone: true }"
              (ngModelChange)="onTimeChange($event)"
            />
          </div>
        </div>

        @if (errorVisible()) {
          <p class="text-[11px] font-medium text-rose-600" role="alert">
            تاریخ و ساعت انتخاب‌شده معتبر نیست؛ سال، ماه، روز و ساعت را کامل و صحیح وارد کنید.
          </p>
        } @else if (hint) {
          <p class="text-[11px] text-slate-400">{{ hint }}</p>
        }

        @if (hasSelection()) {
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="text-[11px] text-slate-500">
              @if (summary()) {
                زمان انتخاب‌شده:
                <bdi class="font-medium text-slate-700">{{ summary() }}</bdi>
              } @else {
                تاریخ و ساعت را کامل کنید.
              }
            </p>
            <button
              type="button"
              (click)="clear()"
              class="rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
            >
              پاک کردن
            </button>
          </div>
        }
      }
    </div>
  `,
})
export class JalaliDateTimePickerComponent implements ControlValueAccessor, Validator {
  private readonly persianDateService = inject(PersianDateService);

  @Input() id = '';
  @Input() placeholder = '۱۴۰۵/۰۲/۱۵';
  @Input() timePlaceholder = 'مثلاً ۱۰:۳۰';
  @Input() dateAriaLabel = '';
  @Input() hint = '';

  /** Gregorian date part (`YYYY-MM-DD`) of the current local selection. */
  readonly datePart = signal<string | null>(null);
  /** 24-hour `HH:mm` part of the current local selection. */
  readonly timePart = signal<string>('');
  readonly disabled = signal(false);

  readonly valueIso = signal<string | null>(null);

  /** Human-readable Jalali preview of the current selection. */
  readonly summary = computed(() => {
    const iso = this.valueIso();
    return iso ? this.persianDateService.formatJalaliDateTime(iso) : '';
  });

  readonly hasSelection = computed(
    () =>
      !!this.datePart() ||
      this.timePart().length > 0 ||
      this.dateIncomplete() ||
      this.timeIncomplete()
  );

  readonly errorVisible = computed(() => this.touched() && this.invalid());

  private readonly invalid = signal(false);
  private readonly touched = signal(false);
  private readonly dateIncomplete = signal(false);
  private readonly timeIncomplete = signal(false);

  private onChange: (value: string | null) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(value: string | null | undefined): void {
    if (!value) {
      this.resetState();
      return;
    }

    const date = new Date(value);
    if (isNaN(date.getTime())) {
      this.resetState();
      return;
    }

    const pad = (part: number) => String(part).padStart(2, '0');
    this.datePart.set(
      `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    );
    this.timePart.set(`${pad(date.getHours())}:${pad(date.getMinutes())}`);
    this.valueIso.set(date.toISOString());
    this.invalid.set(false);
    this.touched.set(false);
    this.dateIncomplete.set(false);
    this.timeIncomplete.set(false);
  }

  registerOnChange(fn: (value: string | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }

  validate(control: AbstractControl): ValidationErrors | null {
    // An empty control is valid so `required` stays the only empty-state rule.
    if (!control.value && !this.hasSelection()) {
      return null;
    }
    return this.invalid() ? { invalidDateTime: true } : null;
  }

  onDateChange(value: string | null): void {
    if (value) {
      // Keep the last complete date in the model: a partial re-entry must not
      // clear the child input the user is still typing into.
      this.datePart.set(value);
      this.dateIncomplete.set(false);
    } else {
      this.dateIncomplete.set(true);
    }
    this.combine();
  }

  onTimeChange(value: string | null): void {
    const time = (value ?? '').trim();
    if (time.length === 5) {
      this.timePart.set(time);
      this.timeIncomplete.set(false);
    } else {
      this.timeIncomplete.set(true);
    }
    this.combine();
  }

  onFocusOut(): void {
    this.touched.set(true);
    this.onTouched();
  }

  /** Clears both parts; used for optional scheduling fields. */
  clear(): void {
    this.resetState();
    this.onChange(null);
    this.onTouched();
  }

  private combine(): void {
    const hasDate = !!this.datePart();
    const hasTime = this.timePart().length === 5;

    if (this.dateIncomplete() || this.timeIncomplete()) {
      this.invalid.set(true);
      this.valueIso.set(null);
      this.onChange(null);
      return;
    }

    if (!hasDate && !hasTime) {
      this.invalid.set(false);
      this.valueIso.set(null);
      this.onChange(null);
      return;
    }

    if (!hasDate || !hasTime) {
      this.invalid.set(true);
      this.valueIso.set(null);
      this.onChange(null);
      return;
    }

    const iso = this.toUtcIso(this.datePart()!, this.timePart());
    this.invalid.set(!iso);
    this.valueIso.set(iso);
    this.onChange(iso);
  }

  /**
   * Combines the local calendar date with the local wall-clock time and converts
   * the instant to UTC. Rejects overflow such as a day the calendar has not.
   */
  private toUtcIso(gregorianDate: string, time: string): string | null {
    const dateParts = gregorianDate.split('-').map(Number);
    const timeParts = time.split(':').map(Number);

    if (dateParts.length !== 3 || timeParts.length !== 2) {
      return null;
    }

    const [year, month, day] = dateParts;
    const [hours, minutes] = timeParts;

    if (![year, month, day, hours, minutes].every((part) => Number.isFinite(part))) {
      return null;
    }

    const local = new Date(year, month - 1, day, hours, minutes, 0, 0);

    const overflow =
      local.getFullYear() !== year ||
      local.getMonth() !== month - 1 ||
      local.getDate() !== day ||
      local.getHours() !== hours ||
      local.getMinutes() !== minutes;

    return overflow ? null : local.toISOString();
  }

  private resetState(): void {
    this.datePart.set(null);
    this.timePart.set('');
    this.valueIso.set(null);
    this.invalid.set(false);
    this.touched.set(false);
    this.dateIncomplete.set(false);
    this.timeIncomplete.set(false);
  }
}
