import { BadRequestException, ConflictException } from '@nestjs/common';
import { VisitSuspensionCause } from '@prisma/client';
import {
  assertCanScheduleContinuation,
  evaluateVisitSuspension,
  SUSPENSION_CAUSE_META,
} from './visit-suspension';

describe('visit-suspension pure rules (Art. 12 D.S. 002-2018-PCM)', () => {
  const holidayDates = new Set<string>(['2026-12-25']);

  it('rejects missing or too-short suspension detail', () => {
    expect(() =>
      evaluateVisitSuspension({
        cause: VisitSuspensionCause.COMPLEJIDAD_ESTABLECIMIENTO,
        detail: 'corto',
        priorSuspendedVisits: [],
        suspendedAt: new Date('2026-12-21T15:00:00.000Z'),
        holidayDates,
        requestRef: 'EXP-2026-000010',
        visitId: 5,
      }),
    ).toThrow(BadRequestException);
  });

  it('computes 2 business days suggested resume date skipping weekends and holidays', () => {
    // 2026-12-24 (Lima Thursday) + 2 business days skipping 2026-12-25 (holiday), 26 (Sat), 27 (Sun) -> 2026-12-29 (Tue)
    const result = evaluateVisitSuspension({
      cause: VisitSuspensionCause.COMPLEJIDAD_ESTABLECIMIENTO,
      detail: 'El establecimiento requiere verificación por sectores adicionales en segundo nivel.',
      priorSuspendedVisits: [],
      suspendedAt: new Date('2026-12-24T15:00:00.000Z'),
      holidayDates,
      requestRef: 'EXP-2026-000010',
      visitId: 7,
    });

    expect(result.actaNumber).toBe('ACTA-SUSP-EXP-2026-000010-V7');
    expect(result.requiresClosure).toBe(false);
    expect(result.suggestedResumeDate?.toISOString().slice(0, 10)).toBe('2026-12-29');
    expect(SUSPENSION_CAUSE_META[VisitSuspensionCause.COMPLEJIDAD_ESTABLECIMIENTO].businessDaysLimit).toBe(2);
  });

  it('flags repeat absence or impediment as requiring closure and omits resume date', () => {
    const secondAbsence = evaluateVisitSuspension({
      cause: VisitSuspensionCause.AUSENCIA_ADMINISTRADO,
      detail: 'No se encontró al administrado ni a representante en la segunda diligencia programada.',
      priorSuspendedVisits: [
        { suspensionCause: VisitSuspensionCause.AUSENCIA_ADMINISTRADO },
      ],
      suspendedAt: new Date('2026-12-22T15:00:00.000Z'),
      holidayDates,
      requestRef: 'EXP-2026-000011',
      visitId: 9,
    });

    expect(secondAbsence.requiresClosure).toBe(true);
    expect(secondAbsence.suggestedResumeDate).toBeNull();

    const forceMajeure = evaluateVisitSuspension({
      cause: VisitSuspensionCause.CASO_FORTUITO_FUERZA_MAYOR,
      detail: 'Corte general de energía eléctrica en el sector impide verificar tablero y alumbrado.',
      priorSuspendedVisits: [],
      suspendedAt: new Date('2026-12-22T15:00:00.000Z'),
      holidayDates,
      requestRef: 'EXP-2026-000012',
      visitId: 10,
    });
    expect(forceMajeure.requiresClosure).toBe(false);
    expect(forceMajeure.suggestedResumeDate).toBeNull();
  });

  it('enforces continuation constraints for repeat absence, force majeure, and past dates', () => {
    expect(() =>
      assertCanScheduleContinuation({
        latestSuspendedVisit: {
          suspensionCause: VisitSuspensionCause.AUSENCIA_ADMINISTRADO,
          suspensionRequiresClosure: true,
          suspendedAt: new Date('2026-12-22T15:00:00.000Z'),
          suggestedResumeDate: null,
        },
        scheduledDate: new Date('2026-12-24T00:00:00.000Z'),
        notes: 'Intento de nueva visita',
      }),
    ).toThrow(ConflictException);

    expect(() =>
      assertCanScheduleContinuation({
        latestSuspendedVisit: {
          suspensionCause: VisitSuspensionCause.CASO_FORTUITO_FUERZA_MAYOR,
          suspensionRequiresClosure: false,
          suspendedAt: new Date('2026-12-22T15:00:00.000Z'),
          suggestedResumeDate: null,
        },
        scheduledDate: new Date('2026-12-24T00:00:00.000Z'),
        notes: null,
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      assertCanScheduleContinuation({
        latestSuspendedVisit: {
          suspensionCause: VisitSuspensionCause.COMPLEJIDAD_ESTABLECIMIENTO,
          suspensionRequiresClosure: false,
          suspendedAt: new Date('2026-12-22T15:00:00.000Z'),
          suggestedResumeDate: new Date('2026-12-24T00:00:00.000Z'),
        },
        scheduledDate: new Date('2026-12-21T00:00:00.000Z'),
        notes: 'Fecha inválida',
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      assertCanScheduleContinuation({
        latestSuspendedVisit: {
          suspensionCause: VisitSuspensionCause.COMPLEJIDAD_ESTABLECIMIENTO,
          suspensionRequiresClosure: false,
          suspendedAt: new Date('2026-12-22T15:00:00.000Z'),
          suggestedResumeDate: new Date('2026-12-24T00:00:00.000Z'),
        },
        scheduledDate: new Date('2026-12-29T00:00:00.000Z'),
        notes: null,
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      assertCanScheduleContinuation({
        latestSuspendedVisit: {
          suspensionCause: VisitSuspensionCause.COMPLEJIDAD_ESTABLECIMIENTO,
          suspensionRequiresClosure: false,
          suspendedAt: new Date('2026-12-22T15:00:00.000Z'),
          suggestedResumeDate: new Date('2026-12-24T00:00:00.000Z'),
        },
        scheduledDate: new Date('2026-12-24T00:00:00.000Z'),
        notes: null,
      }),
    ).not.toThrow();
  });
});
