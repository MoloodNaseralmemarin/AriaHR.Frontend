import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { PersianDigitsPipe } from '../../pipes/persian-digits.pipe';

@Component({
  selector: 'app-list-results-meta',
  standalone: true,
  imports: [PersianDigitsPipe],
  template: `
    <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500" aria-live="polite">
      <span>نمایش {{ start | persianDigits }} تا {{ end | persianDigits }} از {{ total | persianDigits }} {{ itemLabel }}</span>
      @if (pageSize) {
        <span>هر صفحه {{ pageSize | persianDigits }} مورد</span>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ListResultsMetaComponent {
  @Input() start = 0;
  @Input() end = 0;
  @Input() total = 0;
  @Input() itemLabel = 'مورد';
  @Input() pageSize?: number;
}
