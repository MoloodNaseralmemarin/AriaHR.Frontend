import { AbstractControl, ValidationErrors } from '@angular/forms';

import { getStatusFallbackMessage, parseApiError } from '../../../core/http/api-error.util';

/** Mirrors `ShiftTimeRules.MaxShiftNameLength` in the backend. */
export const MAX_SHIFT_NAME_LENGTH = 200;

/** Mirrors the backend deactivation reason rule (`reason.Trim().Length < 3`). */
export const MIN_DEACTIVATION_REASON_LENGTH = 3;

const TIME_24H_REGEX = /^(?:[01]?\d|2[0-3]):[0-5]\d$/;
const MINUTES_PER_DAY = 24 * 60;

/** Converts Persian/Arabic digits to ASCII and normalizes any `HH:mm[:ss]` to `HH:mm`. */
export function normalizeTimeString(rawTime?: string | null): string {
  if (!rawTime) return '';

  let latinDigits = rawTime
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .trim();

  const parts = latinDigits.split(':');
  if (parts.length >= 2 && parts[0] !== '' && parts[1] !== '') {
    latinDigits = `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`;
  }

  return latinDigits;
}

export function time24hValidator(control: AbstractControl): ValidationErrors | null {
  if (!control.value) return null;
  const normalized = normalizeTimeString(control.value);
  return TIME_24H_REGEX.test(normalized) ? null : { pattern: true };
}

/** Rejects names that contain only whitespace; the backend trims before saving. */
export function nonBlankShiftNameValidator(control: AbstractControl): ValidationErrors | null {
  const value = control.value;
  if (typeof value !== 'string' || value.length === 0) return null;
  return value.trim().length === 0 ? { blank: true } : null;
}

/** Resolves the user-facing message for a shift name control. */
export function shiftNameErrorMessage(errors: ValidationErrors | null | undefined): string | null {
  if (!errors) return null;
  if (errors['server']) return String(errors['server']);
  if (errors['required']) return 'نام شیفت الزامی است.';
  if (errors['blank']) return 'نام شیفت نمی‌تواند فقط شامل فاصله باشد.';
  if (errors['maxlength']) return 'نام شیفت نباید بیش از ۲۰۰ کاراکتر باشد.';
  return null;
}

/** Parses `HH:mm` / `HH:mm:ss` into minutes from midnight, or null when invalid. */
export function parseTimeToMinutes(value?: string | null): number | null {
  const normalized = normalizeTimeString(value);
  if (!TIME_24H_REGEX.test(normalized)) return null;

  const [hours, minutes] = normalized.split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  return hours * 60 + minutes;
}

/** Overnight shifts end earlier than they start and finish on the following day. */
export function isOvernightRange(startTime?: string | null, endTime?: string | null): boolean {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  if (start === null || end === null) return false;
  return end < start;
}

/** Same rule as the backend: an earlier end time is treated as the next day. */
export function computeDurationMinutes(startTime?: string | null, endTime?: string | null): number {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  if (start === null || end === null) return 0;

  let endMinutes = end;
  if (endMinutes < start) {
    endMinutes += MINUTES_PER_DAY;
  }
  return Math.max(0, endMinutes - start);
}

export interface ShiftDurationSource {
  startTime: string;
  endTime: string;
  durationMinutes?: number | null;
}

/**
 * Prefers the backend-calculated `durationMinutes` and falls back to the
 * client calculation only when an older payload omits it.
 */
export function resolveShiftDurationMinutes(shift: ShiftDurationSource): number {
  if (typeof shift.durationMinutes === 'number' && shift.durationMinutes > 0) {
    return shift.durationMinutes;
  }
  return computeDurationMinutes(shift.startTime, shift.endTime);
}

/** Formats minutes as readable Persian text; digits are converted by `persianDigits`. */
export function formatDurationMinutes(totalMinutes: number | null | undefined): string {
  if (!totalMinutes || totalMinutes <= 0) return '—';

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];

  if (hours > 0) parts.push(`${hours} ساعت`);
  if (minutes > 0) parts.push(`${minutes} دقیقه`);

  return parts.join(' و ');
}

export interface ShiftFormControls {
  name: AbstractControl;
  startTime: AbstractControl;
  endTime: AbstractControl;
}

/**
 * Maps backend validation/conflict messages onto the form.
 *
 * Field-level failures are attached to their control; a duplicate-name
 * business error (returned as one sentence) is attached to the name control.
 * Returns the remaining message for the form-level error banner, or null when
 * the error was fully shown inline.
 */
export function applyShiftApiError(
  controls: ShiftFormControls,
  error: unknown,
  fallback: string
): string | null {
  const info = parseApiError(error);
  let attached = false;

  const fieldAliases: Record<string, keyof ShiftFormControls> = {
    name: 'name',
    starttime: 'startTime',
    endtime: 'endTime',
  };

  const attach = (key: keyof ShiftFormControls, message: string): void => {
    const control = controls[key];
    const existing = { ...(control.errors ?? {}) };
    delete existing['server'];
    control.setErrors({ ...existing, server: message });
    control.markAsTouched();
    attached = true;
  };

  for (const [rawField, message] of Object.entries(info.fieldErrors)) {
    const key = fieldAliases[rawField.replace(/[^a-zA-Z]/g, '').toLowerCase()];
    if (key) {
      attach(key, message);
    }
  }

  if (!attached) {
    const isDuplicateName =
      /نام/.test(info.message) && /(قبلاً|تکراری|ثبت\s*شده)/.test(info.message);
    if (isDuplicateName) {
      attach('name', info.message);
    }
  }

  if (attached) {
    return null;
  }

  const isGenericFallback = info.message === getStatusFallbackMessage(info.status);
  return isGenericFallback && fallback ? fallback : info.message;
}
