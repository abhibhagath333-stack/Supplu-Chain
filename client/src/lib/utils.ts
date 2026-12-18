import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatRelativeTime(isoString: string): string {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const absMin = Math.round(Math.abs(diffMs) / 60000);

  if (absMin < 1) return 'Just now';
  if (absMin < 60) {
    return diffMs >= 0 ? `${absMin}m ago` : `in ${absMin}m`;
  }
  const hours = Math.floor(absMin / 60);
  const mins = absMin % 60;
  const label = mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  return diffMs >= 0 ? `${label} ago` : `in ${label}`;
}

/**
 * Formats UTC ISO timestamps into Indian Standard Time (Asia/Kolkata)
 * using DD-MM-YYYY and 24-hour HH:mm notation.
 */
export function formatDateTime(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value || '';

  return `${get('day')}-${get('month')}-${get('year')} ${get('hour')}:${get('minute')} IST`;
}

export function formatIstDate(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value || '';

  return `${get('day')}-${get('month')}-${get('year')}`;
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-IN').format(n);
}

export function formatInr(amount: number | null | undefined): string {
  const val = amount ?? 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(val);
}

export function formatKm(km: number | null | undefined): string {
  if (!km || km <= 0) return '—';
  return `${new Intl.NumberFormat('en-IN').format(Math.round(km))} km`;
}
