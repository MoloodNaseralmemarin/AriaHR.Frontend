import { ChangeDetectionStrategy, Component, Input, OnChanges, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

import { EmployeeService } from '../../services/employee.service';

@Component({
  selector: 'app-employee-avatar',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (imageUrl() && !imageFailed()) {
      <img
        [src]="imageUrl()"
        [alt]="'تصویر ' + fullName"
        [class]="imageClass"
        (error)="imageFailed.set(true)"
      />
    } @else {
      <div [class]="fallbackClass" aria-hidden="true">{{ initial }}</div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeAvatarComponent implements OnChanges, OnDestroy {
  private readonly employeeService = inject(EmployeeService);

  @Input({ required: true }) employeeId!: string;
  @Input() firstName?: string | null;
  @Input() lastName?: string | null;
  @Input() size: 'sm' | 'md' | 'lg' = 'md';

  readonly imageUrl = signal<string | null>(null);
  readonly imageFailed = signal(false);

  get fullName(): string {
    return `${this.firstName ?? ''} ${this.lastName ?? ''}`.trim();
  }

  get initial(): string {
    return this.fullName.charAt(0) || 'ک';
  }

  get imageClass(): string {
    return `${this.dimensionClass} rounded-full object-cover ring-1 ring-slate-200`;
  }

  get fallbackClass(): string {
    return `${this.dimensionClass} flex items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700`;
  }

  private get dimensionClass(): string {
    if (this.size === 'sm') return 'h-8 w-8 text-xs';
    if (this.size === 'lg') return 'h-14 w-14 text-lg';
    return 'h-10 w-10 text-sm';
  }

  ngOnChanges(): void {
    this.imageFailed.set(false);
    this.imageUrl.set(null);
    if (!this.employeeId) {
      return;
    }

    this.employeeService.getProfileImageUrl(this.employeeId).subscribe((url) => {
      this.imageUrl.set(url);
    });
  }

  ngOnDestroy(): void {
    // Object URLs are owned and reused by EmployeeService for the session.
  }
}
