import {
  DUPLICATE_CENTER_NAME_MESSAGE,
  parseApiError,
} from '../../../core/http/api-error.util';
import { toPersianDigits } from '../../../shared/utils/mobile-number.util';

/** Form controls of the system-admin "create/edit center" forms. */
export type CreateCenterField =
  | 'centerName'
  | 'centerCode'
  | 'centerType'
  | 'address'
  | 'phone'
  | 'managerFirstName'
  | 'managerLastName'
  | 'managerMobile'
  | 'managerEmail';

export interface CreateCenterFieldErrors {
  /** Messages keyed by the Angular form control they belong to. */
  errors: Partial<Record<CreateCenterField, string>>;
  /** Errors this form cannot render (never silently dropped). */
  general: string | null;
}

/**
 * Field names of `CreateOrganizationRequest` / `UpdateOrganizationRequest`
 * mapped to the form controls. Keys are normalized (letters only, lowercase)
 * before lookup.
 */
const FIELD_ALIASES: Readonly<Record<string, CreateCenterField>> = {
  name: 'centerName',
  centername: 'centerName',
  title: 'centerName',
  code: 'centerCode',
  centercode: 'centerCode',
  type: 'centerType',
  orgtype: 'centerType',
  organizationtype: 'centerType',
  address: 'address',
  phone: 'phone',
  centrphone: 'phone',
  centerphone: 'phone',
  managerfirstname: 'managerFirstName',
  managerlastname: 'managerLastName',
  managermobile: 'managerMobile',
  managerphone: 'managerMobile',
  manageremail: 'managerEmail',
};

const FIELD_LABELS: Readonly<Record<CreateCenterField, string>> = {
  centerName: 'نام مرکز',
  centerCode: 'کد مرکز',
  centerType: 'نوع مرکز',
  address: 'آدرس مرکز',
  phone: 'شماره تماس مرکز',
  managerFirstName: 'نام مدیر',
  managerLastName: 'نام خانوادگی مدیر',
  managerMobile: 'شماره موبایل مدیر',
  managerEmail: 'ایمیل مدیر',
};

const DUPLICATE_FIELD_MESSAGES: Partial<Record<CreateCenterField, string>> = {
  centerName: DUPLICATE_CENTER_NAME_MESSAGE,
  centerCode: 'کد مرکز قبلاً ثبت شده است.',
  phone: 'شماره تماس مرکز قبلاً ثبت شده است.',
  managerMobile: 'کاربری با این شماره موبایل قبلاً ثبت شده است.',
  managerEmail: 'کاربری با این ایمیل قبلاً ثبت شده است.',
};

const DUPLICATE_PATTERN =
  /already\s+(?:exists|exist|taken|registered|in\s+use)|duplicate|تکراری|قبلاً[^\n]{0,40}?ثبت\s+شده|یکسان/i;
const REQUIRED_PATTERN = /required|must not be empty|must not be null|الزامی/i;
const MAX_LENGTH_PATTERN = /maximum length of\s+(\d+)|حداکثر\s+(\d+)|بیشتر از\s+(\d+)/i;
const MIN_LENGTH_PATTERN = /minimum length of\s+(\d+)|حداقل\s+(\d+)/i;
const EMAIL_PATTERN = /email|ایمیل/i;
const PHONE_PATTERN = /phone|mobile|موبایل|تلفن|شماره تماس/i;
const PERSIAN_TEXT_PATTERN = /[\u0600-\u06FF]/;

/**
 * The backend reports a duplicate through `ProblemDetails.detail` (a plain
 * Persian sentence) with no `errors` dictionary. These rules pick the form
 * field that sentence belongs to. Order matters: a specific field wins over a
 * generic one.
 */
const DETAIL_DUPLICATE_RULES: ReadonlyArray<{ pattern: RegExp; field: CreateCenterField }> = [
  { pattern: /ایمیل|email/i, field: 'managerEmail' },
  { pattern: /موبایل|همراه|mobile/i, field: 'managerMobile' },
  { pattern: /شماره تماس|تلفن|phone/i, field: 'phone' },
  { pattern: /کد|code/i, field: 'centerCode' },
  { pattern: /نام|name/i, field: 'centerName' },
];

/**
 * Turns a failed `POST /api/organizations` or `PUT /api/organizations/{id}`
 * into field-level Persian messages for the form, plus at most one general
 * message for errors it cannot place.
 *
 * Duplicate failures are always mapped onto the affected control (even when
 * the backend reports them only in `detail`), so the user sees the message
 * once, directly below the field, and never sees technical parameter names.
 */
