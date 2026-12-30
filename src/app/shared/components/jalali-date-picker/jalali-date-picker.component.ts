import {
  Component,
  Input,
  forwardRef,
  inject,
  signal,
  computed,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  ControlValueAccessor,
  NG_VALUE_ACCESSOR,
  NG_VALIDATORS,
  Validator,
  AbstractControl,
  ValidationErrors,
} from '@angular/forms';

import { PersianDateService } from '../../../core/services/persian-date.service';
import { toPersianDigits, normalizePersianDigits } from '../../utils/mobile-number.util';

const PERSIAN_MONTH_NAMES = [
  { value: 1, label: 'فروردین' },
  { value: 2, label: 'اردیبهشت' },
  { value: 3, label: 'خرداد' },
  { value: 4, label: 'تیر' },
  { value: 5, label: 'مرداد' },
  { value: 6, label: 'شهریور' },
  { value: 7, label: 'مهر' },
  { value: 8, label: 'آبان' },
  { value: 9, label: 'آذر' },
  { value: 10, label: 'دی' },
  { value: 11, label: 'بهمن' },
  { value: 12, label: 'اسفند' },
];

const PERSIAN_WEEKDAYS = [
  'شنبه',
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنجشنبه',
  'جمعه',
];

type CalendarView = 'days' | 'months' | 'years';

