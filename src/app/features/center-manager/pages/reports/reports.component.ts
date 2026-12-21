import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';

import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';

interface ReportLink {
  title: string;
  description: string;
  route: string;
}

@Component({
  selector: 'app-center-reports',
  standalone: true,
  imports: [CommonModule, RouterLink, PageHeaderComponent],
  templateUrl: './reports.component.html',
  styleUrls: ['./reports.component.css'],
})
export class ReportsComponent {
  reportLinks: ReportLink[] = [
    {
      title: 'گزارش تعداد کارکنان',
      description: 'تعداد کل، فعال و غیرفعال کارکنان',
      route: '/center-manager/reports/employee-headcount',
    },
    {
      title: 'دایرکتوری کارکنان',
      description: 'لیست کارکنان با صفحه‌بندی سمت سرور',
      route: '/center-manager/reports/employee-directory',
    },
    {
      title: 'گزارش ترددهای ناقص',
      description: 'لیست ترددهایی که خروج ثبت نشده است',
      route: '/center-manager/reports/incomplete-attendance',
    },
  ];
}
