import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-view-details-action',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './view-details-action.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ViewDetailsActionComponent {
  @Input() link: string | any[] | null = null;
  @Input() label = 'مشاهده جزئیات';
  @Input() ariaLabel = 'مشاهده جزئیات';
  @Input() block = false;
  @Output() activate = new EventEmitter<void>();
}