import { Pipe, PipeTransform, inject } from '@angular/core';
import { PersianDateService } from '../../core/services/persian-date.service';

@Pipe({
  name: 'jalali',
  standalone: true,
})
export class JalaliPipe implements PipeTransform {
  private readonly persianDateService = inject(PersianDateService);

  /**
   * Transforms a Gregorian date string (e.g., '2026-05-05') or ISO string
   * into a Jalali date string in 'YYYY-MM-DD' (default) or 'DD-MM-YYYY' format.
   * Digits are Persian by default; callers may opt into ASCII explicitly.
   */
  transform(
    value: string | null | undefined,
    digitsFormat: 'persian' | 'ascii' = 'persian',
    dateFormat: 'DD-MM-YYYY' | 'YYYY-MM-DD' = 'YYYY-MM-DD'
  ): string {
    if (!value) return '';
    return this.persianDateService.toJalaliString(value, digitsFormat, dateFormat);
  }
}
