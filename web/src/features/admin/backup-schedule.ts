import { ApiError } from '@/lib/api/errors';

type Schedule = { cron: string; timezone: string };
type Preview =
  | { kind: 'ready'; dates: string[] }
  | { kind: 'pending' | 'invalid' | 'unavailable' };

export function sameSchedule(left: Schedule, right: Schedule): boolean {
  return left.cron === right.cron && left.timezone === right.timezone;
}

export function schedulePreview(
  saved: Schedule,
  draft: Schedule,
  savedDates: string[],
  preview: { dates?: string[]; error?: unknown },
): Preview {
  if (sameSchedule(saved, draft)) {
    return savedDates.length ? { kind: 'ready', dates: savedDates } : { kind: 'invalid' };
  }
  if (preview.error) {
    return preview.error instanceof ApiError && preview.error.code === 'BACKUP_CONFIG_INVALID'
      ? { kind: 'invalid' }
      : { kind: 'unavailable' };
  }
  if (!preview.dates) return { kind: 'pending' };
  return preview.dates.length ? { kind: 'ready', dates: preview.dates } : { kind: 'invalid' };
}