export function resolveCreateCenterFieldErrors(error: unknown): CreateCenterFieldErrors {
  const info = parseApiError(error);
  const errors: Partial<Record<CreateCenterField, string>> = {};
  const unmatched: string[] = [];

  for (const [rawField, rawMessage] of Object.entries(info.fieldErrors)) {
    const field = FIELD_ALIASES[normalizeFieldKey(rawField)];
    if (!field) {
      unmatched.push(rawMessage);
      continue;
    }
    errors[field] = translateCenterFieldError(field, rawMessage);
  }

  // A duplicate can arrive only as a ProblemDetails detail/title.
  const mappedCount = Object.keys(errors).length;
  if (mappedCount === 0 && isDuplicateCenterNameError(error)) {
    errors.centerName = DUPLICATE_CENTER_NAME_MESSAGE;
  } else if (Object.keys(errors).length === 0) {
    const detailField = resolveDetailDuplicateField(info.message);
    if (detailField) {
      errors[detailField] = translateCenterFieldError(detailField, info.message);
    }
  }

  let general: string | null = unmatched.length > 0 ? [...new Set(unmatched)].join('؛ ') : null;

  if (Object.keys(errors).length === 0 && !general) {
    general = info.message;
  }

  return { errors, general };
}

/** True when the failure is (or mentions) a duplicate center name. */
export function isDuplicateCenterNameError(error: unknown): boolean {
  const info = parseApiError(error);
  const candidates = [info.message, info.detail, info.title].filter(
    (candidate): candidate is string => !!candidate
  );

  return candidates.some(
    (candidate) =>
      candidate === DUPLICATE_CENTER_NAME_MESSAGE ||
      (DUPLICATE_PATTERN.test(candidate) &&
        /نام|name/i.test(candidate) &&
        /مرکز|center|organisation|organization/i.test(candidate))
  );
}

/** Picks the form field a duplicate sentence from `detail` belongs to. */
function resolveDetailDuplicateField(message: string | null): CreateCenterField | null {
  if (!message || !DUPLICATE_PATTERN.test(message)) {
    return null;
  }

  for (const rule of DETAIL_DUPLICATE_RULES) {
    if (rule.pattern.test(message)) {
      return rule.field;
    }
  }

  return null;
}

/** Translates one ASP.NET Core validation message for a center form field. */
function translateCenterFieldError(field: CreateCenterField, serverMessage: string): string {
  const message = serverMessage.trim();

  if (!message) {
    return 'مقدار وارد شده معتبر نیست.';
  }

  if (message === DUPLICATE_CENTER_NAME_MESSAGE) {
    return message;
  }

  if (DUPLICATE_PATTERN.test(message)) {
    return DUPLICATE_FIELD_MESSAGES[field] ?? 'این مقدار قبلاً ثبت شده است.';
  }

  const maxLengthMatch = MAX_LENGTH_PATTERN.exec(message);
  const maxLength = Number(maxLengthMatch?.[1] ?? maxLengthMatch?.[2] ?? maxLengthMatch?.[3]);
  if (maxLength > 0) {
    return `حداکثر ${toPersianDigits(maxLength)} کاراکتر مجاز است.`;
  }

  const minLengthMatch = MIN_LENGTH_PATTERN.exec(message);
  const minLength = Number(minLengthMatch?.[1] ?? minLengthMatch?.[2]);
  if (minLength > 0) {
    return `حداقل ${toPersianDigits(minLength)} کاراکتر وارد کنید.`;
  }

  if (REQUIRED_PATTERN.test(message)) {
    return `${FIELD_LABELS[field]} الزامی است.`;
  }

  if (field === 'managerEmail' && EMAIL_PATTERN.test(message)) {
    return 'فرمت ایمیل وارد شده معتبر نیست.';
  }

  if ((field === 'phone' || field === 'managerMobile') && PHONE_PATTERN.test(message)) {
    return field === 'managerMobile'
      ? 'شماره موبایل باید ۱۱ رقم بوده و با ۰۹ شروع شود.'
      : 'فرمت شماره تماس معتبر نیست (مثلاً ۰۲۱۱۲۳۴۵۶۷۸).';
  }

  // A Persian sentence is already user-facing; keep the backend's feedback.
  if (PERSIAN_TEXT_PATTERN.test(message)) {
    return message;
  }

  return 'مقدار وارد شده معتبر است.';
}

function normalizeFieldKey(rawKey: string): string {
  const segments = rawKey.split('.').filter((segment) => segment.length > 0);
  const lastSegment = segments[segments.length - 1] ?? rawKey;
  return lastSegment.replace(/[^a-zA-Z]/g, '').toLowerCase();
}
