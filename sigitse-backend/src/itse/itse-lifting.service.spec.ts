import { jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  InspectionResult,
  LiftingItemOutcome,
  LiftingVerificationMode,
  ObservationLiftingStatus,
  RequestStatus,
  Role,
  VisitStatus,
  VisitType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ItseLiftingService } from './itse-lifting.service';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';

function makeDetailRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: 40,
    title: 'Bazar San Miguel',
    description: 'Venta al por menor',
    status: RequestStatus.LEVANTAMIENTO_PRESENTADO,
    userId: 5,
    createdAt: new Date(),
    updatedAt: new Date(),
    startedAt: new Date(),
    dueAt: new Date('2026-12-30T00:00:00.000Z'),
    expedienteNumber: 'EXP-2026-000040',
    submittedAt: new Date(),
    procedureCode: 'SIG_ITSE_B',
    riskLevel: 'BAJO',
    riskCriterion: 'Comercio',
    riskClassifiedAt: new Date(),
    riskClassifiedBy: null,
    applicationCase: 'NO_REQUIERE_LICENCIA',
    establishmentFunctions: ['COMERCIO'],
    applicantName: 'Ana Pérez',
    applicantCondition: 'PROPIETARIO',
    applicantAddress: 'Av. La Marina 100',
    applicantDocumentType: 'DNI',
    applicantDocumentNumber: '12345678',
    applicantEmail: 'ana@example.com',
    applicantPhone: '+51999111222',
    applicantPhoneCountry: 'PE',
    establishmentBusinessName: 'Bazar San Miguel S.A.C.',
    establishmentRuc: '20111222333',
    establishmentAddress: 'Av. Universitaria 400',
    establishmentReference: null,
    establishmentLocality: null,
    establishmentDistrict: 'San Miguel',
    establishmentActivity: 'Comercio',
    establishmentOpeningHours: '08:00 a 20:00',
    establishmentArea: 70,
    establishmentFloorCount: 1,
    establishmentOperatingFloors: '1',
    establishmentRiskDeclaration: null,
    inspectionResult: InspectionResult.CON_OBSERVACIONES,
    inspectionObservation: 'Falta despejar pasillo',
    inspectionRespondedAt: new Date(),
    inspectionChecklist: null,
    inspectionCatalogDraft: null,
    inspectionPhotos: [],
    technicalReports: [],
    conclusionDocument: null,
    certificate: null,
    reviewObservation: null,
    reviewCategories: [],
    subsanationNote: null,
    subsanationSubmittedAt: null,
    documentRequirement: null,
    observationLifting: null,
    visits: [],
    inspectorId: 8,
    user: { id: 5, name: 'Ana Pérez', email: 'ana@example.com' },
    inspector: { id: 8, name: 'Inspector', email: 'inspector@example.com' },
    payments: [],
    documents: [],
    history: [],
    ...overrides,
  };
}

