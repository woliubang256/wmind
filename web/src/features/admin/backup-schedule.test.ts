import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api/errors';
import { schedulePreview } from './backup-schedule';

const saved = { cron: '0 3 * * *', timezone: 'Asia/Shanghai' };
const dates = Array.from({ length: 5 }, (_, index) => `2026-12-${11 + index}T03:00:00+08:00`);

describe('backup schedule preview', () => {
  it('uses saved 03:00 runs even when a preview request failed', () => {
    expect(schedulePreview(saved, saved, dates, { error: new Error('offline') }))
      .toEqual({ kind: 'ready', dates });
  });

  it('distinguishes an invalid draft from an unavailable preview', () => {
    const draft = { ...saved, cron: 'invalid' };
    const invalid = new ApiError({ error: { code: 'BACKUP_CONFIG_INVALID', message: '' } }, 400);
    expect(schedulePreview(saved, draft, dates, { error: invalid })).toEqual({ kind: 'invalid' });
    expect(schedulePreview(saved, draft, dates, { error: new Error('offline') })).toEqual({ kind: 'unavailable' });
  });

  it('waits for a draft preview and then uses its dates', () => {
    const draft = { ...saved, timezone: 'UTC' };
    expect(schedulePreview(saved, draft, dates, {})).toEqual({ kind: 'pending' });
    expect(schedulePreview(saved, draft, dates, { dates: [] })).toEqual({ kind: 'invalid' });
    expect(schedulePreview(saved, draft, dates, { dates })).toEqual({ kind: 'ready', dates });
  });
});
