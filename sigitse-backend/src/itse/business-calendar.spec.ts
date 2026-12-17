import {
  calculateCertificateDates,
  calculateDueDate,
  limaDate,
} from './business-calendar';

describe('Lima business calendar', () => {
  it('counts nine weekdays after the start date and skips seeded holidays', () => {
    const start = new Date('2026-11-02T18:00:00.000Z');
    const holidays = new Set(['2026-11-09']);

    expect(calculateDueDate(start, holidays).toISOString().slice(0, 10)).toBe(
      '2026-11-16',
    );
  });

  it('uses the Lima calendar date when the server timestamp is near midnight UTC', () => {
    expect(limaDate(new Date('2026-11-03T02:00:00.000Z'))).toBe('2026-11-02');
  });

  it('supports two-business-day deadlines for document subsanation skipping weekends and holidays', () => {
    const friday = new Date('2026-12-18T16:00:00.000Z');
    const holidays = new Set(['2026-12-21']);

    expect(calculateDueDate(friday, holidays, 2).toISOString().slice(0, 10)).toBe(
      '2026-12-23',
    );
  });

  it('calculates certificate issuance, 2-year expiry, and 30-business-day renewal reference', () => {
    const issuedAt = new Date('2026-12-17T15:00:00.000Z');
    const holidays = new Set(['2028-12-08']);
    const dates = calculateCertificateDates(issuedAt, holidays);

    expect(dates.issuedDate.toISOString().slice(0, 10)).toBe('2026-12-17');
    expect(dates.expiresAt.toISOString().slice(0, 10)).toBe('2028-12-17');
    // Counting 30 business days back from 2028-12-16 skipping weekends + 2028-12-08 -> 2028-11-03
    expect(dates.renewalReferenceDate.toISOString().slice(0, 10)).toBe(
      '2028-11-03',
    );
  });

  it('handles Feb 29 leap-day issuance by expiring on Feb 28 two years later', () => {
    const leapDay = new Date('2028-02-29T16:00:00.000Z');
    const dates = calculateCertificateDates(leapDay, new Set());

    expect(dates.issuedDate.toISOString().slice(0, 10)).toBe('2028-02-29');
    expect(dates.expiresAt.toISOString().slice(0, 10)).toBe('2030-02-28');
  });
});