describe('ItseLiftingService', () => {
  const txMock = {
    observationLifting: {
      findUnique: jest.fn<() => Promise<unknown>>(),
      create: jest.fn<() => Promise<unknown>>(),
      update: jest.fn<() => Promise<unknown>>(),
    },
    observationLiftingItem: {
      update: jest.fn<() => Promise<unknown>>(),
    },
    businessHoliday: {
      findMany: jest.fn<() => Promise<unknown>>(),
    },
    itseRequest: {
      update: jest.fn<() => Promise<unknown>>(),
    },
    inspectionVisit: {
      updateMany: jest.fn<() => Promise<unknown>>(),
    },
    document: {
      findFirst: jest.fn<() => Promise<unknown>>(),
      create: jest.fn<() => Promise<unknown>>(),
    },
    itseRequestHistory: {
      create: jest.fn<() => Promise<unknown>>(),
    },
  };

  const prismaMock = {
    itseRequest: {
      findFirst: jest.fn<() => Promise<unknown>>(),
    },
    $transaction: jest.fn(
      (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock),
    ),
  };

  let service: ItseLiftingService;
  let subjectMock: { notify: jest.Mock<() => Promise<void>> };

  beforeEach(() => {
    jest.clearAllMocks();
    subjectMock = { notify: jest.fn<() => Promise<void>>().mockResolvedValue() };
    service = new ItseLiftingService(
      prismaMock as unknown as PrismaService,
      subjectMock as unknown as ItseRequestStatusSubject,
    );
  });

  it('opens lifting once with business days calculation and rejects duplicate opportunity', async () => {
    txMock.observationLifting.findUnique.mockResolvedValueOnce({ id: 9 });
    await expect(
      service.openLiftingInTx(txMock as never, {
        requestId: 40,
        actorId: 8,
        items: [
          {
            itemCode: 'K52',
            itemLabel: 'Evacuación',
            originalDetail: 'Obstrucción',
          },
        ],
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    txMock.observationLifting.findUnique.mockResolvedValueOnce(null);
    txMock.businessHoliday.findMany.mockResolvedValueOnce([]);
    txMock.observationLifting.create.mockResolvedValueOnce({
      id: 1,
      dueAt: new Date('2026-12-22T00:00:00.000Z'),
      grantedBusinessDays: 3,
    });

    const opened = await service.openLiftingInTx(txMock as never, {
      requestId: 40,
      actorId: 8,
      originVisitId: 12,
      businessDays: 3,
      items: [
        {
          itemCode: 'K52',
          itemLabel: 'Evacuación: Medios libres',
          originalDetail: 'Cajas en pasillo',
        },
      ],
    });
    expect(opened.grantedBusinessDays).toBe(3);
    expect(subjectMock.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'LEVANTAMIENTO_HABILITADO',
        fromStatus: RequestStatus.EN_REVISION,
        toStatus: RequestStatus.OBSERVADO,
      }),
    );
  });

  it('accepts timely response, preserves inspection context, and transitions to LEVANTAMIENTO_PRESENTADO', async () => {
    const futureDue = new Date(Date.now() + 5 * 86_400_000);
    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({
        id: 40,
        status: RequestStatus.OBSERVADO,
        observationLifting: {
          id: 3,
          status: ObservationLiftingStatus.PENDIENTE,
          dueAt: futureDue,
          respondedAt: null,
          items: [{ id: 31, itemCode: 'K52' }],
        },
      })
      .mockResolvedValueOnce(makeDetailRecord());

    await service.respondLifting(
      40,
      {
        responseNote: 'Se liberó el pasillo de evacuación.',
        itemResponses: [{ itemCode: 'K52', response: 'Pasillo despejado.' }],
      },
      5,
      Role.ADMINISTRADO,
    );

    expect(txMock.observationLifting.update).toHaveBeenCalledWith({
      where: { id: 3 },
      data: expect.objectContaining({
        status: ObservationLiftingStatus.PRESENTADO,
        isLate: false,
      }),
    });
    expect(txMock.observationLiftingItem.update).toHaveBeenCalledWith({
      where: { id: 31 },
      data: { applicantResponse: 'Pasillo despejado.' },
    });
    expect(txMock.itseRequest.update).toHaveBeenCalledWith({
      where: { id: 40 },
      data: expect.objectContaining({
        status: RequestStatus.LEVANTAMIENTO_PRESENTADO,
      }),
    });
  });

  it('marks late response without enabling verification or changing status from OBSERVADO', async () => {
    const pastDue = new Date('2020-01-10T00:00:00.000Z');
    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({
        id: 40,
        status: RequestStatus.OBSERVADO,
        observationLifting: {
          id: 3,
          status: ObservationLiftingStatus.PENDIENTE,
          dueAt: pastDue,
          respondedAt: null,
          items: [{ id: 31, itemCode: 'K52' }],
        },
      })
      .mockResolvedValueOnce(
        makeDetailRecord({ status: RequestStatus.OBSERVADO }),
      );

    await service.respondLifting(
      40,
      { responseNote: 'Se corrigió con retraso.' },
      5,
      Role.ADMINISTRADO,
    );

    expect(txMock.observationLifting.update).toHaveBeenCalledWith({
      where: { id: 3 },
      data: expect.objectContaining({
        status: ObservationLiftingStatus.PENDIENTE,
        isLate: true,
      }),
    });
    expect(txMock.itseRequest.update).toHaveBeenCalledWith({
      where: { id: 40 },
      data: {
        subsanationNote: 'Se corrigió con retraso.',
        subsanationSubmittedAt: expect.any(Date),
      },
    });
    expect(subjectMock.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'LEVANTAMIENTO_RECIBIDO_TARDIO',
        fromStatus: RequestStatus.OBSERVADO,
        toStatus: RequestStatus.OBSERVADO,
      }),
    );
  });

  it('enforces inspector role and verification mode workflow (documental and presencial)', async () => {
    await expect(
      service.selectVerificationMode(
        40,
        { mode: LiftingVerificationMode.DOCUMENTAL },
        5,
        Role.ADMINISTRADO,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({
        id: 40,
        status: RequestStatus.LEVANTAMIENTO_PRESENTADO,
        observationLifting: {
          id: 3,
          status: ObservationLiftingStatus.PRESENTADO,
          isLate: false,
        },
      })
      .mockResolvedValueOnce(
        makeDetailRecord({ status: RequestStatus.EN_VERIFICACION }),
      );

    await service.selectVerificationMode(
      40,
      { mode: LiftingVerificationMode.DOCUMENTAL },
      8,
      Role.INSPECTOR,
    );

    expect(txMock.observationLifting.update).toHaveBeenCalledWith({
      where: { id: 3 },
      data: expect.objectContaining({
        status: ObservationLiftingStatus.EN_VERIFICACION,
        verificationMode: LiftingVerificationMode.DOCUMENTAL,
      }),
    });

    // Presencial resolution requires scheduled VERIFICACION_LEVANTAMIENTO visit
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 40,
      status: RequestStatus.EN_VERIFICACION,
      observationLifting: {
        id: 3,
        status: ObservationLiftingStatus.EN_VERIFICACION,
        verificationMode: LiftingVerificationMode.PRESENCIAL,
        verificationVisitId: null,
        items: [{ id: 31, itemCode: 'K52' }],
      },
      visits: [],
    });

    await expect(
      service.resolveLifting(
        40,
        {
          items: [
            {
              itemCode: 'K52',
              outcome: 'CUMPLE',
              verificationNote: 'Verificado',
            },
          ],
        },
        8,
        Role.INSPECTOR,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    // Presencial resolution with active visit finalizes visit and updates request
    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({
        id: 40,
        status: RequestStatus.EN_VERIFICACION,
        observationLifting: {
          id: 3,
          status: ObservationLiftingStatus.EN_VERIFICACION,
          verificationMode: LiftingVerificationMode.PRESENCIAL,
          verificationVisitId: 55,
          items: [{ id: 31, itemCode: 'K52' }],
        },
        visits: [
          {
            id: 55,
            visitType: VisitType.VERIFICACION_LEVANTAMIENTO,
            status: VisitStatus.PROGRAMADA,
            inspectorId: 8,
          },
        ],
      })
      .mockResolvedValueOnce(
        makeDetailRecord({
          status: RequestStatus.EN_REVISION,
          inspectionResult: InspectionResult.CONFORME,
        }),
      );

    await service.resolveLifting(
      40,
      {
        summary: 'Pasillo libre de obstáculos.',
        items: [
          {
            itemCode: 'K52',
            outcome: 'CUMPLE',
            verificationNote: 'Se verificó pasillo despejado en campo.',
            evidenceSummary: 'Foto de pasillo',
          },
        ],
      },
      8,
      Role.INSPECTOR,
    );

    expect(txMock.observationLiftingItem.update).toHaveBeenCalledWith({
      where: { id: 31 },
      data: expect.objectContaining({
        outcome: LiftingItemOutcome.CUMPLE,
        verificationMode: LiftingVerificationMode.PRESENCIAL,
      }),
    });
    expect(txMock.inspectionVisit.updateMany).toHaveBeenCalledWith({
      where: {
        itseRequestId: 40,
        visitType: VisitType.VERIFICACION_LEVANTAMIENTO,
        status: { in: [VisitStatus.PROGRAMADA, VisitStatus.INICIADA] },
      },
      data: { status: VisitStatus.FINALIZADA },
    });
    expect(txMock.itseRequest.update).toHaveBeenCalledWith({
      where: { id: 40 },
      data: expect.objectContaining({
        status: RequestStatus.EN_REVISION,
        inspectionResult: InspectionResult.CONFORME,
      }),
    });
  });

  it('rejects unknown item codes when resolving lifting', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 40,
      status: RequestStatus.EN_VERIFICACION,
      observationLifting: {
        id: 3,
        status: ObservationLiftingStatus.EN_VERIFICACION,
        verificationMode: LiftingVerificationMode.DOCUMENTAL,
        verificationVisitId: null,
        items: [{ id: 31, itemCode: 'K52' }],
      },
      visits: [],
    });

    await expect(
      service.resolveLifting(
        40,
        {
          items: [
            {
              itemCode: 'K01',
              outcome: 'CUMPLE',
              verificationNote: 'No aplica',
            },
          ],
        },
        8,
        Role.INSPECTOR,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