@Component({
  selector: 'app-jalali-date-picker',
  standalone: true,
  imports: [CommonModule, FormsModule],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => JalaliDatePickerComponent),
      multi: true,
    },
    {
      provide: NG_VALIDATORS,
      useExisting: forwardRef(() => JalaliDatePickerComponent),
      multi: true,
    },
  ],
  template: `
    <div dir="rtl" class="relative w-full" (keydown)="onKeyDown($event)">
      <button
        type="button"
        class="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-800 transition duration-200 hover:border-indigo-300 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
        [disabled]="disabled"
        [attr.aria-haspopup]="'dialog'"
        [attr.aria-expanded]="isOpen()"
        [attr.aria-label]="placeholder"
        (click)="toggle()"
      >
        <span class="truncate">
          {{ displayValue() || placeholder }}
        </span>
        <svg class="h-4 w-4 flex-none text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
          <line x1="16" y1="2" x2="16" y2="6"></line>
          <line x1="8" y1="2" x2="8" y2="6"></line>
          <line x1="3" y1="10" x2="21" y2="10"></line>
        </svg>
      </button>

      @if (isOpen()) {
        <div
          class="absolute z-50 mt-2 w-full min-w-[18rem] rounded-2xl border border-slate-200 bg-white p-3 shadow-xl"
          role="dialog"
          aria-modal="true"
          aria-label="انتخاب تاریخ شمسی"
        >
          @if (view() === 'days') {
            <div class="mb-3 flex items-center justify-between gap-2">
              <button
                type="button"
                class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100"
                aria-label="ماه قبل"
                (click)="previousMonth()"
              >
                ‹
              </button>

              <div class="flex items-center gap-2">
                <button
                  type="button"
                  class="rounded-lg px-2 py-1 text-sm font-bold text-slate-800 transition hover:bg-slate-100"
                  (click)="showMonthView()"
                >
                  {{ viewMonthName() }}
                </button>
                <button
                  type="button"
                  class="rounded-lg px-2 py-1 text-sm font-bold text-slate-800 transition hover:bg-slate-100"
                  (click)="showYearView()"
                >
                  {{ viewYearLabel() }}
                </button>
              </div>

              <button
                type="button"
                class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100"
                aria-label="ماه بعد"
                (click)="nextMonth()"
              >
                ›
              </button>
            </div>

            <div class="mb-2 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-slate-400">
              @for (dayName of weekDays; track dayName) {
                <div class="py-1">{{ dayName }}</div>
              }
            </div>

            <div class="grid grid-cols-7 gap-1" role="grid">
              @for (cell of calendarDays(); track $index) {
                @if (cell.day === null) {
                  <div class="h-9"></div>
                } @else {
                  <button
                    type="button"
                    class="flex h-9 items-center justify-center rounded-lg text-sm transition"
                    [class.bg-blue-600]="cell.isSelected"
                    [class.text-white]="cell.isSelected"
                    [class.font-bold]="cell.isSelected"
                    [class.bg-blue-50]="cell.isToday && !cell.isSelected"
                    [class.text-blue-700]="cell.isToday && !cell.isSelected"
                    [class.hover:bg-slate-100]="!cell.isSelected"
                    [attr.aria-pressed]="cell.isSelected"
                    (click)="selectDay(cell.day)"
                  >
                    {{ digitsFormat === 'persian' ? toPersianDigits(cell.day) : cell.day }}
                  </button>
                }
              }
            </div>
          } @else if (view() === 'months') {
            <div class="mb-3 flex items-center justify-between gap-2">
              <button
                type="button"
                class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100"
                aria-label="سال قبل"
                (click)="previousYear()"
              >
                ‹
              </button>

              <button
                type="button"
                class="rounded-lg px-2 py-1 text-sm font-bold text-slate-800 transition hover:bg-slate-100"
                (click)="showYearView()"
              >
                {{ viewYearLabel() }}
              </button>

              <button
                type="button"
                class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100"
                aria-label="سال بعد"
                (click)="nextYear()"
              >
                ›
              </button>
            </div>

            <div class="grid grid-cols-3 gap-2">
              @for (month of monthOptions; track month.value) {
                <button
                  type="button"
                  class="rounded-lg px-2 py-2 text-sm transition"
                  [class.bg-blue-600]="viewMonth() === month.value"
                  [class.text-white]="viewMonth() === month.value"
                  [class.font-bold]="viewMonth() === month.value"
                  [class.hover:bg-slate-100]="viewMonth() !== month.value"
                  (click)="selectMonth(month.value)"
                >
                  {{ month.label }}
                </button>
              }
            </div>

            <div class="mt-3 flex justify-start">
              <button
                type="button"
                class="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100"
                (click)="showDayView()"
              >
                بازگشت به روزها
              </button>
            </div>
          } @else {
            <div class="mb-3 flex items-center justify-between gap-2">
              <button
                type="button"
                class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100"
                aria-label="دهه قبل"
                (click)="previousYearPage()"
              >
                ‹‹
              </button>

              <span class="text-sm font-bold text-slate-800">{{ yearRangeLabel() }}</span>

              <button
                type="button"
                class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100"
                aria-label="دهه بعد"
                (click)="nextYearPage()"
              >
                ››
              </button>
            </div>

            <div class="mb-3">
              <label class="mb-1 block text-xs font-medium text-slate-500">سال</label>
              <input
                type="number"
                class="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                [value]="viewYear()"
                (change)="onYearInputChange($event)"
              />
            </div>

            <div class="grid grid-cols-4 gap-2">
              @for (year of yearOptions(); track year) {
                <button
                  type="button"
                  class="rounded-lg px-2 py-2 text-sm transition"
                  [class.bg-blue-600]="viewYear() === year"
                  [class.text-white]="viewYear() === year"
                  [class.font-bold]="viewYear() === year"
                  [class.hover:bg-slate-100]="viewYear() !== year"
                  (click)="selectYear(year)"
                >
                  {{ digitsFormat === 'persian' ? toPersianDigits(year) : year }}
                </button>
              }
            </div>

            <div class="mt-3 flex justify-start">
              <button
                type="button"
                class="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100"
                (click)="showMonthView()"
              >
                بازگشت به ماه‌ها
              </button>
            </div>
          }

          <div class="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              class="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
              (click)="clear()"
            >
              پاک کردن
            </button>
            <div class="flex items-center gap-2">
              <button
                type="button"
                class="rounded-lg px-3 py-1.5 text-xs font-medium text-blue-600 transition hover:bg-blue-50"
                (click)="selectToday()"
              >
                امروز
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [],
})
export class JalaliDatePickerComponent implements ControlValueAccessor, Validator {
  private readonly persianDateService = inject(PersianDateService);

  @Input() id = '';
  @Input() placeholder = 'سال-ماه-روز (مثال: ۱۴۰۵-۰۲-۱۵)';
  @Input() digitsFormat: 'persian' | 'ascii' = 'ascii';
  @Input() dateFormat: 'DD-MM-YYYY' | 'YYYY-MM-DD' = 'YYYY-MM-DD';

  readonly monthOptions = PERSIAN_MONTH_NAMES;
  readonly weekDays = PERSIAN_WEEKDAYS;

  disabled = false;

  readonly displayValue = signal<string>('');
  readonly dayInput = signal<string>('');
  readonly monthSelect = signal<string>('');
  readonly yearInput = signal<string>('');

  readonly isOpen = signal(false);
  readonly view = signal<CalendarView>('days');

  // Compatibility aliases for the active view signal.
  readonly viewMode = this.view;
  readonly currentView = this.view;
  readonly calendarView = this.view;
  readonly activeView = this.view;
  readonly mode = this.view;

  readonly viewYear = signal<number>(
    this.persianDateService.gregorianToJalali(
      new Date().getFullYear(),
      new Date().getMonth() + 1,
      new Date().getDate()
    ).year
  );
  readonly viewMonth = signal<number>(
    this.persianDateService.gregorianToJalali(
      new Date().getFullYear(),
      new Date().getMonth() + 1,
      new Date().getDate()
    ).month
  );
  readonly selectedJalali = signal<{ year: number; month: number; day: number } | null>(null);

  private gregorianValue: string | null = null;

  onChange: (value: string | null) => void = () => {};
  onTouched: () => void = () => {};

  readonly viewMonthName = computed(() => {
    const month = this.viewMonth();
    return PERSIAN_MONTH_NAMES.find((m) => m.value === month)?.label ?? '';
  });

  readonly viewYearLabel = computed(() => {
    const year = String(this.viewYear());
    return this.digitsFormat === 'persian' ? toPersianDigits(year) : year;
  });

  readonly yearPageStart = computed(() => {
    const year = this.viewYear();
    return Math.floor((year - 1) / 12) * 12 + 1;
  });

  readonly yearOptions = computed(() => {
    const start = this.yearPageStart();
    return Array.from({ length: 12 }, (_, index) => start + index);
  });

  readonly yearRangeLabel = computed(() => {
    const start = this.yearPageStart();
    const end = start + 11;
    const format = (value: number) =>
      this.digitsFormat === 'persian' ? toPersianDigits(value) : String(value);
    return `${format(start)} - ${format(end)}`;
  });

  readonly calendarDays = computed(() => {
    const year = this.viewYear();
    const month = this.viewMonth();
    const firstGregorian = this.persianDateService.jalaliToGregorian(year, month, 1);
    const firstDate = new Date(firstGregorian.year, firstGregorian.month - 1, firstGregorian.day);
    const leading = (firstDate.getDay() + 1) % 7;

    const totalDays = this.daysInJalaliMonth(year, month);
    const today = this.todayJalali();
    const selected = this.selectedJalali();

    const cells: { day: number | null; isToday: boolean; isSelected: boolean }[] = [];
    for (let i = 0; i < leading; i++) {
      cells.push({ day: null, isToday: false, isSelected: false });
    }
    for (let day = 1; day <= totalDays; day++) {
      cells.push({
        day,
        isToday: today.year === year && today.month === month && today.day === day,
        isSelected:
          !!selected &&
          selected.year === year &&
          selected.month === month &&
          selected.day === day,
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: null, isToday: false, isSelected: false });
    }
    return cells;
  });

  writeValue(val: string | null): void {
    this.gregorianValue = val;
    if (val) {
      const jalaliStr = this.persianDateService.toJalaliString(
        val,
        this.digitsFormat,
        this.dateFormat
      );
      this.displayValue.set(jalaliStr);
      this.updateSegmentsFromJalali(jalaliStr);

      const asciiStr = normalizePersianDigits(jalaliStr.trim());
      const parts = asciiStr.split(/[-/]/);
      let year = 0;
      let month = 0;
      let day = 0;
      if (parts.length === 3) {
        if (parts[0].length === 4) {
          year = parseInt(parts[0], 10);
          month = parseInt(parts[1], 10);
          day = parseInt(parts[2], 10);
        } else {
          day = parseInt(parts[0], 10);
          month = parseInt(parts[1], 10);
          year = parseInt(parts[2], 10);
        }
      }
      if (this.persianDateService.isValidJalaliDate(year, month, day)) {
        this.selectedJalali.set({ year, month, day });
        this.viewYear.set(year);
        this.viewMonth.set(month);
      }
    } else {
      this.displayValue.set('');
      this.dayInput.set('');
      this.monthSelect.set('');
      this.yearInput.set('');
      this.selectedJalali.set(null);
    }
  }

  registerOnChange(fn: (value: string | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState?(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }

  private updateSegmentsFromJalali(jalaliStr: string): void {
    if (!jalaliStr) {
      this.dayInput.set('');
      this.monthSelect.set('');
      this.yearInput.set('');
      return;
    }

    const asciiStr = normalizePersianDigits(jalaliStr.trim());
    const parts = asciiStr.split(/[-/]/);

    const formatDigits = (str: string) =>
      this.digitsFormat === 'persian' ? toPersianDigits(str) : str;

    if (parts.length === 3) {
      if (parts[0].length === 4) {
        this.yearInput.set(formatDigits(parts[0]));
        this.monthSelect.set(parts[1] ? String(parseInt(parts[1], 10)) : '');
        this.dayInput.set(formatDigits(parts[2]));
      } else {
        this.dayInput.set(formatDigits(parts[0]));
        this.monthSelect.set(parts[1] ? String(parseInt(parts[1], 10)) : '');
        this.yearInput.set(formatDigits(parts[2]));
      }
    }
  }

  onSegmentInput(type: 'day' | 'year', event: Event): void {
    const rawVal = (event.target as HTMLInputElement).value;
    const asciiDigits = normalizePersianDigits(rawVal);
    const formatted =
      this.digitsFormat === 'persian' ? toPersianDigits(asciiDigits) : asciiDigits;

    if (type === 'day') {
      this.dayInput.set(formatted);
    } else if (type === 'year') {
      this.yearInput.set(formatted);
    }

    this.rebuildJalaliFromSegments();
  }

  onSegmentSelect(type: 'month', event: Event): void {
    const val = (event.target as HTMLSelectElement).value;
    this.monthSelect.set(val);
    this.rebuildJalaliFromSegments();
  }

  private rebuildJalaliFromSegments(): void {
    const asciiDay = normalizePersianDigits(this.dayInput()).trim();
    const asciiMonthNum = this.monthSelect().trim();
    const asciiYear = normalizePersianDigits(this.yearInput()).trim();

    if (!asciiDay && !asciiMonthNum && !asciiYear) {
      this.displayValue.set('');
      this.gregorianValue = null;
      this.selectedJalali.set(null);
      this.onChange(null);
      return;
    }

    const dayPad = asciiDay ? asciiDay.padStart(2, '0') : '';
    const monthPad = asciiMonthNum ? asciiMonthNum.padStart(2, '0') : '';
    const yearVal = asciiYear;

    const formatDigits = (str: string) =>
      this.digitsFormat === 'persian' ? toPersianDigits(str) : str;

    let display = '';

    if (dayPad || monthPad || yearVal) {
      if (this.dateFormat === 'YYYY-MM-DD') {
        display = [formatDigits(yearVal), formatDigits(monthPad), formatDigits(dayPad)]
          .filter(Boolean)
          .join('/');
      } else {
        display = [formatDigits(dayPad), formatDigits(monthPad), formatDigits(yearVal)]
          .filter(Boolean)
          .join('/');
      }
    }

    this.displayValue.set(display);

    if (asciiDay && asciiMonthNum && asciiYear && asciiYear.length === 4) {
      const gVal = this.persianDateService.toGregorianString(
        `${asciiDay}-${asciiMonthNum}-${asciiYear}`
      );
      this.gregorianValue = gVal;
      this.onChange(gVal);

      if (gVal) {
        const j = this.persianDateService.gregorianToJalali(
          parseInt(gVal.split('-')[0], 10),
          parseInt(gVal.split('-')[1], 10),
          parseInt(gVal.split('-')[2], 10)
        );
        const y = parseInt(asciiYear, 10);
        const m = parseInt(asciiMonthNum, 10);
        const d = parseInt(asciiDay, 10);
        if (this.persianDateService.isValidJalaliDate(y, m, d)) {
          this.selectedJalali.set({ year: y, month: m, day: d });
          this.viewYear.set(y);
          this.viewMonth.set(m);
        }
      }
    } else {
      this.gregorianValue = null;
      this.onChange(null);
    }
  }

  onBlur(): void {
    this.onTouched();
  }

  validate(control: AbstractControl): ValidationErrors | null {
    const val = control.value;
    const hasAnyInput =
      this.displayValue() || this.dayInput() || this.monthSelect() || this.yearInput();

    if (!val && !hasAnyInput) {
      return null;
    }

    if (hasAnyInput && !this.gregorianValue) {
      return { invalidJalaliDate: true };
    }

    return null;
  }

  // ----- Calendar popup API -----

  toggle(): void {
    if (this.disabled) return;
    if (!this.isOpen()) {
      const selected = this.selectedJalali();
      if (selected) {
        this.viewYear.set(selected.year);
        this.viewMonth.set(selected.month);
      } else {
        const today = this.todayJalali();
        this.viewYear.set(today.year);
        this.viewMonth.set(today.month);
      }
      this.view.set('days');
    }
    this.isOpen.update((value) => !value);
  }

  open(): void {
    if (this.disabled) return;
    const selected = this.selectedJalali();
    if (selected) {
      this.viewYear.set(selected.year);
      this.viewMonth.set(selected.month);
    } else {
      const today = this.todayJalali();
      this.viewYear.set(today.year);
      this.viewMonth.set(today.month);
    }
    this.view.set('days');
    this.isOpen.set(true);
  }

  close(): void {
    this.isOpen.set(false);
  }

  // View switching.
  showDayView(): void {
    this.view.set('days');
  }

  showMonthView(): void {
    this.view.set('months');
  }

  showYearView(): void {
    this.view.set('years');
  }

  openDayView(): void {
    this.showDayView();
  }

  openMonthView(): void {
    this.showMonthView();
  }

  openYearView(): void {
    this.showYearView();
  }

  hideDayView(): void {
    this.showMonthView();
  }

  hideMonthView(): void {
    this.showDayView();
  }

  hideYearView(): void {
    this.showMonthView();
  }

  setView(view: CalendarView | string): void {
    this.view.set(this.normalizeView(view));
  }

  setViewMode(view: CalendarView | string): void {
    this.setView(view);
  }

  changeView(view: CalendarView | string): void {
    this.setView(view);
  }

  private normalizeView(view: unknown): CalendarView {
    const value = String(view ?? '').toLowerCase();
    if (value.startsWith('month')) return 'months';
    if (value.startsWith('year')) return 'years';
    return 'days';
  }

  // Aliases for compatibility with possible callers.
  openCalendar(): void {
    this.open();
  }

  closeCalendar(): void {
    this.close();
  }

  toggleCalendar(): void {
    this.toggle();
  }

  showCalendar(): void {
    this.open();
  }

  hideCalendar(): void {
    this.close();
  }

  openPicker(): void {
    this.open();
  }

  closePicker(): void {
    this.close();
  }

  previousMonth(): void {
    if (this.viewMonth() === 1) {
      this.viewMonth.set(12);
      this.viewYear.update((year) => year - 1);
    } else {
      this.viewMonth.update((month) => month - 1);
    }
  }

  nextMonth(): void {
    if (this.viewMonth() === 12) {
      this.viewMonth.set(1);
      this.viewYear.update((year) => year + 1);
    } else {
      this.viewMonth.update((month) => month + 1);
    }
  }

  prevMonth(): void {
    this.previousMonth();
  }

  goToPreviousMonth(): void {
    this.previousMonth();
  }

  goToNextMonth(): void {
    this.nextMonth();
  }

  previousYear(): void {
    this.viewYear.update((year) => year - 1);
  }

  nextYear(): void {
    this.viewYear.update((year) => year + 1);
  }

  prevYear(): void {
    this.previousYear();
  }

  nextYearAlias(): void {
    this.nextYear();
  }

  previousYearPage(): void {
    this.viewYear.update((year) => year - 12);
  }

  nextYearPage(): void {
    this.viewYear.update((year) => year + 12);
  }

  previousDecade(): void {
    this.previousYearPage();
  }

  nextDecade(): void {
    this.nextYearPage();
  }

  prevYearPage(): void {
    this.previousYearPage();
  }

  nextYearPageAlias(): void {
    this.nextYearPage();
  }

  onYearInputChange(event: Event): void {
    const rawValue = (event.target as HTMLInputElement).value;
    const asciiYear = normalizePersianDigits(rawValue).trim();
    const year = parseInt(asciiYear, 10);
    if (!Number.isFinite(year)) return;
    this.viewYear.set(year);
  }

  onYearInput(event: Event): void {
    this.onYearInputChange(event);
  }

  selectMonth(month: number | string): void {
    const value = typeof month === 'string' ? normalizePersianDigits(month).trim() : month;
    const monthNumber = typeof value === 'string' ? parseInt(value, 10) : value;
    if (!Number.isFinite(monthNumber) || monthNumber < 1 || monthNumber > 12) return;

    this.viewMonth.set(monthNumber);
    this.showDayView();
  }

  // Aliases for month selection.
  onMonthSelect(month: number | string): void {
    this.selectMonth(month);
  }

  chooseMonth(month: number | string): void {
    this.selectMonth(month);
  }

  pickMonth(month: number | string): void {
    this.selectMonth(month);
  }

  onMonthClick(month: number | string): void {
    this.selectMonth(month);
  }

  monthSelected(month: number | string): void {
    this.selectMonth(month);
  }

  selectYear(year: number | string): void {
    const value = typeof year === 'string' ? normalizePersianDigits(year).trim() : year;
    const yearNumber = typeof value === 'string' ? parseInt(value, 10) : value;
    if (!Number.isFinite(yearNumber)) return;

    this.viewYear.set(yearNumber);
    this.showMonthView();
  }

  // Aliases for year selection.
  onYearSelect(year: number | string): void {
    this.selectYear(year);
  }

  chooseYear(year: number | string): void {
    this.selectYear(year);
  }

  pickYear(year: number | string): void {
    this.selectYear(year);
  }

  onYearClick(year: number | string): void {
    this.selectYear(year);
  }

  yearSelected(year: number | string): void {
    this.selectYear(year);
  }

  setYear(year: number | string): void {
    this.selectYear(year);
  }

  changeYear(year: number | string): void {
    this.selectYear(year);
  }

  goToYear(year: number | string): void {
    this.selectYear(year);
  }

  selectDay(day: number): void {
    const year = this.viewYear();
    const month = this.viewMonth();
    if (!this.persianDateService.isValidJalaliDate(year, month, day)) {
      return;
    }

    const gregorian = this.persianDateService.jalaliToGregorian(year, month, day);
    const gregorianStr = `${String(gregorian.year).padStart(4, '0')}-${String(
      gregorian.month
    ).padStart(2, '0')}-${String(gregorian.day).padStart(2, '0')}`;

    this.selectedJalali.set({ year, month, day });
    this.gregorianValue = gregorianStr;
    const jalaliStr = this.persianDateService.toJalaliString(
      gregorianStr,
      this.digitsFormat,
      this.dateFormat
    );
    this.displayValue.set(jalaliStr);
    this.updateSegmentsFromJalali(jalaliStr);
    this.onChange(gregorianStr);
    this.close();
  }

  selectDate(day: number): void {
    this.selectDay(day);
  }

  onSelectDate(day: number): void {
    this.selectDay(day);
  }

  onDaySelect(day: number): void {
    this.selectDay(day);
  }

  chooseDate(day: number): void {
    this.selectDay(day);
  }

  pickDate(day: number): void {
    this.selectDay(day);
  }

  onDayClick(day: number): void {
    this.selectDay(day);
  }

  selectJalaliDate(year: number, month: number, day: number): void {
    this.viewYear.set(year);
    this.viewMonth.set(month);
    this.selectDay(day);
  }

  selectToday(): void {
    const today = this.todayJalali();
    this.viewYear.set(today.year);
    this.viewMonth.set(today.month);
    this.view.set('days');
    this.selectDay(today.day);
  }

  today(): void {
    this.selectToday();
  }

  goToToday(): void {
    this.selectToday();
  }

  clear(): void {
    this.displayValue.set('');
    this.dayInput.set('');
    this.monthSelect.set('');
    this.yearInput.set('');
    this.selectedJalali.set(null);
    this.gregorianValue = null;
    this.onChange(null);
    this.onTouched();
    this.view.set('days');
  }

  clearDate(): void {
    this.clear();
  }

  clearSelection(): void {
    this.clear();
  }

  clearValue(): void {
    this.clear();
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.close();
      return;
    }
    if ((event.key === 'Enter' || event.key === ' ') && !this.isOpen()) {
      event.preventDefault();
      this.toggle();
    }
  }

  private todayJalali(): { year: number; month: number; day: number } {
    const now = new Date();
    return this.persianDateService.gregorianToJalali(
      now.getFullYear(),
      now.getMonth() + 1,
      now.getDate()
    );
  }

  private daysInJalaliMonth(year: number, month: number): number {
    if (month <= 6) return 31;
    if (month <= 11) return 30;
    return this.persianDateService.isJalaliLeapYear(year) ? 30 : 29;
  }

  toPersianDigits(value: number | string): string {
    return toPersianDigits(String(value));
  }
}
