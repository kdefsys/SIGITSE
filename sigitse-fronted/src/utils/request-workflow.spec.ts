import { describe, expect, it } from 'vitest';
import { RequestStatus, type ItseRequest } from '../types';
import {
  computeOperatorFilterCounts,
  filterOperatorRequests,
  formatShortDate,
  getWorkflowProgress,
  isDocumentRequirementOverdue,
  isRequestOverdue,
  isValidEmail,
  RISK_LABELS,
  STATUS_LABELS,
} from './request-workflow';

function makeRequest(overrides: Partial<ItseRequest> = {}): ItseRequest {
  return {
    id: 101,
    title: 'Bodega San Miguel',
    status: RequestStatus.PENDIENTE,
    applicationCase: 'NO_REQUIERE_LICENCIA',
    establishmentFunctions: ['COMERCIO'],
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    startedAt: '2026-12-02T10:00:00.000Z',
    dueAt: '2026-12-28T00:00:00.000Z',
    applicantName: 'María Pérez',
    applicantCondition: 'PROPIETARIO',
    applicantAddress: 'Av. La Marina 100',
    applicantDocumentType: 'DNI',
    applicantDocumentNumber: '12345678',
    applicantEmail: 'maria@example.com',
    applicantPhone: '+51999111222',
    applicantPhoneCountry: 'PE',
    establishmentBusinessName: 'Comercial San Miguel S.A.C.',
    establishmentRuc: '20123456789',
    establishmentAddress: 'Av. Universitaria 450',
    establishmentReference: null,
    establishmentLocality: null,
    establishmentDistrict: 'San Miguel',
    establishmentActivity: 'Venta de abarrotes',
    establishmentOpeningHours: '08:00 a 20:00',
    establishmentArea: 90,
    establishmentFloorCount: 2,
    establishmentOperatingFloors: '1, 2',
    ...overrides,
  };
}

describe('isValidEmail', () => {
  it('accepts valid email addresses', () => {
    expect(isValidEmail('maria@example.com')).toBe(true);
    expect(isValidEmail('usuaria.itse+01@muni-sanmiguel.gob.pe')).toBe(true);
  });

  it('rejects malformed, empty, or multi-@ email strings in linear time', () => {
    expect(isValidEmail('')).toBe(false);
    expect(isValidEmail('sin-arroba')).toBe(false);
    expect(isValidEmail('a@b@c.com')).toBe(false);
    expect(isValidEmail('@dominio.com')).toBe(false);
    expect(isValidEmail('usuario@')).toBe(false);
    expect(isValidEmail('usuario@sin-punto')).toBe(false);
    expect(isValidEmail('usuario@.com')).toBe(false);
    expect(isValidEmail('usuario@dominio.')).toBe(false);
    expect(isValidEmail('con espacio@dominio.com')).toBe(false);
    expect(isValidEmail(`${'a'.repeat(120)}@${'b'.repeat(120)}`)).toBe(false);
  });
});

describe('isRequestOverdue', () => {
  it('flags active requests whose dueAt precedes today', () => {
    expect(
      isRequestOverdue(
        makeRequest({ status: RequestStatus.PENDIENTE, dueAt: '2026-12-10' }),
        '2026-12-16',
      ),
    ).toBe(true);
    expect(
      isRequestOverdue(
        makeRequest({ status: RequestStatus.EN_REVISION, dueAt: '2026-12-10' }),
        '2026-12-16',
      ),
    ).toBe(true);
    expect(
      isRequestOverdue(
        makeRequest({ status: RequestStatus.OBSERVADO, dueAt: '2026-12-10' }),
        '2026-12-16',
      ),
    ).toBe(true);
  });

  it('returns false when dueAt is null, today/future, or status is terminal', () => {
    expect(
      isRequestOverdue(makeRequest({ dueAt: null }), '2026-12-16'),
    ).toBe(false);
    expect(
      isRequestOverdue(makeRequest({ dueAt: '2026-12-16' }), '2026-12-16'),
    ).toBe(false);
    expect(
      isRequestOverdue(
        makeRequest({ status: RequestStatus.APROBADO, dueAt: '2026-12-01' }),
        '2026-12-16',
      ),
    ).toBe(false);
    expect(
      isRequestOverdue(
        makeRequest({ status: RequestStatus.RECHAZADO, dueAt: '2026-12-01' }),
        '2026-12-16',
      ),
    ).toBe(false);
  });
});

describe('getWorkflowProgress', () => {
  it('maps each status to its 5-step stage, actor, and action flag', () => {
    expect(getWorkflowProgress(RequestStatus.BORRADOR)).toMatchObject({
      step: 1,
      actor: 'ADMINISTRADO',
      actionRequired: true,
    });
    expect(getWorkflowProgress(RequestStatus.POR_CLASIFICAR)).toMatchObject({
      step: 2,
      actor: 'MUNICIPALIDAD',
      actionRequired: false,
    });
    expect(getWorkflowProgress(RequestStatus.PENDIENTE_PAGO)).toMatchObject({
      step: 3,
      actor: 'ADMINISTRADO',
      actionRequired: true,
    });
    expect(getWorkflowProgress(RequestStatus.PENDIENTE)).toMatchObject({
      step: 4,
      actor: 'MUNICIPALIDAD',
      actionRequired: false,
    });
    expect(getWorkflowProgress(RequestStatus.EN_REVISION)).toMatchObject({
      step: 4,
      actor: 'MUNICIPALIDAD',
      actionRequired: false,
    });
    expect(getWorkflowProgress(RequestStatus.OBSERVADO)).toMatchObject({
      step: 4,
      actor: 'ADMINISTRADO',
      actionRequired: true,
    });
    expect(getWorkflowProgress(RequestStatus.APROBADO)).toMatchObject({
      step: 5,
      actor: 'FINALIZADO',
      actionRequired: false,
    });
    expect(getWorkflowProgress(RequestStatus.RECHAZADO)).toMatchObject({
      step: 5,
      actor: 'FINALIZADO',
      actionRequired: false,
    });
  });
});

