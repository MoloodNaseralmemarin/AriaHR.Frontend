import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';

import { ReleaseNotificationService } from '../../../core/services/release-notification.service';
import { PersianDateService } from '../../../core/services/persian-date.service';

@Component({
  selector: 'app-release-notes-modal',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './release-notes-modal.component.html',
  styleUrls: ['./release-notes-modal.component.css'],
})
export class ReleaseNotesModalComponent {
  protected readonly service = inject(ReleaseNotificationService);
  private readonly persianDate = inject(PersianDateService);

  protected releaseDateLabel(): string {
    try {
      const date = new Date(this.service.release.releaseDate);
      return this.persianDate.formatDate(date);
    } catch {
      return this.service.release.releaseDate;
    }
  }

  protected onBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.service.dismiss();
    }
  }
}