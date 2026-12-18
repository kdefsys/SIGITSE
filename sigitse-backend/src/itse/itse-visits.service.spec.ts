import { jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  LiftingVerificationMode,
  ObservationLiftingStatus,
  Prisma,
  RequestStatus,
  Role,
  VisitStatus,
  VisitSuspensionCause,
  VisitType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ItseVisitsService } from './itse-visits.service';
import { ItseRequestHistoryObserver } from './observers/itse-request-history.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';

describe('ItseVisitsService (HU-018)', () => {
  let service: ItseVisitsService;

  const transactionMock = {
    itseRequest: {
      update: jest.fn<() => Promise<unknown>>(),
    },
    inspectionVisit: {
      update: jest.fn<() => Promise<unknown>>(),
      create: jest.fn<() => Promise<unknown>>(),
    },
    observationLifting: {
      update: jest.fn<() => Promise<unknown>>(),
    },
    itseRequestHistory: {
      create: jest.fn<() => Promise<unknown>>(),
    },
  };

  const prismaMock = {
    user: {
      findUnique: jest.fn<() => Promise<unknown>>(),
    },
    itseRequest: {
      findUnique: jest.fn<() => Promise<unknown>>(),
      findFirst: jest.fn<() => Promise<unknown>>(),
    },
    inspectionVisit: {
      findFirst: jest.fn<() => Promise<unknown>>(),
      findMany: jest.fn<() => Promise<unknown>>(),
    },
    businessHoliday: {
      findMany: jest.fn<() => Promise<unknown>>(),
    },
    $transaction: jest.fn(
      async (
        callback: (transaction: typeof transactionMock) => Promise<unknown>,
      ) => callback(transactionMock),
    ),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ItseVisitsService,
        { provide: PrismaService, useValue: prismaMock },
        ItseRequestHistoryObserver,
        {
          provide: ItseRequestStatusSubject,
          useFactory: (observer: ItseRequestHistoryObserver) =>
            new ItseRequestStatusSubject([observer]),
          inject: [ItseRequestHistoryObserver],
        },
      ],
    }).compile();

    service = module.get<ItseVisitsService>(ItseVisitsService);
  });

  it('rejects schedule consultation or assignment from non-FUNCIONARIO roles', async () => {
    await expect(
      service.listInspectorSchedule(9, '2026-12-22', Role.INSPECTOR),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.assignAndSchedule(21, { inspectorId: 9 }, Role.INSPECTOR, 5),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lists active scheduled slots for an inspector', async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 9,
      name: 'Inspector Uno',
      role: Role.INSPECTOR,
    });
    prismaMock.inspectionVisit.findMany.mockResolvedValueOnce([
      {
        id: 1,
        itseRequestId: 21,
        scheduledDate: new Date('2026-12-22T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '10:30',
        visitType: VisitType.INICIAL,
        status: VisitStatus.PROGRAMADA,
        itseRequest: {
          id: 21,
          expedienteNumber: 'EXP-2026-000021',
          title: 'Bodega Central',
        },
      },
    ]);

    const schedule = await service.listInspectorSchedule(
      9,
      '2026-12-22',
      Role.FUNCIONARIO,
    );

    expect(schedule).toHaveLength(1);
    expect(schedule[0]).toMatchObject({
      expedienteNumber: 'EXP-2026-000021',
      startTime: '09:00',
      endTime: '10:30',
    });
  });

  it('schedules an initial visit without altering dueAt and rejects overlapping slots with 409', async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 9,
      name: 'Inspector Uno',
      role: Role.INSPECTOR,
    });
    prismaMock.itseRequest.findUnique.mockResolvedValueOnce({
      status: RequestStatus.PENDIENTE,
      inspectorId: null,
      inspectionRespondedAt: null,
      establishmentAddress: 'Av. La Marina 400',
    });
    prismaMock.inspectionVisit.findFirst.mockResolvedValueOnce(null);
    prismaMock.inspectionVisit.findMany.mockResolvedValueOnce([]);
    transactionMock.itseRequest.update.mockResolvedValueOnce({
      id: 21,
      status: RequestStatus.EN_REVISION,
      inspectorId: 9,
    });
    transactionMock.inspectionVisit.create.mockResolvedValueOnce({ id: 50 });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    await service.assignAndSchedule(
      21,
      {
        inspectorId: 9,
        scheduledDate: '2026-12-22',
        startTime: '09:00',
        endTime: '10:30',
      },
      Role.FUNCIONARIO,
      2,
    );

    expect(transactionMock.itseRequest.update).toHaveBeenCalledWith({
      where: { id: 21 },
      data: {
        inspectorId: 9,
        status: RequestStatus.EN_REVISION,
        inspectionResult: null,
        inspectionObservation: null,
        inspectionRespondedAt: null,
        inspectionChecklist: Prisma.DbNull,
        inspectionCatalogDraft: Prisma.DbNull,
      },
    });
    expect(transactionMock.inspectionVisit.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        itseRequestId: 21,
        inspectorId: 9,
        visitType: VisitType.INICIAL,
        status: VisitStatus.PROGRAMADA,
        startTime: '09:00',
        endTime: '10:30',
        originVisitId: null,
        scheduledById: 2,
      }),
    });

    // Overlapping slot on another request -> 409 Conflict
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 9,
      name: 'Inspector Uno',
      role: Role.INSPECTOR,
    });
    prismaMock.itseRequest.findUnique.mockResolvedValueOnce({
      status: RequestStatus.PENDIENTE,
      inspectorId: null,
      inspectionRespondedAt: null,
      establishmentAddress: 'Av. Universitaria 200',
    });
    prismaMock.inspectionVisit.findFirst.mockResolvedValueOnce(null);
    prismaMock.inspectionVisit.findMany.mockResolvedValueOnce([
      {
        id: 50,
        itseRequestId: 21,
        scheduledDate: new Date('2026-12-22T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '10:30',
        status: VisitStatus.PROGRAMADA,
        itseRequest: { expedienteNumber: 'EXP-2026-000021' },
      },
    ]);

    await expect(
      service.assignAndSchedule(
        22,
        {
          inspectorId: 9,
          scheduledDate: '2026-12-22',
          startTime: '10:00',
          endTime: '11:00',
        },
        Role.FUNCIONARIO,
        2,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('allows contiguous slots and reschedules from EN_REVISION preserving previous visit with originVisitId', async () => {
    // Contiguous slot 10:30 - 11:30 succeeds
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 9,
      name: 'Inspector Uno',
      role: Role.INSPECTOR,
    });
    prismaMock.itseRequest.findUnique.mockResolvedValueOnce({
      status: RequestStatus.PENDIENTE,
      inspectorId: null,
      inspectionRespondedAt: null,
      establishmentAddress: 'Av. Universitaria 200',
    });
    prismaMock.inspectionVisit.findFirst.mockResolvedValueOnce(null);
    prismaMock.inspectionVisit.findMany.mockResolvedValueOnce([
      {
        id: 50,
        itseRequestId: 21,
        scheduledDate: new Date('2026-12-22T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '10:30',
        status: VisitStatus.PROGRAMADA,
        itseRequest: { expedienteNumber: 'EXP-2026-000021' },
      },
    ]);
    transactionMock.itseRequest.update.mockResolvedValueOnce({ id: 22 });
    transactionMock.inspectionVisit.create.mockResolvedValueOnce({ id: 51 });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    await service.assignAndSchedule(
      22,
      {
        inspectorId: 9,
        scheduledDate: '2026-12-22',
        startTime: '10:30',
        endTime: '11:30',
      },
      Role.FUNCIONARIO,
      2,
    );
    expect(transactionMock.inspectionVisit.create).toHaveBeenCalledTimes(1);

    // Reschedule without notes fails
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 9,
      name: 'Inspector Uno',
      role: Role.INSPECTOR,
    });
    prismaMock.itseRequest.findUnique.mockResolvedValueOnce({
      status: RequestStatus.EN_REVISION,
      inspectorId: 9,
      inspectionRespondedAt: null,
      establishmentAddress: 'Av. La Marina 400',
    });
    prismaMock.inspectionVisit.findFirst.mockResolvedValueOnce({ id: 50 });

    await expect(
      service.assignAndSchedule(
        21,
        {
          inspectorId: 9,
          scheduledDate: '2026-12-22',
          startTime: '14:00',
          endTime: '15:00',
        },
        Role.FUNCIONARIO,
        2,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Reschedule with reason cancels previous visit and links originVisitId
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 9,
      name: 'Inspector Uno',
      role: Role.INSPECTOR,
    });
    prismaMock.itseRequest.findUnique.mockResolvedValueOnce({
      status: RequestStatus.EN_REVISION,
      inspectorId: 9,
      inspectionRespondedAt: null,
      establishmentAddress: 'Av. La Marina 400',
    });
    prismaMock.inspectionVisit.findFirst.mockResolvedValueOnce({ id: 50 });
    prismaMock.inspectionVisit.findMany.mockResolvedValueOnce([
      {
        id: 50,
        itseRequestId: 21,
        scheduledDate: new Date('2026-12-22T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '10:30',
        status: VisitStatus.PROGRAMADA,
        itseRequest: { expedienteNumber: 'EXP-2026-000021' },
      },
    ]);
    transactionMock.itseRequest.update.mockResolvedValueOnce({ id: 21 });
    transactionMock.inspectionVisit.update.mockResolvedValueOnce({ id: 50 });
    transactionMock.inspectionVisit.create.mockResolvedValueOnce({ id: 52 });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    await service.assignAndSchedule(
      21,
      {
        inspectorId: 9,
        scheduledDate: '2026-12-22',
        startTime: '14:00',
        endTime: '15:00',
        notes: 'Solicitud de cambio de horario por el administrado.',
      },
      Role.FUNCIONARIO,
      2,
    );

    expect(transactionMock.inspectionVisit.update).toHaveBeenCalledWith({
      where: { id: 50 },
      data: {
        status: VisitStatus.CANCELADA,
        cancelReason: 'Solicitud de cambio de horario por el administrado.',
      },
    });
    expect(transactionMock.inspectionVisit.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({
        originVisitId: 50,
        startTime: '14:00',
        endTime: '15:00',
      }),
    });
    expect(transactionMock.itseRequestHistory.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({
        action: 'VISITA_REPROGRAMADA',
      }),
    });
  });

  it('schedules VERIFICACION_LEVANTAMIENTO during EN_VERIFICACION without resetting inspection context', async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 9,
      name: 'Inspector Uno',
      role: Role.INSPECTOR,
    });
    prismaMock.itseRequest.findUnique.mockResolvedValueOnce({
      status: RequestStatus.EN_VERIFICACION,
      inspectorId: 9,
      inspectionRespondedAt: new Date('2026-12-20T15:00:00.000Z'),
      establishmentAddress: 'Av. La Marina 400',
      observationLifting: {
        id: 77,
        status: ObservationLiftingStatus.EN_VERIFICACION,
        originVisitId: 50,
        verificationMode: LiftingVerificationMode.PRESENCIAL,
        verificationVisitId: null,
      },
    });
    prismaMock.inspectionVisit.findFirst.mockResolvedValueOnce(null);
    prismaMock.inspectionVisit.findMany.mockResolvedValueOnce([]);
    transactionMock.itseRequest.update.mockResolvedValueOnce({
      id: 21,
      status: RequestStatus.EN_VERIFICACION,
      inspectorId: 9,
    });
    transactionMock.inspectionVisit.create.mockResolvedValueOnce({ id: 55 });
    transactionMock.observationLifting.update.mockResolvedValueOnce({
      id: 77,
      verificationVisitId: 55,
    });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    await service.assignAndSchedule(
      21,
      {
        inspectorId: 9,
        scheduledDate: '2026-12-23',
        startTime: '11:00',
        endTime: '12:00',
        visitType: VisitType.VERIFICACION_LEVANTAMIENTO,
      },
      Role.FUNCIONARIO,
      2,
    );

    expect(transactionMock.itseRequest.update).toHaveBeenCalledWith({
      where: { id: 21 },
      data: {
        inspectorId: 9,
      },
    });
    expect(transactionMock.inspectionVisit.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        itseRequestId: 21,
        inspectorId: 9,
        visitType: VisitType.VERIFICACION_LEVANTAMIENTO,
        originVisitId: 50,
      }),
    });
    expect(transactionMock.observationLifting.update).toHaveBeenCalledWith({
      where: { id: 77 },
      data: { verificationVisitId: 55 },
    });
  });

  it('suspends an active visit recording Art. 12 metadata, preserving dueAt/draft, and detects repeat absence', async () => {
    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({
        id: 21,
        status: RequestStatus.EN_REVISION,
        expedienteNumber: 'EXP-2026-000021',
        inspectorId: 9,
        inspectionRespondedAt: null,
        observationLifting: null,
      })
      .mockResolvedValueOnce({
        id: 21,
        title: 'Bodega',
        description: '',
        status: RequestStatus.EN_REVISION,
        createdAt: new Date(),
        updatedAt: new Date(),
        startedAt: new Date(),
        dueAt: new Date('2026-12-30T00:00:00.000Z'),
        expedienteNumber: 'EXP-2026-000021',
        submittedAt: new Date(),
        applicationCase: null,
        establishmentFunctions: [],
        applicantName: null,
        applicantCondition: null,
        applicantAddress: null,
        applicantDocumentType: null,
        applicantDocumentNumber: null,
        applicantEmail: null,
        applicantPhone: null,
        applicantPhoneCountry: null,
        establishmentBusinessName: null,
        establishmentRuc: null,
        establishmentAddress: null,
        establishmentReference: null,
        establishmentLocality: null,
        establishmentDistrict: null,
        establishmentActivity: null,
        establishmentOpeningHours: null,
        establishmentArea: null,
        establishmentFloorCount: null,
        establishmentOperatingFloors: null,
        establishmentRiskDeclaration: null,
        procedureCode: null,
        riskLevel: null,
        riskCriterion: null,
        riskClassifiedAt: null,
        riskClassifiedBy: null,
        inspectionResult: null,
        inspectionObservation: null,
        inspectionRespondedAt: null,
        inspectionChecklist: null,
        inspectionCatalogDraft: null,
        reviewObservation: null,
        reviewCategories: [],
        subsanationNote: null,
        subsanationSubmittedAt: null,
        documentRequirement: null,
        observationLifting: null,
        visits: [],
        inspectionPhotos: [],
        technicalReports: [],
        conclusionDocument: null,
        certificate: null,
        inspectorId: 9,
        user: { id: 5, name: 'Admin', email: 'a@example.com' },
        inspector: { id: 9, name: 'Inspector Uno', email: 'i@example.com' },
        payments: [],
        documents: [],
        history: [],
      });

    prismaMock.inspectionVisit.findFirst.mockResolvedValueOnce({
      id: 60,
      inspectorId: 9,
      status: VisitStatus.INICIADA,
    });
    prismaMock.inspectionVisit.findMany.mockResolvedValueOnce([
      { suspensionCause: VisitSuspensionCause.AUSENCIA_ADMINISTRADO },
    ]);
    prismaMock.businessHoliday.findMany.mockResolvedValueOnce([]);
    transactionMock.inspectionVisit.update.mockResolvedValueOnce({ id: 60 });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    await service.suspendVisit(
      21,
      60,
      {
        cause: VisitSuspensionCause.AUSENCIA_ADMINISTRADO,
        detail: 'Segunda ausencia consecutiva del administrado en el establecimiento.',
      },
      9,
      Role.INSPECTOR,
    );

    expect(transactionMock.inspectionVisit.update).toHaveBeenCalledWith({
      where: { id: 60 },
      data: expect.objectContaining({
        status: VisitStatus.SUSPENDIDA,
        suspensionCause: VisitSuspensionCause.AUSENCIA_ADMINISTRADO,
        suspensionActaNumber: 'ACTA-SUSP-EXP-2026-000021-V60',
        suspendedById: 9,
        suspensionRequiresClosure: true,
        suggestedResumeDate: null,
      }),
    });
    expect(transactionMock.itseRequestHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'VISITA_SUSPENDIDA',
      }),
    });
  });

  it('schedules CONTINUACION visit preserving inspection context and blocks continuation after repeat absence', async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 9,
      name: 'Inspector Uno',
      role: Role.INSPECTOR,
    });
    prismaMock.itseRequest.findUnique.mockResolvedValueOnce({
      status: RequestStatus.EN_REVISION,
      inspectorId: 9,
      inspectionRespondedAt: null,
      establishmentAddress: 'Av. La Marina 400',
    });
    prismaMock.inspectionVisit.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 61,
        suspensionCause: VisitSuspensionCause.AUSENCIA_ADMINISTRADO,
        suspensionRequiresClosure: true,
        suspendedAt: new Date('2026-12-22T15:00:00.000Z'),
        suggestedResumeDate: null,
      });

    await expect(
      service.assignAndSchedule(
        21,
        {
          inspectorId: 9,
          scheduledDate: '2026-12-23',
          startTime: '09:00',
          endTime: '10:30',
        },
        Role.FUNCIONARIO,
        2,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    // Continuation after COMPLEJIDAD_ESTABLECIMIENTO links originVisitId and preserves draft
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 9,
      name: 'Inspector Uno',
      role: Role.INSPECTOR,
    });
    prismaMock.itseRequest.findUnique.mockResolvedValueOnce({
      status: RequestStatus.EN_REVISION,
      inspectorId: 9,
      inspectionRespondedAt: null,
      establishmentAddress: 'Av. La Marina 400',
    });
    prismaMock.inspectionVisit.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 62,
        suspensionCause: VisitSuspensionCause.COMPLEJIDAD_ESTABLECIMIENTO,
        suspensionRequiresClosure: false,
        suspendedAt: new Date('2026-12-22T15:00:00.000Z'),
        suggestedResumeDate: new Date('2026-12-24T00:00:00.000Z'),
      });
    prismaMock.inspectionVisit.findMany.mockResolvedValueOnce([]);
    transactionMock.itseRequest.update.mockResolvedValueOnce({ id: 21 });
    transactionMock.inspectionVisit.create.mockResolvedValueOnce({ id: 63 });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    await service.assignAndSchedule(
      21,
      {
        inspectorId: 9,
        scheduledDate: '2026-12-24',
        startTime: '09:00',
        endTime: '10:30',
        notes: 'Continuación acordada en sector almacén.',
      },
      Role.FUNCIONARIO,
      2,
    );

    expect(transactionMock.inspectionVisit.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({
        visitType: VisitType.CONTINUACION,
        originVisitId: 62,
        resumptionCommunication: 'Continuación acordada en sector almacén.',
      }),
    });
    expect(transactionMock.itseRequestHistory.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({
        action: 'VISITA_CONTINUACION_PROGRAMADA',
      }),
    });
  });
});
