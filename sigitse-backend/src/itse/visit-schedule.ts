import { BadRequestException } from '@nestjs/common';
import { VisitStatus } from '@prisma/client';

const ACTIVE_VISIT_STATUSES: ReadonlySet<VisitStatus> = new Set([
  VisitStatus.PROGRAMADA,
  VisitStatus.INICIADA,
]);

export interface ScheduledVisitCandidate {
  id: number;
  itseRequestId: number;
  scheduledDate: Date;
  startTime: string;
  endTime: string;
  status: VisitStatus;
}

export function parseTimeToMinutes(value: string): number {
  const trimmed = value.trim();
  if (!/^\d{2}:\d{2}$/.test(trimmed)) {
    throw new BadRequestException(
      'Ingresa una hora válida en formato HH:mm (ej. 09:30).',
    );
  }
  const [hourStr, minuteStr] = trimmed.split(':');
  const hours = Number(hourStr);
  const minutes = Number(minuteStr);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    throw new BadRequestException(
      'La hora debe estar entre 00:00 y 23:59.',
    );
  }
  return hours * 60 + minutes;
}

export function parseScheduledDate(value: string): Date {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new BadRequestException(
      'Ingresa una fecha válida en formato YYYY-MM-DD.',
    );
  }
  const [year, month, day] = trimmed.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new BadRequestException('La fecha de visita no existe en el calendario.');
  }
  return date;
}

export function validateVisitWindow(
  scheduledDateStr: string,
  startTimeStr: string,
  endTimeStr: string,
): { scheduledDate: Date; startTime: string; endTime: string } {
  const scheduledDate = parseScheduledDate(scheduledDateStr);
  const startMinutes = parseTimeToMinutes(startTimeStr);
  const endMinutes = parseTimeToMinutes(endTimeStr);

  if (endMinutes <= startMinutes) {
    throw new BadRequestException(
      'La hora de fin debe ser posterior a la hora de inicio.',
    );
  }
  const duration = endMinutes - startMinutes;
  if (duration < 15 || duration > 8 * 60) {
    throw new BadRequestException(
      'La duración de la visita debe estar entre 15 minutos y 8 horas.',
    );
  }

  return {
    scheduledDate,
    startTime: startTimeStr.trim(),
    endTime: endTimeStr.trim(),
  };
}

export function hasScheduleOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean {
  const startA = parseTimeToMinutes(aStart);
  const endA = parseTimeToMinutes(aEnd);
  const startB = parseTimeToMinutes(bStart);
  const endB = parseTimeToMinutes(bEnd);
  return startA < endB && startB < endA;
}

export function findOverlappingVisit<T extends ScheduledVisitCandidate>(
  visits: readonly T[],
  candidate: { scheduledDate: Date; startTime: string; endTime: string },
  excludeVisitId?: number,
): T | null {
  const targetDay = candidate.scheduledDate.toISOString().slice(0, 10);
  for (const visit of visits) {
    if (excludeVisitId !== undefined && visit.id === excludeVisitId) continue;
    if (!ACTIVE_VISIT_STATUSES.has(visit.status)) continue;
    if (visit.scheduledDate.toISOString().slice(0, 10) !== targetDay) continue;
    if (
      hasScheduleOverlap(
        visit.startTime,
        visit.endTime,
        candidate.startTime,
        candidate.endTime,
      )
    ) {
      return visit;
    }
  }
  return null;
}
