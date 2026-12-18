import { describe, expect, it } from 'vitest';
import { RequestStatus, type ItseRequest } from '../types';
import {
  computeInspectorFilterCounts,
  computeOperatorFilterCounts,
  filterAndSortInspectorRequests,
  filterOperatorRequests,
  formatShortDate,
  getInspectorStage,
  getPendingSuspendedVisit,
  getWorkflowProgress,
  isDocumentRequirementOverdue,
  isLiftingOverdue,
  isLiftingVerificationPendingVisit,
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
    expect(getWorkflowProgress(RequestStatus.LEVANTAMIENTO_PRESENTADO)).toMatchObject({
      step: 4,
      actor: 'MUNICIPALIDAD',
      actionRequired: false,
    });
    expect(getWorkflowProgress(RequestStatus.EN_VERIFICACION)).toMatchObject({
      step: 4,
      actor: 'MUNICIPALIDAD',
      actionRequired: false,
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
      latestTechnicalReport: {
        id: 20,
        version: 1,
        reportNumber: 'IT-2026-000003-v1',
        result: 'CONFORME',
        sha256: 'hash3',
        photoCount: 1,
        generatedAt: '2026-12-15T15:00:00.000Z',
      },
      dueAt: '2026-12-22',
    }),
    makeRequest({
      id: 6,
      expedienteNumber: 'EXP-2026-000006',
      title: 'Ferretería Norte',
      status: RequestStatus.EN_REVISION,
      inspectionRespondedAt: '2026-12-15T16:00:00.000Z',
      latestTechnicalReport: null,
      dueAt: '2026-12-25',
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
      ALL: 6,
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

  it('filters by bucket, sorts by operational priority, and searches case-insensitively', () => {
    expect(filterOperatorRequests(sample, 'ALL', '', '2026-12-16').map((r) => r.id)).toEqual([
      2, 4, 3, 1, 6, 5,
    ]);
    expect(filterOperatorRequests(sample, 'POR_CLASIFICAR', '', '2026-12-16').map((r) => r.id)).toEqual([1]);
    expect(filterOperatorRequests(sample, 'POR_ASIGNAR', '', '2026-12-16').map((r) => r.id)).toEqual([2]);
    expect(filterOperatorRequests(sample, 'LISTOS_DICTAMEN', '', '2026-12-16').map((r) => r.id)).toEqual([3]);
    expect(filterOperatorRequests(sample, 'OBSERVADOS', '', '2026-12-16').map((r) => r.id)).toEqual([4]);
    expect(filterOperatorRequests(sample, 'VENCIDOS', '', '2026-12-16').map((r) => r.id)).toEqual([2, 4]);
    expect(filterOperatorRequests(sample, 'ALL', '#3', '2026-12-16').map((r) => r.id)).toEqual([3]);
    expect(filterOperatorRequests(sample, 'ALL', 'EXP-2026-000003', '2026-12-16').map((r) => r.id)).toEqual([3]);
    expect(filterOperatorRequests(sample, 'ALL', '20111222333', '2026-12-16').map((r) => r.id)).toEqual([1]);
    expect(filterOperatorRequests(sample, 'ALL', 'maría pérez', '2026-12-16')).toHaveLength(6);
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

describe('Inspector inbox stage, filtering, and priority sorting', () => {
  const inspectorSample: ItseRequest[] = [
    makeRequest({
      id: 4,
      expedienteNumber: 'EXP-2026-000004',
      title: 'tienda',
      status: RequestStatus.EN_REVISION,
      dueAt: '2026-12-30',
      inspectionRespondedAt: '2026-12-17T00:02:15.815Z',
      inspectionResult: 'CON_OBSERVACIONES',
      latestTechnicalReport: null,
    }),
    makeRequest({
      id: 1,
      expedienteNumber: 'EXP-2026-000001',
      title: 'PRUEBA FLUJO ANEXO 2 1795744290269',
      status: RequestStatus.EN_REVISION,
      dueAt: '2026-12-11',
      inspectionRespondedAt: null,
    }),
    makeRequest({
      id: 7,
      expedienteNumber: 'EXP-2026-000007',
      title: 'Bazar Norte',
      status: RequestStatus.EN_REVISION,
      dueAt: '2026-12-22',
      inspectionRespondedAt: null,
      inspectionCatalog: {
        catalogVersion: 'CAT-ITSE-POST-2018',
        preChecks: {
          riskMatchesEstablishment: true,
          establishmentImplemented: true,
        },
        items: [{ code: 'I-01', status: 'CUMPLE', detail: null, noPhotoReason: null }],
        outcome: {
          applicantConformity: null,
          deliveryReceiptStatus: null,
          deliveryReceiptNote: null,
          panelNoPhotoReason: null,
          compliesRelevantSafety: null,
          hasMinorObservations: null,
        },
      },
    }),
    makeRequest({
      id: 8,
      expedienteNumber: 'EXP-2026-000008',
      title: 'Librería Sur',
      status: RequestStatus.EN_REVISION,
      dueAt: '2026-12-20',
      inspectionRespondedAt: '2026-12-15T12:00:00.000Z',
      inspectionResult: 'CONFORME',
      latestTechnicalReport: {
        id: 11,
        version: 1,
        reportNumber: 'IT-2026-000008-v1',
        result: 'CONFORME',
        sha256: 'abc',
        photoCount: 1,
        generatedAt: '2026-12-15T13:00:00.000Z',
      },
    }),
    makeRequest({
      id: 9,
      expedienteNumber: 'EXP-2026-000009',
      title: 'Cafetería Centro',
      status: RequestStatus.APROBADO,
      dueAt: '2026-12-10',
      inspectionRespondedAt: '2026-12-09T12:00:00.000Z',
      inspectionResult: 'CONFORME',
      latestTechnicalReport: {
        id: 12,
        version: 1,
        reportNumber: 'IT-2026-000009-v1',
        result: 'CONFORME',
        sha256: 'def',
        photoCount: 2,
        generatedAt: '2026-12-09T13:00:00.000Z',
      },
    }),
  ];

  it('derives a single clear stage badge and plain detail text without pill soup', () => {
    expect(getInspectorStage(inspectorSample[1])).toEqual({
      stage: 'POR_INSPECCIONAR',
      badgeLabel: 'Pendiente de acta',
      badgeTone: 'info',
      detailText: null,
    });
    expect(getInspectorStage(inspectorSample[2])).toEqual({
      stage: 'POR_INSPECCIONAR',
      badgeLabel: 'Pendiente de acta',
      badgeTone: 'info',
      detailText: 'Borrador 1/67',
    });
    expect(getInspectorStage(inspectorSample[0])).toEqual({
      stage: 'INFORME_PENDIENTE',
      badgeLabel: 'Informe pendiente',
      badgeTone: 'warning',
      detailText: 'Acta: Con observaciones',
    });
    expect(getInspectorStage(inspectorSample[3])).toEqual({
      stage: 'CON_INFORME',
      badgeLabel: 'Informe v1',
      badgeTone: 'info',
      detailText: 'Acta: Conforme · En dictamen',
    });
    expect(getInspectorStage(inspectorSample[4])).toEqual({
      stage: 'OTRO',
      badgeLabel: 'Aprobado',
      badgeTone: 'neutral',
      detailText: 'Informe v1',
    });
  });

  it('computes inspector filter tab counts accurately', () => {
    expect(computeInspectorFilterCounts(inspectorSample)).toEqual({
      ALL: 5,
      VERIFICAR_LEVANTAMIENTO: 0,
      POR_INSPECCIONAR: 2,
      INFORME_PENDIENTE: 1,
      CON_INFORME: 2,
    });
  });

  it('prioritizes overdue pending inspections first and filters by tab and text query', () => {
    expect(
      filterAndSortInspectorRequests(inspectorSample, 'ALL', '', '2026-12-17').map(
        (r) => r.id,
      ),
    ).toEqual([1, 7, 4, 8, 9]);

    expect(
      filterAndSortInspectorRequests(
        inspectorSample,
        'POR_INSPECCIONAR',
        '',
        '2026-12-17',
      ).map((r) => r.id),
    ).toEqual([1, 7]);

    expect(
      filterAndSortInspectorRequests(
        inspectorSample,
        'INFORME_PENDIENTE',
        '',
        '2026-12-17',
      ).map((r) => r.id),
    ).toEqual([4]);

    expect(
      filterAndSortInspectorRequests(
        inspectorSample,
        'CON_INFORME',
        '',
        '2026-12-17',
      ).map((r) => r.id),
    ).toEqual([8, 9]);

    expect(
      filterAndSortInspectorRequests(
        inspectorSample,
        'ALL',
        'EXP-2026-000004',
        '2026-12-17',
      ).map((r) => r.id),
    ).toEqual([4]);

    expect(
      filterAndSortInspectorRequests(
        inspectorSample,
        'ALL',
        '#1',
        '2026-12-17',
      ).map((r) => r.id),
    ).toEqual([1]);

    expect(
      filterAndSortInspectorRequests(
        inspectorSample,
        'ALL',
        'tienda',
        '2026-12-17',
      ).map((r) => r.id),
    ).toEqual([4]);
  });

  it('guards against non-array payloads such as cached HTML strings without throwing', () => {
    const htmlPayload = '<!doctype html>' as unknown as ItseRequest[];
    expect(computeOperatorFilterCounts(htmlPayload)).toEqual({
      ALL: 0,
      POR_CLASIFICAR: 0,
      POR_ASIGNAR: 0,
      DOC_REVIEW: 0,
      LISTOS_DICTAMEN: 0,
      OBSERVADOS: 0,
      VENCIDOS: 0,
    });
    expect(filterOperatorRequests(htmlPayload, 'ALL', '')).toEqual([]);
    expect(computeInspectorFilterCounts(htmlPayload)).toEqual({
      ALL: 0,
      VERIFICAR_LEVANTAMIENTO: 0,
      POR_INSPECCIONAR: 0,
      INFORME_PENDIENTE: 0,
      CON_INFORME: 0,
    });
    expect(filterAndSortInspectorRequests(htmlPayload, 'ALL', '')).toEqual([]);
  });

  it('tracks lifting deadlines, pending presencial visit, and prioritizes VERIFICAR_LEVANTAMIENTO above initial inspections', () => {
    const overdueLifting = makeRequest({
      id: 30,
      status: RequestStatus.OBSERVADO,
      dueAt: '2026-12-30',
      observationLifting: {
        id: 1,
        status: 'PENDIENTE',
        grantedBusinessDays: 2,
        publishedAt: '2026-12-10T10:00:00.000Z',
        dueAt: '2026-12-12',
        originVisitId: 10,
        responseNote: null,
        respondedAt: null,
        isLate: false,
        verificationMode: null,
        verificationStartedAt: null,
        verificationVisitId: null,
        resolutionSummary: null,
        resolvedAt: null,
        items: [],
      },
    });
    expect(isLiftingOverdue(overdueLifting, '2026-12-13')).toBe(true);
    expect(isLiftingOverdue(overdueLifting, '2026-12-12')).toBe(false);

    const submittedLifting = makeRequest({
      id: 31,
      status: RequestStatus.LEVANTAMIENTO_PRESENTADO,
      dueAt: '2026-12-25',
      observationLifting: {
        id: 2,
        status: 'PRESENTADO',
        grantedBusinessDays: 2,
        publishedAt: '2026-12-10T10:00:00.000Z',
        dueAt: '2026-12-14',
        originVisitId: 11,
        responseNote: 'Corregido',
        respondedAt: '2026-12-12T10:00:00.000Z',
        isLate: false,
        verificationMode: null,
        verificationStartedAt: null,
        verificationVisitId: null,
        resolutionSummary: null,
        resolvedAt: null,
        items: [],
      },
    });

    const presencialWaitingVisit = makeRequest({
      id: 32,
      status: RequestStatus.EN_VERIFICACION,
      dueAt: '2026-12-26',
      observationLifting: {
        id: 3,
        status: 'EN_VERIFICACION',
        grantedBusinessDays: 3,
        publishedAt: '2026-12-10T10:00:00.000Z',
        dueAt: '2026-12-15',
        originVisitId: 12,
        responseNote: 'Corregido',
        respondedAt: '2026-12-13T10:00:00.000Z',
        isLate: false,
        verificationMode: 'PRESENCIAL',
        verificationStartedAt: '2026-12-14T10:00:00.000Z',
        verificationVisitId: null,
        resolutionSummary: null,
        resolvedAt: null,
        items: [],
      },
      activeVisit: null,
    });
    expect(isLiftingVerificationPendingVisit(presencialWaitingVisit)).toBe(true);
    expect(getInspectorStage(submittedLifting).stage).toBe('VERIFICAR_LEVANTAMIENTO');
    expect(getInspectorStage(presencialWaitingVisit)).toMatchObject({
      stage: 'VERIFICAR_LEVANTAMIENTO',
      badgeLabel: 'Visita de verificación pendiente',
    });

    const resolvedPostLiftingNeedsV2 = makeRequest({
      id: 33,
      status: RequestStatus.EN_REVISION,
      dueAt: '2026-12-28',
      inspectionRespondedAt: '2026-12-09T10:00:00.000Z',
      inspectionResult: 'CON_OBSERVACIONES',
      latestTechnicalReport: {
        id: 80,
        version: 1,
        reportNumber: 'IT-2026-000033-v1',
        result: 'CON_OBSERVACIONES',
        sha256: 'v1',
        photoCount: 1,
        generatedAt: '2026-12-09T12:00:00.000Z',
      },
      observationLifting: {
        id: 4,
        status: 'RESUELTO_CONFORME',
        grantedBusinessDays: 2,
        publishedAt: '2026-12-10T10:00:00.000Z',
        dueAt: '2026-12-14',
        originVisitId: 12,
        responseNote: 'Corregido',
        respondedAt: '2026-12-11T10:00:00.000Z',
        isLate: false,
        verificationMode: 'DOCUMENTAL',
        verificationStartedAt: '2026-12-12T10:00:00.000Z',
        verificationVisitId: null,
        resolutionSummary: 'Cumple todo',
        resolvedAt: '2026-12-15T10:00:00.000Z',
        items: [],
      },
    });
    expect(getInspectorStage(resolvedPostLiftingNeedsV2)).toMatchObject({
      stage: 'INFORME_PENDIENTE',
      detailText: 'Verificación: Conforme · Emitir informe',
    });
    expect(
      computeOperatorFilterCounts([presencialWaitingVisit, resolvedPostLiftingNeedsV2], '2026-12-16'),
    ).toMatchObject({
      OBSERVADOS: 1,
      LISTOS_DICTAMEN: 0,
    });

    const combined = [inspectorSample[1], submittedLifting, presencialWaitingVisit];
    expect(
      filterAndSortInspectorRequests(combined, 'ALL', '', '2026-12-17').map((r) => r.id),
    ).toEqual([31, 32, 1]);
    expect(computeInspectorFilterCounts(combined)).toMatchObject({
      VERIFICAR_LEVANTAMIENTO: 2,
      POR_INSPECCIONAR: 1,
    });
  });

  it('identifies pending suspended visit without activeVisit and updates inspector/operator priority', () => {
    const suspendedReq = makeRequest({
      id: 40,
      status: RequestStatus.EN_REVISION,
      inspectionRespondedAt: null,
      activeVisit: null,
      visits: [
        {
          id: 90,
          itseRequestId: 40,
          inspectorId: 7,
          visitType: 'INICIAL',
          status: 'SUSPENDIDA',
          scheduledDate: '2026-12-22',
          startTime: '09:00',
          endTime: '10:30',
          address: 'Av. La Marina 400',
          notes: null,
          cancelReason: null,
          originVisitId: null,
          suspensionCause: 'AUSENCIA_ADMINISTRADO',
          suspensionDetail: 'No se encontró al representante en la segunda diligencia.',
          suspensionActaNumber: 'ACTA-SUSP-EXP-2026-000040-V90',
          suspendedAt: '2026-12-22T15:00:00.000Z',
          suggestedResumeDate: null,
          suspensionRequiresClosure: true,
          resumptionCommunication: null,
          createdAt: '2026-12-22T09:00:00.000Z',
          inspector: { id: 7, name: 'Inspector', email: 'i@example.com' },
        },
      ],
    });

    expect(getPendingSuspendedVisit(suspendedReq)?.id).toBe(90);
    expect(getInspectorStage(suspendedReq)).toEqual({
      stage: 'OTRO',
      badgeLabel: 'Visita suspendida',
      badgeTone: 'warning',
      detailText: 'Reincidencia Art. 12 · Pendiente de cierre municipal',
    });

    const regularRevision = makeRequest({
      id: 41,
      status: RequestStatus.EN_REVISION,
      dueAt: '2026-12-20',
      inspectionRespondedAt: null,
    });
    expect(
      filterOperatorRequests([regularRevision, suspendedReq], 'ALL', '', '2026-12-17').map(
        (r) => r.id,
      ),
    ).toEqual([40, 41]);
  });
});
