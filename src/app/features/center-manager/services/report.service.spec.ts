import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { ReportService } from './report.service';

describe('ReportService', () => {
  let service: ReportService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), ReportService],
    });
    service = TestBed.inject(ReportService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('requests employee headcount with organizationId', () => {
    service.getEmployeeHeadcount('org-1').subscribe();

    const req = httpMock.expectOne((r) => r.url.includes('/api/reports/employees/headcount'));
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('organizationId')).toBe('org-1');
    req.flush({ data: { organizationId: 'org-1', activeCount: 1, inactiveCount: 0, totalCount: 1 }, generatedAtUtc: '2026-01-01T00:00:00Z', timeZone: 'Asia/Tehran' });
  });

  it('requests employee directory with pagination params', () => {
    service.getEmployeeDirectory({ organizationId: 'org-1', page: 2, pageSize: 20 }).subscribe();

    const req = httpMock.expectOne((r) => r.url.includes('/api/reports/employees/directory'));
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('organizationId')).toBe('org-1');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('20');
    req.flush({ data: { items: [], page: 2, pageSize: 20, totalCount: 0, totalPages: 0 }, generatedAtUtc: '2026-01-01T00:00:00Z', timeZone: 'Asia/Tehran' });
  });

  it('requests incomplete attendance with filters and pagination', () => {
    service.getIncompleteAttendance({
      organizationId: 'org-1',
      startDate: '2026-05-01',
      endDate: '2026-05-02',
      page: 1,
      pageSize: 20,
      employeeId: 'emp-1',
    }).subscribe();

    const req = httpMock.expectOne((r) => r.url.includes('/api/reports/attendance/incomplete'));
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('organizationId')).toBe('org-1');
    expect(req.request.params.get('startDate')).toBe('2026-05-01');
    expect(req.request.params.get('endDate')).toBe('2026-05-02');
    expect(req.request.params.get('page')).toBe('1');
    expect(req.request.params.get('pageSize')).toBe('20');
    expect(req.request.params.get('employeeId')).toBe('emp-1');
    req.flush({ data: { items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 }, generatedAtUtc: '2026-01-01T00:00:00Z', timeZone: 'Asia/Tehran' });
  });

  it('omits organizationId when not provided (SystemAdmin cross-organization case)', () => {
    service.getIncompleteAttendance({ startDate: '2026-05-01', endDate: '2026-05-02', page: 1, pageSize: 20 }).subscribe();

    const req = httpMock.expectOne((r) => r.url.includes('/api/reports/attendance/incomplete'));
    expect(req.request.params.has('organizationId')).toBe(false);
    req.flush({ data: { items: [], page: 1, pageSize: 20, totalCount: 0, totalPages: 0 }, generatedAtUtc: '2026-01-01T00:00:00Z', timeZone: 'Asia/Tehran' });
  });
});
