import '@angular/compiler';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Injector, runInInjectionContext } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { of, throwError } from 'rxjs';

import { LeaveCategoryService } from './leave-category.service';
import { LeaveCategoryDto } from '../models/leave-category.dto';
import { CreateLeaveCategoryDto } from '../models/create-leave-category.dto';
import { UpdateLeaveCategoryDto } from '../models/update-leave-category.dto';
import { environment } from '../../../../environments/environment';

describe('LeaveCategoryService (Isolated Unit Tests)', () => {
  const mockHttpClient = {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
  };

  const baseUrl = `${environment.apiUrl}/api/requests/leave-categories`;

  const mockCategory: LeaveCategoryDto = {
    id: 'cat-1',
    organizationId: 'org-123',
    name: 'مرخصی استحقاقی',
    maxDaysPerYear: 30,
    isPaid: true,
    requiresAttachment: false,
    isActive: true,
  };

  function createService(): LeaveCategoryService {
    const injector = Injector.create({
      providers: [
        { provide: HttpClient, useValue: mockHttpClient },
      ],
    });

    return runInInjectionContext(injector, () => new LeaveCategoryService());
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getAll() should GET all leave categories from /api/requests/leave-categories', () => {
    mockHttpClient.get.mockReturnValue(of([mockCategory]));
    const service = createService();

    service.getAll().subscribe((result) => {
      expect(result).toEqual([mockCategory]);
    });

    expect(mockHttpClient.get).toHaveBeenCalledWith(`${environment.apiUrl}/api/requests/leave-categories`);
  });

  it('getAll() should preserve required fields id, organizationId, name and tolerate additional API fields', () => {
    const extendedCategoryFromApi = {
      id: 'cat-10',
      organizationId: 'org-456',
      name: 'مرخصی بدون حقوق',
      maxDaysPerYear: 60,
      isPaid: false,
      requiresAttachment: true,
      isActive: true,
      customExtraField: 'extra-value',
      metadata: { key: 'val' },
    };

    mockHttpClient.get.mockReturnValue(of([extendedCategoryFromApi]));
    const service = createService();

    service.getAll().subscribe((result) => {
      expect(result.length).toBe(1);
      const cat = result[0];
      expect(cat.id).toBe('cat-10');
      expect(cat.organizationId).toBe('org-456');
      expect(cat.name).toBe('مرخصی بدون حقوق');
      expect((cat as any).customExtraField).toBe('extra-value');
    });

    expect(mockHttpClient.get).toHaveBeenCalledWith(`${environment.apiUrl}/api/requests/leave-categories`);
  });

  it('getById() should GET category by ID', () => {
    mockHttpClient.get.mockReturnValue(of(mockCategory));
    const service = createService();

    service.getById('cat-1').subscribe((result) => {
      expect(result).toEqual(mockCategory);
    });

    expect(mockHttpClient.get).toHaveBeenCalledWith(`${baseUrl}/cat-1`);
  });

  it('create() should POST create DTO with 4 required fields', () => {
    const createDto: CreateLeaveCategoryDto = {
      name: 'مرخصی استعلاجی',
      maxDaysPerYear: 15,
      isPaid: true,
      requiresAttachment: true,
    };

    mockHttpClient.post.mockReturnValue(of(mockCategory));
    const service = createService();

    service.create(createDto).subscribe((result) => {
      expect(result).toEqual(mockCategory);
    });

    expect(mockHttpClient.post).toHaveBeenCalledWith(baseUrl, createDto);
  });

  it('update() should PUT update DTO with exact 4 required fields to /api/leave-categories/{id}', () => {
    const updateDto: UpdateLeaveCategoryDto = {
      name: 'مرخصی ویرایش شده',
      maxDaysPerYear: 20,
      isPaid: false,
      requiresAttachment: false,
    };

    mockHttpClient.put.mockReturnValue(of(mockCategory));
    const service = createService();

    service.update('cat-1', updateDto).subscribe((result) => {
      expect(result).toEqual(mockCategory);
    });

    expect(mockHttpClient.put).toHaveBeenCalledWith(`${baseUrl}/cat-1`, updateDto);
    expect(Object.keys(updateDto)).toEqual(['name', 'maxDaysPerYear', 'isPaid', 'requiresAttachment']);
  });

  it('update() should handle API error', () => {
    const updateDto: UpdateLeaveCategoryDto = {
      name: 'مرخصی ویرایش شده',
      maxDaysPerYear: 20,
      isPaid: false,
      requiresAttachment: false,
    };

    const apiError = { status: 400, message: 'Bad Request' };
    mockHttpClient.put.mockReturnValue(throwError(() => apiError));
    const service = createService();

    service.update('cat-1', updateDto).subscribe({
      next: () => expect.fail('Should have failed'),
      error: (err) => {
        expect(err).toEqual(apiError);
      },
    });

    expect(mockHttpClient.put).toHaveBeenCalledWith(`${baseUrl}/cat-1`, updateDto);
  });

  it('activate() should PATCH to activate endpoint with no request body', () => {
    mockHttpClient.patch.mockReturnValue(of({ ...mockCategory, isActive: true }));
    const service = createService();

    service.activate('cat-1').subscribe((result) => {
      expect(result.isActive).toBe(true);
    });

    expect(mockHttpClient.patch).toHaveBeenCalledWith(`${baseUrl}/cat-1/activate`, null);
  });

  it('deactivate() should PATCH to deactivate endpoint with no request body', () => {
    mockHttpClient.patch.mockReturnValue(of({ ...mockCategory, isActive: false }));
    const service = createService();

    service.deactivate('cat-1').subscribe((result) => {
      expect(result.isActive).toBe(false);
    });

    expect(mockHttpClient.patch).toHaveBeenCalledWith(`${baseUrl}/cat-1/deactivate`, null);
  });
});
