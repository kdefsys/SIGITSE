import { ConflictException } from '@nestjs/common';
import { RequestStatus } from '@prisma/client';
import {
  ALLOWED_STATUS_TRANSITIONS,
  assertStatusTransition,
  canTransitionStatus,
  isAssignableStatus,
  isReviewableStatus,
  isTerminalStatus,
} from './itse-state-machine';

describe('itse-state-machine', () => {
  it('defines allowed transitions for every RequestStatus', () => {
    expect(Object.keys(ALLOWED_STATUS_TRANSITIONS).sort()).toEqual(
      Object.values(RequestStatus).sort(),
    );
  });

  it('allows all legal workflow transitions', () => {
    expect(
      canTransitionStatus(RequestStatus.BORRADOR, RequestStatus.POR_CLASIFICAR),
    ).toBe(true);
    expect(
      canTransitionStatus(
        RequestStatus.POR_CLASIFICAR,
        RequestStatus.PENDIENTE_PAGO,
      ),
    ).toBe(true);
    expect(
      canTransitionStatus(
        RequestStatus.POR_CLASIFICAR,
        RequestStatus.RECHAZADO,
      ),
    ).toBe(true);
    expect(
      canTransitionStatus(
        RequestStatus.PENDIENTE_PAGO,
        RequestStatus.PENDIENTE,
      ),
    ).toBe(true);
    expect(
      canTransitionStatus(RequestStatus.PENDIENTE, RequestStatus.EN_REVISION),
    ).toBe(true);
    expect(
      canTransitionStatus(
        RequestStatus.PENDIENTE,
        RequestStatus.SUBSANACION_DOCUMENTAL,
      ),
    ).toBe(true);
    expect(
      canTransitionStatus(
        RequestStatus.SUBSANACION_DOCUMENTAL,
        RequestStatus.DOCUMENTOS_SUBSANADOS,
      ),
    ).toBe(true);
    expect(
      canTransitionStatus(
        RequestStatus.SUBSANACION_DOCUMENTAL,
        RequestStatus.RECHAZADO,
      ),
    ).toBe(true);
    expect(
      canTransitionStatus(
        RequestStatus.DOCUMENTOS_SUBSANADOS,
        RequestStatus.PENDIENTE,
      ),
    ).toBe(true);
    expect(
      canTransitionStatus(
        RequestStatus.DOCUMENTOS_SUBSANADOS,
        RequestStatus.RECHAZADO,
      ),
    ).toBe(true);
    expect(
      canTransitionStatus(RequestStatus.EN_REVISION, RequestStatus.APROBADO),
    ).toBe(true);
    expect(
      canTransitionStatus(RequestStatus.EN_REVISION, RequestStatus.OBSERVADO),
    ).toBe(true);
    expect(
      canTransitionStatus(RequestStatus.OBSERVADO, RequestStatus.PENDIENTE),
    ).toBe(true);
    expect(
      canTransitionStatus(RequestStatus.OBSERVADO, RequestStatus.EN_REVISION),
    ).toBe(true);
    expect(
      canTransitionStatus(
        RequestStatus.OBSERVADO,
        RequestStatus.LEVANTAMIENTO_PRESENTADO,
      ),
    ).toBe(true);
    expect(
      canTransitionStatus(
        RequestStatus.LEVANTAMIENTO_PRESENTADO,
        RequestStatus.EN_VERIFICACION,
      ),
    ).toBe(true);
    expect(
      canTransitionStatus(
        RequestStatus.EN_VERIFICACION,
        RequestStatus.EN_REVISION,
      ),
    ).toBe(true);
  });

  it('rejects illegal jumps and transitions out of terminal states', () => {
    expect(
      canTransitionStatus(RequestStatus.BORRADOR, RequestStatus.APROBADO),
    ).toBe(false);
    expect(
      canTransitionStatus(RequestStatus.PENDIENTE_PAGO, RequestStatus.EN_REVISION),
    ).toBe(false);
    expect(
      canTransitionStatus(RequestStatus.APROBADO, RequestStatus.OBSERVADO),
    ).toBe(false);
    expect(
      canTransitionStatus(RequestStatus.RECHAZADO, RequestStatus.PENDIENTE),
    ).toBe(false);
    expect(
      canTransitionStatus(
        RequestStatus.SUBSANACION_DOCUMENTAL,
        RequestStatus.EN_REVISION,
      ),
    ).toBe(false);

    expect(() =>
      assertStatusTransition(RequestStatus.APROBADO, RequestStatus.OBSERVADO),
    ).toThrow(ConflictException);
    expect(() =>
      assertStatusTransition(
        RequestStatus.POR_CLASIFICAR,
        RequestStatus.APROBADO,
        'Salto inválido',
      ),
    ).toThrow('Salto inválido');
  });

  it('identifies terminal, reviewable, and assignable statuses accurately', () => {
    expect(isTerminalStatus(RequestStatus.APROBADO)).toBe(true);
    expect(isTerminalStatus(RequestStatus.RECHAZADO)).toBe(true);
    expect(isTerminalStatus(RequestStatus.OBSERVADO)).toBe(false);

    expect(isReviewableStatus(RequestStatus.PENDIENTE)).toBe(true);
    expect(isReviewableStatus(RequestStatus.EN_REVISION)).toBe(true);
    expect(isReviewableStatus(RequestStatus.OBSERVADO)).toBe(true);
    expect(isReviewableStatus(RequestStatus.POR_CLASIFICAR)).toBe(false);

    expect(isAssignableStatus(RequestStatus.PENDIENTE)).toBe(true);
    expect(isAssignableStatus(RequestStatus.OBSERVADO)).toBe(true);
    expect(isAssignableStatus(RequestStatus.EN_REVISION)).toBe(false);
  });
});
