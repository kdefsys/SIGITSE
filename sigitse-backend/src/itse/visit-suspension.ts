import { BadRequestException, ConflictException } from '@nestjs/common';
import { VisitSuspensionCause } from '@prisma/client';
import { calculateDueDate, dateOnlyUtc, limaDate } from './business-calendar';

export interface SuspensionCauseMeta {
  readonly label: string;
  readonly ruleSummary: string;
  readonly businessDaysLimit: number | null;
  readonly requiresClosureOnRepeat: boolean;
}

export const SUSPENSION_CAUSE_META: Record<
  VisitSuspensionCause,
  SuspensionCauseMeta
> = {
  [VisitSuspensionCause.AUSENCIA_ADMINISTRADO]: {
    label: 'Ausencia del administrado o persona designada',
    ruleSummary:
      'Se programa nueva fecha dentro de los 2 días hábiles siguientes; si se repite la ausencia, corresponde finalización y denegatoria.',
    businessDaysLimit: 2,
    requiresClosureOnRepeat: true,
  },
  [VisitSuspensionCause.COMPLEJIDAD_ESTABLECIMIENTO]: {
    label: 'Complejidad del establecimiento',
    ruleSummary:
      'Continuación de la diligencia dentro de los 2 días hábiles siguientes.',
    businessDaysLimit: 2,
    requiresClosureOnRepeat: false,
  },
  [VisitSuspensionCause.IMPEDIMENTO_VERIFICACION]: {
    label: 'Impedimento de acceso o verificación',
    ruleSummary:
      'Reprogramación por única vez dentro de los 2 días hábiles siguientes; si persiste, posible finalización fundamentada.',
    businessDaysLimit: 2,
    requiresClosureOnRepeat: true,
  },
  [VisitSuspensionCause.CASO_FORTUITO_FUERZA_MAYOR]: {
    label: 'Caso fortuito o fuerza mayor',
    ruleSummary:
      'Reprogramación al terminar el hecho; requiere registro de comunicación de reanudación.',
    businessDaysLimit: null,
    requiresClosureOnRepeat: false,
  },
};

export interface EvaluatedVisitSuspension {
  detail: string;
  actaNumber: string;
  requiresClosure: boolean;
  suggestedResumeDate: Date | null;
}

export function evaluateVisitSuspension(input: {
  cause: VisitSuspensionCause;
  detail: string;
  priorSuspendedVisits: ReadonlyArray<{
    suspensionCause: VisitSuspensionCause | null;
  }>;
  suspendedAt: Date;
  holidayDates: Set<string>;
  requestRef: string;
  visitId: number;
}): EvaluatedVisitSuspension {
  const detail = input.detail?.trim() ?? '';
  if (detail.length < 10 || detail.length > 2000) {
    throw new BadRequestException(
      'El sustento de la suspensión debe tener entre 10 y 2000 caracteres.',
    );
  }

  const meta = SUSPENSION_CAUSE_META[input.cause];
  const priorCount = input.priorSuspendedVisits.filter(
    (visit) => visit.suspensionCause === input.cause,
  ).length;
  const requiresClosure = meta.requiresClosureOnRepeat && priorCount >= 1;

  const suggestedResumeDate =
    meta.businessDaysLimit !== null && !requiresClosure
      ? calculateDueDate(
          input.suspendedAt,
          input.holidayDates,
          meta.businessDaysLimit,
        )
      : null;

  return {
    detail,
    actaNumber: `ACTA-SUSP-${input.requestRef}-V${input.visitId}`,
    requiresClosure,
    suggestedResumeDate,
  };
}

export function assertCanScheduleContinuation(input: {
  latestSuspendedVisit: {
    suspensionCause: VisitSuspensionCause | null;
    suspensionRequiresClosure: boolean;
    suspendedAt: Date | null;
    suggestedResumeDate: Date | null;
  };
  scheduledDate: Date;
  notes: string | null;
}): void {
  const { latestSuspendedVisit, scheduledDate, notes } = input;
  if (
    latestSuspendedVisit.suspensionCause ===
      VisitSuspensionCause.AUSENCIA_ADMINISTRADO &&
    latestSuspendedVisit.suspensionRequiresClosure
  ) {
    throw new ConflictException(
      'Se registró una segunda ausencia del administrado; conforme al Art. 12 del D.S. N.° 002-2018-PCM corresponde finalizar el trámite con denegatoria motivada.',
    );
  }

  const targetDay = dateOnlyUtc(scheduledDate).getTime();
  if (latestSuspendedVisit.suspendedAt) {
    const suspendedLimaIso = limaDate(latestSuspendedVisit.suspendedAt);
    const suspendedDay = new Date(`${suspendedLimaIso}T00:00:00.000Z`).getTime();
    if (targetDay < suspendedDay) {
      throw new BadRequestException(
        'La fecha de continuación no puede ser anterior a la fecha de suspensión de la visita.',
      );
    }
  }

  if (
    latestSuspendedVisit.suspensionCause ===
      VisitSuspensionCause.CASO_FORTUITO_FUERZA_MAYOR &&
    !notes
  ) {
    throw new BadRequestException(
      'Para continuar una visita suspendida por caso fortuito o fuerza mayor debes indicar la comunicación de reanudación y cese del hecho.',
    );
  }

  if (latestSuspendedVisit.suggestedResumeDate) {
    const suggestedDay = dateOnlyUtc(
      latestSuspendedVisit.suggestedResumeDate,
    ).getTime();
    if (targetDay > suggestedDay && !notes) {
      throw new BadRequestException(
        'La fecha programada excede los 2 días hábiles sugeridos; indica el motivo o fundamento en las notas de reprogramación.',
      );
    }
  }
}