describe('Operator filtering and counts', () => {
  const sample: ItseRequest[] = [
    makeRequest({
      id: 1,
      title: 'Farmacia Central',
      status: RequestStatus.POR_CLASIFICAR,
      establishmentRuc: '20111222333',
      dueAt: null,
    }),
    makeRequest({
      id: 2,
      title: 'Librería Escolar',
      status: RequestStatus.PENDIENTE,
      dueAt: '2026-12-10',
    }),
    makeRequest({
      id: 3,
      expedienteNumber: 'EXP-2026-000003',
      title: 'Restaurante Mar Azul',
      status: RequestStatus.EN_REVISION,
      inspectionRespondedAt: '2026-12-15T14:00:00.000Z',
      dueAt: '2026-12-22',
    }),
    makeRequest({
      id: 4,
      title: 'Panadería El Sol',
      status: RequestStatus.OBSERVADO,
      dueAt: '2026-12-12',
    }),
    makeRequest({
      id: 5,
      title: 'Consultorio Dental',
      status: RequestStatus.APROBADO,
      dueAt: '2026-12-01',
    }),
  ];

  it('computes accurate counts for all operator inbox buckets', () => {
    expect(computeOperatorFilterCounts(sample, '2026-12-16')).toEqual({
      ALL: 5,
      POR_CLASIFICAR: 1,
      POR_ASIGNAR: 1,
      DOC_REVIEW: 0,
      LISTOS_DICTAMEN: 1,
      OBSERVADOS: 1,
      VENCIDOS: 2,
    });
  });

  it('detects document requirement deadline expiration and tracks new workflow statuses', () => {
    expect(
      isDocumentRequirementOverdue(
        makeRequest({
          documentRequirement: {
            id: 1,
            status: 'ABIERTO',
            summary: null,
            publishedAt: '2026-12-10T10:00:00.000Z',
            dueAt: '2026-12-14',
            responseText: null,
            respondedAt: null,
            isLate: false,
            resolutionSummary: null,
            resolvedAt: null,
            observations: [],
          },
        }),
        '2026-12-15',
      ),
    ).toBe(true);

    expect(
      getWorkflowProgress(RequestStatus.SUBSANACION_DOCUMENTAL),
    ).toMatchObject({
      step: 4,
      actor: 'ADMINISTRADO',
      actionRequired: true,
    });
    expect(
      getWorkflowProgress(RequestStatus.DOCUMENTOS_SUBSANADOS),
    ).toMatchObject({
      step: 4,
      actor: 'MUNICIPALIDAD',
      actionRequired: false,
    });
  });

  it('filters by bucket and searches case-insensitively by id, title, business, applicant, and RUC', () => {
    expect(filterOperatorRequests(sample, 'POR_CLASIFICAR', '', '2026-12-16').map((r) => r.id)).toEqual([1]);
    expect(filterOperatorRequests(sample, 'POR_ASIGNAR', '', '2026-12-16').map((r) => r.id)).toEqual([2]);
    expect(filterOperatorRequests(sample, 'LISTOS_DICTAMEN', '', '2026-12-16').map((r) => r.id)).toEqual([3]);
    expect(filterOperatorRequests(sample, 'OBSERVADOS', '', '2026-12-16').map((r) => r.id)).toEqual([4]);
    expect(filterOperatorRequests(sample, 'VENCIDOS', '', '2026-12-16').map((r) => r.id)).toEqual([2, 4]);
    expect(filterOperatorRequests(sample, 'ALL', '#3', '2026-12-16').map((r) => r.id)).toEqual([3]);
    expect(filterOperatorRequests(sample, 'ALL', 'EXP-2026-000003', '2026-12-16').map((r) => r.id)).toEqual([3]);
    expect(filterOperatorRequests(sample, 'ALL', '20111222333', '2026-12-16').map((r) => r.id)).toEqual([1]);
    expect(filterOperatorRequests(sample, 'ALL', 'maría pérez', '2026-12-16')).toHaveLength(5);
  });

  it('formats UTC dates and exposes complete status and risk labels', () => {
    expect(formatShortDate('2026-12-30T00:00:00.000Z')).toContain('2026');
    expect(Object.keys(STATUS_LABELS).sort()).toEqual(Object.values(RequestStatus).sort());
    expect(RISK_LABELS).toEqual({
      BAJO: 'Riesgo Bajo',
      MEDIO: 'Riesgo Medio',
      ALTO: 'Riesgo Alto',
      MUY_ALTO: 'Riesgo Muy Alto',
    });
  });
});
