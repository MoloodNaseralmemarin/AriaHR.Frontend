import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { PersianDigitsPipe } from '../../pipes/persian-digits.pipe';

@Component({
  selector: 'app-list-pagination',
  standalone: true,
  imports: [PersianDigitsPipe],
  template: `
    <nav class="flex flex-wrap items-center justify-center gap-2 pt-2" aria-label="صفحه‌بندی">
      <button
        type="button"
        (click)="pageChange.emit(page - 1)"
        [disabled]="page <= 1"
        aria-label="صفحه قبلی"
        class="inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
      >قبلی</button>
      <span class="min-w-24 text-center text-xs text-slate-500">صفحه {{ page | persianDigits }} از {{ totalPages | persianDigits }}</span>
      <button
        type="button"
        (click)="pageChange.emit(page + 1)"
        [disabled]="page >= totalPages"
        aria-label="صفحه بعدی"
        class="inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
      >بعدی</button>
    </nav>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ListPaginationComponent {
  @Input() page = 1;
  @Input() totalPages = 1;
  @Output() pageChange = new EventEmitter<number>();
}
