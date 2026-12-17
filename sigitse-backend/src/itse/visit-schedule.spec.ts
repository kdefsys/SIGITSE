import { BadRequestException } from '@nestjs/common';
import { VisitStatus } from '@prisma/client';
import {
  findOverlappingVisit,
  hasScheduleOverlap,
  parseScheduledDate,
  parseTimeToMinutes,
  validateVisitWindow,
} from './visit-schedule';

describe('visit-schedule (HU-018)', () => {
  it('parses valid HH:mm times and rejects malformed times', () => {
    expect(parseTimeToMinutes('09:30')).toBe(570);
    expect(parseTimeToMinutes('23:59')).toBe(1439);
    expect(() => parseTimeToMinutes('24:00')).toThrow(BadRequestException);
    expect(() => parseTimeToMinutes('09:60')).toThrow(BadRequestException);
    expect(() => parseTimeToMinutes('9:30')).toThrow(BadRequestException);
  });

  it('parses real YYYY-MM-DD dates and rejects invalid calendar dates', () => {
    const parsed = parseScheduledDate('2026-12-22');
    expect(parsed.toISOString().slice(0, 10)).toBe('2026-12-22');
    expect(() => parseScheduledDate('2026-02-30')).toThrow(
      BadRequestException,
    );
    expect(() => parseScheduledDate('22-12-2026')).toThrow(
      BadRequestException,
    );
  });

  it('validates visit window duration (15 min to 8 hours) and order', () => {
    const valid = validateVisitWindow('2026-12-22', '09:00', '10:30');
    expect(valid.scheduledDate.toISOString().slice(0, 10)).toBe('2026-12-22');
    expect(valid.startTime).toBe('09:00');
    expect(valid.endTime).toBe('10:30');

    expect(() => validateVisitWindow('2026-12-22', '10:00', '10:00')).toThrow(
      BadRequestException,
    );
    expect(() => validateVisitWindow('2026-12-22', '10:00', '10:10')).toThrow(
      BadRequestException,
    );
    expect(() => validateVisitWindow('2026-12-22', '08:00', '17:00')).toThrow(
      BadRequestException,
    );
  });

  it('detects half-open schedule overlaps accurately', () => {
    expect(hasScheduleOverlap('09:00', '10:00', '10:00', '11:00')).toBe(false);
    expect(hasScheduleOverlap('10:00', '11:00', '09:00', '10:00')).toBe(false);
    expect(hasScheduleOverlap('09:00', '10:30', '10:00', '11:00')).toBe(true);
    expect(hasScheduleOverlap('09:00', '12:00', '10:00', '11:00')).toBe(true);
  });

  it('checks only PROGRAMADA or INICIADA visits on the same date for overlap', () => {
    const visits = [
      {
        id: 1,
        itseRequestId: 10,
        scheduledDate: new Date('2026-12-22T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '10:30',
        status: VisitStatus.CANCELADA,
      },
      {
        id: 2,
        itseRequestId: 11,
        scheduledDate: new Date('2026-12-22T00:00:00.000Z'),
        startTime: '11:00',
        endTime: '12:30',
        status: VisitStatus.PROGRAMADA,
      },
      {
        id: 3,
        itseRequestId: 12,
        scheduledDate: new Date('2026-12-23T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '10:30',
        status: VisitStatus.INICIADA,
      },
    ];

    expect(
      findOverlappingVisit(visits, {
        scheduledDate: new Date('2026-12-22T00:00:00.000Z'),
        startTime: '09:30',
        endTime: '11:00',
      }),
    ).toBeNull();

    expect(
      findOverlappingVisit(visits, {
        scheduledDate: new Date('2026-12-22T00:00:00.000Z'),
        startTime: '12:00',
        endTime: '13:00',
      })?.id,
    ).toBe(2);

    expect(
      findOverlappingVisit(
        visits,
        {
          scheduledDate: new Date('2026-12-22T00:00:00.000Z'),
          startTime: '12:00',
          endTime: '13:00',
        },
        2,
      ),
    ).toBeNull();
  });
});
