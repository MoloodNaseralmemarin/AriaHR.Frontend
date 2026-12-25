import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PersianDigitsPipe } from '../../pipes/persian-digits.pipe';

export interface RecordDetailItem {
  label: string;
  value: string;
}

@Component({
  selector: 'app-record-details-dialog',
  standalone: true,
  imports: [CommonModule, PersianDigitsPipe],
  templateUrl: './record-details-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordDetailsDialogComponent {
  @Input() open = false;
  @Input() title = 'جزئیات';
  @Input() description = '';
  @Input() items: RecordDetailItem[] = [];
  @Output() closed = new EventEmitter<void>();
}