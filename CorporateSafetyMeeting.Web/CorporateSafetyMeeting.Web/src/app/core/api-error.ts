import { HttpErrorResponse } from '@angular/common/http';

/**
 * The message to show for a failed API call: the server's validation messages or message when it sent them,
 * a connection hint when the API could not be reached, otherwise the page's own fallback text.
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) return error instanceof Error && error.message ? error.message : fallback;
  if (error.status === 0) return 'Unable to connect to the Corporate Safety Meeting API. Please try again.';
  const body = error.error;
  if (!body || typeof body !== 'object') return fallback;
  const errors = body.errors;
  const details: unknown[] = Array.isArray(errors) ? errors : errors && typeof errors === 'object' ? Object.values(errors).flat() : [];
  const messages = details.filter((value): value is string => typeof value === 'string');
  return messages.join(' ') || (typeof body.message === 'string' && body.message) || (typeof body.title === 'string' && body.title) || fallback;
}
