import { describe, expect, it } from 'vitest';
import { defaultWorkingHours, isOpen, localTime } from '../src/store-info';

const hours = { ...defaultWorkingHours, enabled: true };
// 28 Nov 2026 adalah hari Sabtu.
const at = (iso: string) => new Date(iso);

describe('jam kerja', () => {
  it('membaca hari & jam setempat di zona waktu toko', () => {
    expect(localTime(at('2026-11-28T03:30:00Z'), 'Asia/Jakarta')).toEqual({ day: 'sabtu', hhmm: '10:30' });
    expect(localTime(at('2026-11-28T03:30:00Z'), 'Asia/Jayapura')).toEqual({ day: 'sabtu', hhmm: '12:30' });
  });

  it('buka di dalam jam kerja, tutup di luar dan pada hari libur', () => {
    expect(isOpen(hours, at('2026-11-28T03:30:00Z'), 'Asia/Jakarta')).toBe(true); // Sabtu 10:30
    expect(isOpen(hours, at('2026-11-28T08:00:00Z'), 'Asia/Jakarta')).toBe(false); // Sabtu 15:00, tutup 14:00
    expect(isOpen(hours, at('2026-11-29T03:30:00Z'), 'Asia/Jakarta')).toBe(false); // Minggu libur
  });

  it('jam tutup tidak termasuk (17:00 sudah tutup)', () => {
    expect(isOpen(hours, at('2026-11-27T10:00:00Z'), 'Asia/Jakarta')).toBe(false); // Jumat 17:00
    expect(isOpen(hours, at('2026-11-27T09:59:00Z'), 'Asia/Jakarta')).toBe(true);
  });

  it('jam kerja nonaktif berarti selalu buka', () => {
    expect(isOpen(defaultWorkingHours, at('2026-11-29T20:00:00Z'), 'Asia/Jakarta')).toBe(true);
  });
});
