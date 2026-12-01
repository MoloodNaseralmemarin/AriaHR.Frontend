import { Pipe, PipeTransform, inject } from '@angular/core';
import { PersianDateService } from '../../core/services/persian-date.service';

/**
 * Renders a UTC ISO timestamp as a Jalali date and time in Tehran time.
 * Falls back to an em dash when the value is missing or invalid.
 */
@Pipe({
  name: 'jalaliDateTime',
  standalone: true,
})
export class JalaliDateTimePipe implements PipeTransform {
  private readonly persianDateService = inject(PersianDateService);

  transform(value: string | Date | null | undefined): string {
    return this.persianDateService.toJalaliDateTime(value) || '—';
  }
}
