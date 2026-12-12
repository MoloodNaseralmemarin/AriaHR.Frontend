/**
 * Utilities for normalizing and validating Iranian mobile numbers and Persian digits.
 *
 * Accepts input typed with Persian (۰-۹) or Arabic-Indic (٠-٩) digits and
 * normalizes it to standard ASCII digits before validation, since users on
 * Persian keyboards frequently type native-script digits.
 */

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/** Converts Persian/Arabic-Indic digits to ASCII and strips everything else non-numeric. */
export function normalizeMobileNumber(raw: string): string {
  if (!raw) {
    return '';
  }

  let result = '';
  for (const char of raw) {
    const persianIndex = PERSIAN_DIGITS.indexOf(char);
    const arabicIndex = ARABIC_DIGITS.indexOf(char);

    if (persianIndex !== -1) {
      result += String(persianIndex);
    } else if (arabicIndex !== -1) {
      result += String(arabicIndex);
    } else if (char >= '0' && char <= '9') {
      result += char;
    }
    // Any other character (spaces, dashes, +98 prefix remnants, letters) is dropped.
  }

  // Normalize common "+98" / "0098" country-code prefixes to the local 09... form.
  if (result.startsWith('0098')) {
    result = '0' + result.slice(4);
  } else if (result.startsWith('98') && result.length === 12) {
    result = '0' + result.slice(2);
  }

  return result;
}

/**
 * Converts Persian/Arabic-Indic digits to ASCII while preserving separators like `-` and `/`.
 */
export function normalizePersianDigits(raw: string): string {
  if (!raw) {
    return '';
  }

  let result = '';
  for (const char of raw) {
    const persianIndex = PERSIAN_DIGITS.indexOf(char);
    const arabicIndex = ARABIC_DIGITS.indexOf(char);

    if (persianIndex !== -1) {
      result += String(persianIndex);
    } else if (arabicIndex !== -1) {
      result += String(arabicIndex);
    } else if ((char >= '0' && char <= '9') || char === '-' || char === '/') {
      result += char;
    }
  }

  return result;
}

const IRAN_MOBILE_REGEX = /^09\d{9}$/;

/** Iranian landline: trunk `0`, 2-3 digit area code, 7 digit number (11 digits). */
export const IRAN_LANDLINE_REGEX = /^0\d{9,10}$/;

/** Longest accepted value for both mobile and landline inputs. */
export const MAX_PHONE_DIGITS = 11;

/** Mobile number format used by the forms and mirrored by the backend. */
export const IRAN_MOBILE_PATTERN = IRAN_MOBILE_REGEX;

/** Landline format used by the forms and mirrored by the backend. */
export const IRAN_LANDLINE_PATTERN = IRAN_LANDLINE_REGEX;

/**
 * Keeps the digits of a phone input, converts Persian/Arabic-Indic digits to
 * ASCII and stops at `maxDigits`.
 *
 * Typed text and pasted text go through the same function, so no extra digit is
 * accepted after the limit and no letter or symbol reaches the form value.
 */
export function sanitizePhoneDigits(raw: string | null | undefined, maxDigits = MAX_PHONE_DIGITS): string {
  if (!raw) {
    return '';
  }

  let result = '';
  for (const char of raw) {
    const persianIndex = PERSIAN_DIGITS.indexOf(char);
    const arabicIndex = ARABIC_DIGITS.indexOf(char);
    const digit =
      persianIndex !== -1
        ? String(persianIndex)
        : arabicIndex !== -1
          ? String(arabicIndex)
          : char >= '0' && char <= '9'
            ? char
            : '';

    if (!digit) {
      continue;
    }

    result += digit;
    if (result.length === maxDigits) {
      break;
    }
  }

  return result;
}

const MASK_CHARACTER = '\u2022';

/**
 * Masks the middle digits of a normalized mobile number for display only
 * (e.g. `09171234567` -> `0917••••567`).
 *
 * Callers must keep using the unmasked normalized value for API requests;
 * masking never changes the number that is verified.
 */
export function maskMobileNumber(normalized: string): string {
  if (!normalized) {
    return '';
  }

  const digits = normalized.replace(/\D/g, '');
  const visibleStart = 4;
  const visibleEnd = 3;

  if (digits.length <= visibleStart + visibleEnd) {
    return digits;
  }

  return (
    digits.slice(0, visibleStart) +
    MASK_CHARACTER.repeat(digits.length - visibleStart - visibleEnd) +
    digits.slice(-visibleEnd)
  );
}

/** Returns true only for exactly 11 digits, starting with 09. */
export function isValidIranianMobile(normalized: string): boolean {
  return IRAN_MOBILE_REGEX.test(normalized);
}

/** Converts ASCII digits (0-9) in a string to Persian digits (۰-۹). */
export function toPersianDigits(input: string | number): string {
  if (input === null || input === undefined) {
    return '';
  }
  const str = String(input);
  return str.replace(/\d/g, (digit) => PERSIAN_DIGITS[parseInt(digit, 10)]);
}
