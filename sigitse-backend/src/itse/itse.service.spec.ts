import { jest } from '@jest/globals';
import { Test, TestingModule } from '@nestjs/testing';
import { ItseService } from './itse.service';
import { ItseClosingService } from './itse-closing.service';
import { ItseDocumentReviewService } from './itse-document-review.service';
import { ItseDocumentsService } from './itse-documents.service';
import { ItseInspectionService } from './itse-inspection.service';
import { ItsePaymentsService } from './itse-payments.service';
import { ItseVisitsService } from './itse-visits.service';
import { ItseWorkflowService } from './itse-workflow.service';
import { ReviewAction } from './dto/review-itse.dto';
import { InspectionResult } from './dto/record-inspection-result.dto';
import { PrismaService } from '../prisma/prisma.service';
import {
  ApplicantCondition,
  EstablishmentFunction,
  ItseApplicationCase,
  ItseProcedureCode,
  PaymentStatus,
  Prisma,
  RiskLevel,
  Role,
} from '@prisma/client';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ItseRequestHistoryObserver } from './observers/itse-request-history.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';
import { RISK_CRITERIA_BY_FUNCTION } from './risk-declaration';
import { INSPECTION_CATEGORY_CODES } from './inspection-checklist';

const validApplicantProfile = {
  name: 'Maria Example',
  email: 'maria@example.com',
  documentType: 'DNI',
  documentNumber: '12345678',
  address: 'Av. Prueba 123, Miraflores',
  phone: '+51999111222',
  phoneCountry: 'PE',
};

const validRiskDeclaration = {
  version: 'ANITSE_20250528_200' as const,
  criteria: Object.fromEntries(
    Object.values(RISK_CRITERIA_BY_FUNCTION)
      .flat()
      .map((code) => [code, 'NO_CORRESPONDE']),
  ),
  additionalFactors: { glpOrFuel: false, boiler: false },
  declarationAccepted: true,
};

describe('ItseService', () => {
  let service: ItseService;
  const transactionMock = {
    itseRequest: {
      create: jest.fn<() => Promise<unknown>>(),
      update: jest.fn<() => Promise<unknown>>(),
      updateMany: jest.fn<() => Promise<unknown>>(),
      findFirst: jest.fn<() => Promise<unknown>>(),
      findUnique: jest.fn<() => Promise<unknown>>(),
    },
    conclusionDocument: {
      findUnique: jest.fn<() => Promise<unknown>>(),
      create: jest.fn<() => Promise<unknown>>(),
    },
    itseCertificate: {
      create: jest.fn<() => Promise<unknown>>(),
    },
    businessHoliday: {
      findMany: jest.fn<() => Promise<unknown>>(),
    },
    user: {
      findUnique: jest.fn<() => Promise<unknown>>(),
    },
    itseRequestHistory: { create: jest.fn<() => Promise<unknown>>() },
    document: { create: jest.fn<() => Promise<unknown>>() },
    payment: {
      create: jest.fn<() => Promise<unknown>>(),
      update: jest.fn<() => Promise<unknown>>(),
    },
  };
  const prismaMock = {
    itseRequest: {
      findMany: jest.fn<() => Promise<unknown>>(),
      findFirst: jest.fn<() => Promise<unknown>>(),
      findUnique: jest.fn<() => Promise<unknown>>(),
    },
    businessHoliday: { findMany: jest.fn<() => Promise<unknown>>() },
    document: { findFirst: jest.fn<() => Promise<unknown>>() },
    payment: { findFirst: jest.fn<() => Promise<unknown>>() },
    $transaction: jest.fn(
      async (
        callback: (transaction: typeof transactionMock) => Promise<unknown>,
      ) => callback(transactionMock),
    ),
    user: {
      findUnique: jest.fn<() => Promise<unknown>>(),
      findMany: jest.fn<() => Promise<unknown>>(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.businessHoliday.findMany.mockReset();
    prismaMock.businessHoliday.findMany.mockResolvedValue([]);
    prismaMock.user.findUnique.mockReset();
    prismaMock.user.findUnique.mockResolvedValue(validApplicantProfile);
    prismaMock.payment.findFirst.mockReset();
    prismaMock.payment.findFirst.mockResolvedValue(null);
    transactionMock.conclusionDocument.findUnique.mockResolvedValue(null);
    transactionMock.itseRequest.findUnique.mockResolvedValue(null);
    transactionMock.businessHoliday.findMany.mockResolvedValue([]);
    transactionMock.user.findUnique.mockResolvedValue({ name: 'Funcionario' });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ItseService,
        ItseClosingService,
        ItseDocumentReviewService,
        ItseDocumentsService,
        ItseInspectionService,
        ItsePaymentsService,
        ItseVisitsService,
        ItseWorkflowService,
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
        ItseRequestHistoryObserver,
        {
          provide: ItseRequestStatusSubject,
          useFactory: (historyObserver: ItseRequestHistoryObserver) =>
            new ItseRequestStatusSubject([historyObserver]),
          inject: [ItseRequestHistoryObserver],
        },
      ],
    }).compile();

    service = module.get<ItseService>(ItseService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('creates a draft without starting its deadline', async () => {
    transactionMock.itseRequest.create.mockResolvedValue({
      id: 21,
      title: '',
      description: '',
      userId: 5,
      status: 'BORRADOR',
      startedAt: null,
      dueAt: null,
    });
    transactionMock.itseRequestHistory.create.mockResolvedValue({});

    await service.createDraft({}, 5);

    expect(transactionMock.itseRequest.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        title: '',
        description: '',
        userId: 5,
        status: 'BORRADOR',
        startedAt: null,
        dueAt: null,
        applicantName: validApplicantProfile.name,
        applicantEmail: validApplicantProfile.email,
        applicantDocumentType: validApplicantProfile.documentType,
        applicantDocumentNumber: validApplicantProfile.documentNumber,
      }),
    });
    expect(prismaMock.businessHoliday.findMany).not.toHaveBeenCalled();
  });

  it('lists only the authenticated administrado drafts', async () => {
    prismaMock.itseRequest.findMany.mockResolvedValue([]);

    await service.listDrafts(5);

    expect(prismaMock.itseRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 5, status: 'BORRADOR' },
        orderBy: { updatedAt: 'desc' },
      }),
    );
  });

  it('updates only a draft owned by the authenticated administrado', async () => {
    transactionMock.itseRequest.updateMany.mockResolvedValue({ count: 1 });
    transactionMock.itseRequestHistory.create.mockResolvedValue({});

    await service.updateDraft(21, 5, { title: 'Local editado' });

    expect(transactionMock.itseRequest.updateMany).toHaveBeenCalledWith({
      where: { id: 21, userId: 5, status: 'BORRADOR' },
      data: expect.objectContaining({
        title: 'Local editado',
        applicantName: validApplicantProfile.name,
      }),
    });
  });

  it('does not allow sending a draft for classification without required information', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValue({
      id: 21,
      title: '   ',
      description: 'Descripción',
    });

    await expect(service.requestClassification(21, 5)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prismaMock.businessHoliday.findMany).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('requires a valid applicant email before presenting a request', async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({
      ...validApplicantProfile,
      email: 'not-an-email',
    });
    prismaMock.itseRequest.findFirst.mockResolvedValue({
      id: 21,
      status: 'PENDIENTE_PAGO',
      procedureCode: ItseProcedureCode.SIG_ITSE_B,
      applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
      establishmentFunctions: [EstablishmentFunction.COMERCIO],
      title: 'Local',
      description: 'Inspección',
      applicantName: 'Maria Example',
      applicantCondition: ApplicantCondition.PROPIETARIO,
      applicantAddress: 'Av. Prueba 123, Miraflores',
      applicantDocumentType: 'DNI',
      applicantDocumentNumber: '12345678',
      applicantEmail: 'not-an-email',
      applicantPhone: '+51999111222',
      applicantPhoneCountry: 'PE',
      establishmentBusinessName: 'Comercio de prueba',
      establishmentAddress: 'Av. Example 123',
      establishmentDistrict: 'San Miguel',
      establishmentActivity: 'Venta de abarrotes',
      establishmentOpeningHours: 'Lunes a sábado, 08:00 a 20:00',
      establishmentArea: 85.75,
      establishmentFloorCount: 3,
      establishmentOperatingFloors: 'Sótano, 1, 2',
      establishmentRiskDeclaration: validRiskDeclaration,
      documents: [{ id: 1 }],
      payments: [{ id: 1, procedureCode: ItseProcedureCode.SIG_ITSE_B, amount: 104.7 }],
    });

    await expect(service.submitDraft(21, 5)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prismaMock.businessHoliday.findMany).not.toHaveBeenCalled();
  });

  it('starts the nine-business-day deadline only when submitting after risk classification and payment', async () => {
    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({
        id: 21,
        status: 'PENDIENTE_PAGO',
        procedureCode: ItseProcedureCode.SIG_ITSE_B,
        applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
        establishmentFunctions: [EstablishmentFunction.COMERCIO],
        title: 'Local',
        description: 'Inspección',
        applicantName: 'Maria Example',
        applicantCondition: ApplicantCondition.PROPIETARIO,
        applicantAddress: 'Av. Prueba 123, Miraflores',
        applicantDocumentType: 'DNI',
        applicantDocumentNumber: '12345678',
        applicantEmail: 'maria@example.com',
        applicantPhone: '+51999111222',
        applicantPhoneCountry: 'PE',
        establishmentBusinessName: 'Comercio de prueba',
        establishmentAddress: 'Av. Example 123',
        establishmentDistrict: 'San Miguel',
        establishmentActivity: 'Venta de abarrotes',
        establishmentOpeningHours: 'Lunes a sábado, 08:00 a 20:00',
        establishmentArea: 85.75,
        establishmentFloorCount: 3,
        establishmentOperatingFloors: 'Sótano, 1, 2',
        establishmentRiskDeclaration: validRiskDeclaration,
        documents: [
          {
            id: 1,
            originalName: 'anexo4.pdf',
            size: 12000,
            createdAt: new Date('2026-12-16T10:00:00.000Z'),
          },
        ],
        payments: [
          {
            id: 1,
            receiptNumber: 'SIM-20261216-ABCD1234',
            procedureCode: ItseProcedureCode.SIG_ITSE_B,
            amount: 104.7,
            paymentDate: new Date('2026-12-16T09:50:00.000Z'),
          },
        ],
      })
      .mockResolvedValueOnce({
        id: 21,
        procedureCode: ItseProcedureCode.SIG_ITSE_B,
        riskLevel: RiskLevel.BAJO,
        riskCriterion: 'Comercio 7.1',
        riskClassifiedAt: new Date(),
        riskClassifiedBy: { id: 9, name: 'Func', email: 'func@example.com' },
        applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
        establishmentFunctions: [EstablishmentFunction.COMERCIO],
        title: 'Local',
        description: 'Inspección',
        status: 'PENDIENTE',
        createdAt: new Date(),
        updatedAt: new Date(),
        startedAt: new Date(),
        dueAt: new Date(),
        inspectorId: null,
        user: { id: 5, name: 'Owner', email: 'owner@example.com' },
        inspector: null,
        payments: [],
        documents: [],
        history: [],
      });
    transactionMock.itseRequest.updateMany.mockResolvedValue({ count: 1 });
    transactionMock.itseRequestHistory.create.mockResolvedValue({});

    await service.submitDraft(21, 5, 'submit-key-1');

    expect(transactionMock.itseRequest.updateMany).toHaveBeenCalledWith({
      where: { id: 21, userId: 5, status: 'PENDIENTE_PAGO' },
      data: expect.objectContaining({
        status: 'PENDIENTE',
        startedAt: expect.any(Date),
        dueAt: expect.any(Date),
        submittedAt: expect.any(Date),
        expedienteNumber: expect.stringMatching(/^EXP-\d{4}-000021$/),
        submissionIdempotencyKey: 'submit-key-1',
        submittedSnapshot: expect.objectContaining({
          version: 'CARGO_ITSE_V1',
        }),
      }),
    });
    expect(transactionMock.itseRequestHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        fromStatus: 'PENDIENTE_PAGO',
        toStatus: 'PENDIENTE',
        action: 'SOLICITUD_PRESENTADA',
      }),
    });
  });

  it('limits administrado list results to their own requests', async () => {
    prismaMock.itseRequest.findMany.mockResolvedValue([]);

    await service.findAll(5, Role.ADMINISTRADO);

    expect(prismaMock.itseRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 5, status: { not: 'BORRADOR' } },
      }),
    );
  });

  it('limits inspector list results to assigned requests', async () => {
    prismaMock.itseRequest.findMany.mockResolvedValue([]);

    await service.findAll(8, Role.INSPECTOR);

    expect(prismaMock.itseRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { inspectorId: 8, status: { not: 'BORRADOR' } },
      }),
    );
  });

  it('keeps drafts out of the funcionario work queue', async () => {
    prismaMock.itseRequest.findMany.mockResolvedValue([]);

    await service.findAll(9, Role.FUNCIONARIO);

    expect(prismaMock.itseRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: { not: 'BORRADOR' } } }),
    );
  });

  describe('findOne access contract', () => {
    const requestId = 12;

    it('allows an administrado to consult their own request', async () => {
      prismaMock.itseRequest.findFirst.mockResolvedValue({
        id: requestId,
        applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
        establishmentFunctions: [EstablishmentFunction.COMERCIO],
        title: 'Local',
        description: 'Inspección',
        status: 'PENDIENTE',
        createdAt: new Date('2026-10-01T12:00:00.000Z'),
        updatedAt: new Date('2026-10-01T12:00:00.000Z'),
        startedAt: new Date('2026-10-01T12:00:00.000Z'),
        dueAt: new Date('2026-10-14T00:00:00.000Z'),
        inspectorId: null,
        user: { id: 5, name: 'Owner', email: 'owner@example.com' },
        inspector: null,
        payments: [],
        documents: [],
        history: [],
      });

      const result = await service.findOne(requestId, 5, Role.ADMINISTRADO);

      expect(prismaMock.itseRequest.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: requestId, userId: 5 } }),
      );
      expect(result).toMatchObject({
        id: requestId,
        startedAt: expect.any(Date),
        dueAt: expect.any(Date),
        user: { id: 5, name: 'Owner', email: 'owner@example.com' },
        documents: [],
        history: [],
      });
      expect(result).not.toHaveProperty('user.password');
    });

    it('allows an inspector to consult a request assigned to them', async () => {
      prismaMock.itseRequest.findFirst.mockResolvedValue({
        id: requestId,
        applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
        establishmentFunctions: [EstablishmentFunction.COMERCIO],
        title: 'Local',
        description: 'Inspección',
        status: 'EN_REVISION',
        createdAt: new Date(),
        updatedAt: new Date(),
        startedAt: new Date(),
        dueAt: new Date(),
        inspectorId: 8,
        user: { id: 5, name: 'Owner', email: 'owner@example.com' },
        inspector: { id: 8, name: 'Inspector', email: 'inspector@example.com' },
        payments: [],
        documents: [],
        history: [],
      });

      await service.findOne(requestId, 8, Role.INSPECTOR);

      expect(prismaMock.itseRequest.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: requestId,
            inspectorId: 8,
            status: { not: 'BORRADOR' },
          },
        }),
      );
    });

    it('allows a funcionario to consult any request', async () => {
      prismaMock.itseRequest.findFirst.mockResolvedValue({
        id: requestId,
        applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
        establishmentFunctions: [EstablishmentFunction.COMERCIO],
        title: 'Local',
        description: 'Inspección',
        status: 'PENDIENTE',
        createdAt: new Date(),
        updatedAt: new Date(),
        startedAt: new Date(),
        dueAt: new Date(),
        inspectorId: null,
        user: { id: 5, name: 'Owner', email: 'owner@example.com' },
        inspector: null,
        payments: [],
        documents: [],
        history: [],
      });

      await service.findOne(requestId, 99, Role.FUNCIONARIO);

      expect(prismaMock.itseRequest.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: requestId,
            status: { not: 'BORRADOR' },
          },
        }),
      );
    });

    it('denies an administrado access to another user request', async () => {
      prismaMock.itseRequest.findFirst.mockResolvedValue(null);

      await expect(
        service.findOne(requestId, 6, Role.ADMINISTRADO),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prismaMock.itseRequest.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: requestId, userId: 6 } }),
      );
    });

    it('denies an inspector access to a request not assigned to them', async () => {
      prismaMock.itseRequest.findFirst.mockResolvedValue(null);

      await expect(
        service.findOne(requestId, 9, Role.INSPECTOR),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prismaMock.itseRequest.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: requestId,
            inspectorId: 9,
            status: { not: 'BORRADOR' },
          },
        }),
      );
    });
  });

  it('does not allow paying for another user request', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValue(null);

    await expect(
      service.registerPayment(
        12,
        { receiptNumber: 'receipt-1' },
        5,
        Role.ADMINISTRADO,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(transactionMock.payment.create).not.toHaveBeenCalled();
  });

  it.each([ReviewAction.OBSERVAR, ReviewAction.RECHAZAR])(
    'rejects %s without a nonblank reason',
    async (action) => {
      prismaMock.itseRequest.findFirst.mockResolvedValue({
        status: 'EN_REVISION',
      });
      await expect(
        service.reviewRequest(
          12,
          { action, observation: '   ' },
          8,
          Role.FUNCIONARIO,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(transactionMock.itseRequest.update).not.toHaveBeenCalled();
    },
  );

  it('does not allow an inspector to review documents', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValue(null);

    await expect(
      service.reviewRequest(
        12,
        { action: ReviewAction.APROBAR },
        8,
        Role.INSPECTOR,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(transactionMock.itseRequest.update).not.toHaveBeenCalled();
  });

  it('records a review observation in the request history', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValue({ status: 'PENDIENTE' });
    transactionMock.itseRequest.update.mockResolvedValue({
      id: 12,
      status: 'OBSERVADO',
    });
    transactionMock.itseRequestHistory.create.mockResolvedValue({});

    await service.reviewRequest(
      12,
      {
        action: ReviewAction.OBSERVAR,
        observation: 'Adjuntar plano actualizado',
      },
      8,
      Role.FUNCIONARIO,
    );

    expect(transactionMock.itseRequestHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        description: expect.stringContaining(
          'Observación: Adjuntar plano actualizado',
        ),
        fromStatus: 'PENDIENTE',
        toStatus: 'OBSERVADO',
      }),
    });
  });
  it('rejects approval without an assigned inspector or recorded inspection result', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValue({
      status: 'EN_REVISION',
      inspectorId: 8,
      inspectionRespondedAt: null,
    });

    await expect(
      service.reviewRequest(
        12,
        { action: ReviewAction.APROBAR },
        9,
        Role.FUNCIONARIO,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transactionMock.itseRequest.update).not.toHaveBeenCalled();
  });

  it('rejects reviewing a request that already has a final verdict', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValue({
      status: 'APROBADO',
      inspectorId: 8,
      inspectionRespondedAt: new Date(),
    });

    await expect(
      service.reviewRequest(
        12,
        { action: ReviewAction.RECHAZAR, observation: 'Fuera de plazo' },
        9,
        Role.FUNCIONARIO,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transactionMock.itseRequest.update).not.toHaveBeenCalled();
  });

  it('allows approving once the assigned inspector recorded a CONFORME result and generated technical report', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValue({
      status: 'EN_REVISION',
      inspectorId: 8,
      inspectionRespondedAt: new Date(),
      inspectionResult: InspectionResult.CONFORME,
      technicalReports: [
        {
          id: 1,
          reportNumber: 'INF-ITSE-2026-000012-V1',
          version: 1,
          result: InspectionResult.CONFORME,
        },
      ],
    });
    transactionMock.itseRequest.update.mockResolvedValue({
      id: 12,
      status: 'APROBADO',
    });
    transactionMock.itseRequestHistory.create.mockResolvedValue({});

    const updated = await service.reviewRequest(
      12,
      { action: ReviewAction.APROBAR },
      9,
      Role.FUNCIONARIO,
    );

    expect(updated).toEqual({ id: 12, status: 'APROBADO' });
    expect(transactionMock.itseRequest.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          status: ReviewAction.APROBAR,
          reviewObservation: null,
          reviewCategories: [],
        },
      }),
    );
  });

  it('rejects favorable approval when inspection result is CON_OBSERVACIONES or missing technical report', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      status: 'EN_REVISION',
      inspectorId: 8,
      inspectionRespondedAt: new Date(),
      inspectionResult: InspectionResult.CON_OBSERVACIONES,
      technicalReports: [
        {
          id: 1,
          reportNumber: 'INF-ITSE-2026-000012-V1',
          version: 1,
          result: InspectionResult.CON_OBSERVACIONES,
        },
      ],
    });

    await expect(
      service.reviewRequest(12, { action: ReviewAction.APROBAR }, 9, Role.FUNCIONARIO),
    ).rejects.toBeInstanceOf(BadRequestException);

    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      status: 'EN_REVISION',
      inspectorId: 8,
      inspectionRespondedAt: new Date(),
      inspectionResult: InspectionResult.CONFORME,
      technicalReports: [],
    });

    await expect(
      service.reviewRequest(12, { action: ReviewAction.APROBAR }, 9, Role.FUNCIONARIO),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transactionMock.itseRequest.update).not.toHaveBeenCalled();
  });

  it('records an inspection result and history entry for the assigned inspector', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValue({
      id: 12,
      status: 'EN_REVISION',
    });
    transactionMock.itseRequest.update.mockResolvedValue({
      id: 12,
      inspectionResult: InspectionResult.CONFORME,
    });
    transactionMock.itseRequestHistory.create.mockResolvedValue({});

    await service.recordInspectionResult(
      12,
      {
        result: InspectionResult.CONFORME,
        observation: '  Cumple con señalización y extintores.  ',
      },
      8,
      Role.INSPECTOR,
    );

    expect(transactionMock.itseRequest.update).toHaveBeenCalledWith({
      where: { id: 12 },
      data: {
        inspectionResult: InspectionResult.CONFORME,
        inspectionObservation: 'Cumple con señalización y extintores.',
        inspectionRespondedAt: expect.any(Date),
      },
    });
    expect(transactionMock.itseRequestHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        requestId: 12,
        actorId: 8,
        action: 'RESULTADO_INSPECCION_REGISTRADO',
      }),
    });
  });

  it('enforces role, assignment, and status when recording inspection results', async () => {
    await expect(
      service.recordInspectionResult(
        12,
        { result: InspectionResult.CONFORME, observation: 'Ok' },
        9,
        Role.FUNCIONARIO,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    prismaMock.itseRequest.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.recordInspectionResult(
        12,
        { result: InspectionResult.CONFORME, observation: 'Ok' },
        8,
        Role.INSPECTOR,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 12,
      status: 'PENDIENTE',
    });
    await expect(
      service.recordInspectionResult(
        12,
        { result: InspectionResult.CON_OBSERVACIONES, observation: 'Pendiente' },
        8,
        Role.INSPECTOR,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects presenting a request without an attached Annex 4 sworn declaration', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 21,
      status: 'PENDIENTE_PAGO',
      procedureCode: ItseProcedureCode.SIG_ITSE_B,
      applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
      establishmentFunctions: [EstablishmentFunction.COMERCIO],
      title: 'Local',
      description: 'Inspección',
      applicantName: 'Maria Example',
      applicantCondition: ApplicantCondition.PROPIETARIO,
      applicantAddress: 'Av. Prueba 123, Miraflores',
      applicantDocumentType: 'DNI',
      applicantDocumentNumber: '12345678',
      applicantEmail: 'maria@example.com',
      applicantPhone: '+51999111222',
      applicantPhoneCountry: 'PE',
      establishmentBusinessName: 'Comercio de prueba',
      establishmentAddress: 'Av. Example 123',
      establishmentDistrict: 'San Miguel',
      establishmentActivity: 'Venta de abarrotes',
      establishmentOpeningHours: 'Lunes a sábado, 08:00 a 20:00',
      establishmentArea: 85.75,
      establishmentFloorCount: 3,
      establishmentOperatingFloors: 'Sótano, 1, 2',
      establishmentRiskDeclaration: validRiskDeclaration,
      documents: [],
      payments: [{ id: 1, procedureCode: ItseProcedureCode.SIG_ITSE_B, amount: 104.7 }],
    });

    await expect(service.submitDraft(21, 5)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prismaMock.businessHoliday.findMany).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('sends a valid draft to POR_CLASIFICAR without starting deadline and classifies risk per Anexo 3', async () => {
    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({
        applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
        establishmentFunctions: [EstablishmentFunction.COMERCIO],
        title: 'Local',
        description: '',
        applicantName: 'Maria Example',
        applicantCondition: ApplicantCondition.PROPIETARIO,
        applicantAddress: 'Av. Prueba 123, Miraflores',
        applicantDocumentType: 'DNI',
        applicantDocumentNumber: '12345678',
        applicantEmail: 'maria@example.com',
        applicantPhone: '+51999111222',
        applicantPhoneCountry: 'PE',
        establishmentBusinessName: 'Comercio de prueba',
        establishmentAddress: 'Av. Example 123',
        establishmentDistrict: 'San Miguel',
        establishmentActivity: 'Venta de abarrotes',
        establishmentOpeningHours: 'Lunes a sábado, 08:00 a 20:00',
        establishmentArea: 85.75,
        establishmentFloorCount: 3,
        establishmentOperatingFloors: 'Sótano, 1, 2',
        establishmentRiskDeclaration: validRiskDeclaration,
      })
      .mockResolvedValueOnce({
        id: 21,
        procedureCode: null,
        riskLevel: null,
        riskCriterion: null,
        riskClassifiedAt: null,
        riskClassifiedBy: null,
        applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
        establishmentFunctions: [EstablishmentFunction.COMERCIO],
        title: 'Local',
        description: '',
        status: 'POR_CLASIFICAR',
        createdAt: new Date(),
        updatedAt: new Date(),
        startedAt: null,
        dueAt: null,
        inspectorId: null,
        user: { id: 5, name: 'Owner', email: 'owner@example.com' },
        inspector: null,
        payments: [],
        documents: [],
        history: [],
      });
    transactionMock.itseRequest.updateMany.mockResolvedValue({ count: 1 });
    transactionMock.itseRequestHistory.create.mockResolvedValue({});

    const queued = await service.requestClassification(21, 5);
    expect(queued.status).toBe('POR_CLASIFICAR');
    expect(queued.dueAt).toBeNull();

    // Funcionario classifies MEDIO -> PENDIENTE_PAGO + SIG_ITSE_M
    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({ id: 21, status: 'POR_CLASIFICAR' })
      .mockResolvedValueOnce({
        id: 21,
        procedureCode: ItseProcedureCode.SIG_ITSE_M,
        riskLevel: RiskLevel.MEDIO,
        riskCriterion: 'Comercio 7.1',
        riskClassifiedAt: new Date(),
        riskClassifiedBy: { id: 9, name: 'Func', email: 'func@example.com' },
        applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
        establishmentFunctions: [EstablishmentFunction.COMERCIO],
        title: 'Local',
        description: '',
        status: 'PENDIENTE_PAGO',
        createdAt: new Date(),
        updatedAt: new Date(),
        startedAt: null,
        dueAt: null,
        inspectorId: null,
        user: { id: 5, name: 'Owner', email: 'owner@example.com' },
        inspector: null,
        payments: [],
        documents: [],
        history: [],
      });
    transactionMock.itseRequest.update.mockResolvedValueOnce({ id: 21 });

    const classified = await service.classifyRisk(
      21,
      { riskLevel: RiskLevel.MEDIO, criterion: '  Comercio 7.1  ' },
      9,
      Role.FUNCIONARIO,
    );
    expect(classified.status).toBe('PENDIENTE_PAGO');
    expect(transactionMock.itseRequest.update).toHaveBeenCalledWith({
      where: { id: 21 },
      data: expect.objectContaining({
        riskLevel: RiskLevel.MEDIO,
        procedureCode: ItseProcedureCode.SIG_ITSE_M,
        status: 'PENDIENTE_PAGO',
      }),
    });

    // ALTO -> RECHAZADO motivado
    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({ id: 22, status: 'POR_CLASIFICAR' })
      .mockResolvedValueOnce({
        id: 22,
        procedureCode: null,
        riskLevel: RiskLevel.ALTO,
        riskCriterion: 'Más de 3 pisos',
        riskClassifiedAt: new Date(),
        riskClassifiedBy: { id: 9, name: 'Func', email: 'func@example.com' },
        applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
        establishmentFunctions: [EstablishmentFunction.COMERCIO],
        title: 'Local',
        description: '',
        status: 'RECHAZADO',
        createdAt: new Date(),
        updatedAt: new Date(),
        startedAt: null,
        dueAt: null,
        inspectorId: null,
        user: { id: 5, name: 'Owner', email: 'owner@example.com' },
        inspector: null,
        payments: [],
        documents: [],
        history: [],
      });
    transactionMock.itseRequest.update.mockResolvedValueOnce({ id: 22 });

    const rejectedHigh = await service.classifyRisk(
      22,
      { riskLevel: RiskLevel.ALTO, criterion: 'Más de 3 pisos' },
      9,
      Role.FUNCIONARIO,
    );
    expect(rejectedHigh.status).toBe('RECHAZADO');
  });

  it('registers simulated payment automatically in PENDIENTE_PAGO, handles duplicates, and supports idempotency', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValue({
      id: 21,
      status: 'PENDIENTE_PAGO',
      procedureCode: ItseProcedureCode.SIG_ITSE_B,
    });
    const createdPayment = {
      id: 30,
      receiptNumber: 'SIM-20261216-ABCD1234',
      amount: 104.7,
      procedureCode: ItseProcedureCode.SIG_ITSE_B,
      status: PaymentStatus.REGISTRADO,
      paymentDate: new Date('2026-12-16T00:00:00.000Z'),
      idempotencyKey: 'pay-key-1',
    };
    transactionMock.payment.create.mockResolvedValueOnce(createdPayment);
    transactionMock.itseRequestHistory.create.mockResolvedValue({});

    const registered = await service.registerPayment(
      21,
      {},
      5,
      Role.ADMINISTRADO,
      'pay-key-1',
    );
    expect(registered).toEqual(createdPayment);
    expect(transactionMock.payment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        receiptNumber: expect.stringMatching(/^SIM-\d{8}-[A-F0-9]{8}$/),
        amount: 104.7,
        procedureCode: ItseProcedureCode.SIG_ITSE_B,
        status: PaymentStatus.REGISTRADO,
        idempotencyKey: 'pay-key-1',
      }),
    });

    prismaMock.payment.findFirst.mockResolvedValueOnce(createdPayment);
    const retry = await service.registerPayment(
      21,
      {},
      5,
      Role.ADMINISTRADO,
      'pay-key-1',
    );
    expect(retry).toEqual(createdPayment);

    prismaMock.payment.findFirst.mockResolvedValueOnce(createdPayment);
    await expect(
      service.registerPayment(
        21,
        { receiptNumber: 'REC-999' },
        5,
        Role.ADMINISTRADO,
        'pay-key-1',
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);

    prismaMock.payment.findFirst.mockResolvedValueOnce({ id: 30 });
    await expect(
      service.registerPayment(
        21,
        { receiptNumber: 'REC-101' },
        5,
        Role.ADMINISTRADO,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    prismaMock.payment.findFirst.mockResolvedValue(null);
    transactionMock.payment.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: '5.22.0',
      }),
    );
    await expect(
      service.registerPayment(
        21,
        { receiptNumber: 'REC-DUP' },
        5,
        Role.ADMINISTRADO,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('annuls a payment in PENDIENTE_PAGO idempotently with reason', async () => {
    await expect(
      service.annulPayment(
        21,
        30,
        { reason: 'Error' },
        5,
        Role.ADMINISTRADO,
        '',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    prismaMock.itseRequest.findFirst.mockResolvedValue({
      id: 21,
      status: 'PENDIENTE_PAGO',
    });
    const active = {
      id: 30,
      receiptNumber: 'SIM-20261216-ABCD1234',
      status: PaymentStatus.REGISTRADO,
      annulmentIdempotencyKey: null,
      annulmentReason: null,
    };
    const annulled = {
      ...active,
      status: PaymentStatus.ANULADO,
      annulmentReason: 'Reintento de simulación',
      annulmentIdempotencyKey: 'annul-1',
    };
    prismaMock.payment.findFirst.mockResolvedValueOnce(active);
    transactionMock.payment.update.mockResolvedValueOnce(annulled);
    transactionMock.itseRequestHistory.create.mockResolvedValue({});

    const res = await service.annulPayment(
      21,
      30,
      { reason: '  Reintento de simulación  ' },
      5,
      Role.ADMINISTRADO,
      'annul-1',
    );
    expect(res.status).toBe(PaymentStatus.ANULADO);
    expect(transactionMock.itseRequestHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'PAGO_ANULADO' }),
    });

    prismaMock.payment.findFirst.mockResolvedValueOnce(annulled);
    await expect(
      service.annulPayment(
        21,
        30,
        { reason: 'Reintento de simulación' },
        5,
        Role.ADMINISTRADO,
        'annul-1',
      ),
    ).resolves.toEqual(annulled);

    prismaMock.payment.findFirst.mockResolvedValueOnce(annulled);
    await expect(
      service.annulPayment(
        21,
        30,
        { reason: 'Otro motivo' },
        5,
        Role.ADMINISTRADO,
        'annul-1',
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);

    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 21,
      status: 'PENDIENTE',
    });
    prismaMock.payment.findFirst.mockResolvedValueOnce(active);
    await expect(
      service.annulPayment(
        21,
        30,
        { reason: 'Tarde' },
        5,
        Role.ADMINISTRADO,
        'annul-2',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('denies the administrator access to expedientes', async () => {
    await expect(service.findAll(1, Role.ADMIN)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.findOne(12, 1, Role.ADMIN)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prismaMock.itseRequest.findMany).not.toHaveBeenCalled();
    expect(prismaMock.itseRequest.findFirst).not.toHaveBeenCalled();
  });

  it('rejects attaching sworn declaration while request is still a BORRADOR', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'sigitse-anexo4-'));
    const tempPdf = join(tempDir, 'anexo4.pdf');
    writeFileSync(tempPdf, '%PDF-1.4\n');
    try {
      prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
        id: 21,
        status: 'BORRADOR',
      });
      transactionMock.document.create.mockResolvedValueOnce({ id: 77 });
      transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

      await expect(
        service.attachSwornDeclaration(
          21,
          {
            filename: 'anexo4.pdf',
            originalname: 'anexo4.pdf',
            mimetype: 'application/pdf',
            size: 9,
            path: tempPdf,
          } as Express.Multer.File,
          5,
          Role.ADMINISTRADO,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(transactionMock.document.create).not.toHaveBeenCalled();
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('clears previous inspection fields when reassigning an inspector on an OBSERVADO request', async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: 9,
      name: 'Inspector Uno',
      role: Role.INSPECTOR,
    });
    prismaMock.itseRequest.findUnique.mockResolvedValueOnce({
      status: 'OBSERVADO',
    });
    transactionMock.itseRequest.update.mockResolvedValueOnce({
      id: 21,
      inspectorId: 9,
      status: 'EN_REVISION',
    });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    await service.assignInspector(21, { inspectorId: 9 }, Role.FUNCIONARIO, 2);

    expect(transactionMock.itseRequest.update).toHaveBeenCalledWith({
      where: { id: 21 },
      data: {
        inspectorId: 9,
        status: 'EN_REVISION',
        inspectionResult: null,
        inspectionObservation: null,
        inspectionRespondedAt: null,
        inspectionChecklist: Prisma.DbNull,
        inspectionCatalogDraft: Prisma.DbNull,
      },
    });
  });

  it('lists inspectors ordered by active EN_REVISION workload ascending then name', async () => {
    prismaMock.user.findMany.mockResolvedValueOnce([
      { id: 2, name: 'Ana', _count: { inspectorRequests: 3 } },
      { id: 3, name: 'Carlos', _count: { inspectorRequests: 1 } },
      { id: 4, name: 'Beto', _count: { inspectorRequests: 1 } },
    ]);

    const inspectors = await service.listInspectors();

    expect(prismaMock.user.findMany).toHaveBeenCalledWith({
      where: { role: Role.INSPECTOR },
      select: {
        id: true,
        name: true,
        _count: {
          select: {
            inspectorRequests: { where: { status: 'EN_REVISION' } },
          },
        },
      },
      orderBy: { name: 'asc' },
    });
    expect(inspectors).toEqual([
      { id: 4, name: 'Beto', activeAssignments: 1 },
      { id: 3, name: 'Carlos', activeAssignments: 1 },
      { id: 2, name: 'Ana', activeAssignments: 3 },
    ]);
  });

  it('validates and persists structured Anexo 6a checklist in recordInspectionResult', async () => {
    const invalidChecklist = INSPECTION_CATEGORY_CODES.map((code) => ({
      code,
      status:
        code === 'INSTALACIONES_ELECTRICAS'
          ? ('NO_CUMPLE' as const)
          : ('CUMPLE' as const),
      detail:
        code === 'INSTALACIONES_ELECTRICAS'
          ? 'Falta interruptor diferencial.'
          : '',
    }));

    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 12,
      status: 'EN_REVISION',
    });

    await expect(
      service.recordInspectionResult(
        12,
        {
          result: InspectionResult.CONFORME,
          observation: 'Todo ok',
          checklist: invalidChecklist,
        },
        8,
        Role.INSPECTOR,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 12,
      status: 'EN_REVISION',
    });
    transactionMock.itseRequest.update.mockResolvedValueOnce({ id: 12 });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    await service.recordInspectionResult(
      12,
      {
        result: InspectionResult.CON_OBSERVACIONES,
        observation: 'Corregir tablero eléctrico',
        checklist: invalidChecklist,
      },
      8,
      Role.INSPECTOR,
    );

    expect(transactionMock.itseRequest.update).toHaveBeenCalledWith({
      where: { id: 12 },
      data: expect.objectContaining({
        inspectionChecklist: expect.arrayContaining([
          expect.objectContaining({
            code: 'INSTALACIONES_ELECTRICAS',
            status: 'NO_CUMPLE',
            detail: 'Falta interruptor diferencial.',
          }),
        ]),
      }),
    });
  });

  it('persists reviewObservation and reviewCategories when observing or rejecting', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      status: 'EN_REVISION',
      inspectorId: 8,
      inspectionRespondedAt: new Date(),
    });
    transactionMock.itseRequest.update.mockResolvedValueOnce({
      id: 12,
      status: 'OBSERVADO',
    });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    await service.reviewRequest(
      12,
      {
        action: ReviewAction.OBSERVAR,
        observation: 'Instalar señalización y extintor vigente.',
        observationCategories: [
          'EVACUACION_SENALIZACION',
          'PROTECCION_INCENDIOS',
        ],
      },
      9,
      Role.FUNCIONARIO,
    );

    expect(transactionMock.itseRequest.update).toHaveBeenCalledWith({
      where: expect.anything(),
      data: {
        status: ReviewAction.OBSERVAR,
        reviewObservation: 'Instalar señalización y extintor vigente.',
        reviewCategories: ['EVACUACION_SENALIZACION', 'PROTECCION_INCENDIOS'],
      },
    });
    expect(transactionMock.itseRequestHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        description: expect.stringContaining('Medios de evacuación'),
      }),
    });
  });

  it('allows owning administrado to submit subsanation in OBSERVADO and enforces role/status/note', async () => {
    await expect(
      service.submitSubsanation(21, { note: 'Subsanado' }, 9, Role.FUNCIONARIO),
    ).rejects.toBeInstanceOf(ForbiddenException);

    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 21,
      status: 'PENDIENTE',
    });
    await expect(
      service.submitSubsanation(
        21,
        { note: 'Subsanado' },
        5,
        Role.ADMINISTRADO,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 21,
      status: 'OBSERVADO',
    });
    await expect(
      service.submitSubsanation(21, { note: '   ' }, 5, Role.ADMINISTRADO),
    ).rejects.toBeInstanceOf(BadRequestException);

    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({ id: 21, status: 'OBSERVADO' })
      .mockResolvedValueOnce({
        id: 21,
        procedureCode: ItseProcedureCode.SIG_ITSE_B,
        riskLevel: RiskLevel.BAJO,
        riskCriterion: 'Salud 1.1',
        riskClassifiedAt: new Date(),
        riskClassifiedBy: null,
        applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
        establishmentFunctions: [EstablishmentFunction.SALUD],
        title: 'Local',
        description: '',
        status: 'PENDIENTE',
        createdAt: new Date(),
        updatedAt: new Date(),
        startedAt: new Date(),
        dueAt: new Date(),
        inspectorId: 8,
        user: { id: 5, name: 'Owner', email: 'owner@example.com' },
        inspector: null,
        payments: [],
        documents: [],
        history: [],
        subsanationNote: 'Se instalaron luces de emergencia.',
        subsanationSubmittedAt: new Date(),
      });
    transactionMock.itseRequest.update.mockResolvedValueOnce({
      id: 21,
      status: 'PENDIENTE',
    });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    await service.submitSubsanation(
      21,
      { note: '  Se instalaron luces de emergencia.  ' },
      5,
      Role.ADMINISTRADO,
    );

    expect(transactionMock.itseRequest.update).toHaveBeenCalledWith({
      where: { id: 21 },
      data: {
        status: 'PENDIENTE',
        subsanationNote: 'Se instalaron luces de emergencia.',
        subsanationSubmittedAt: expect.any(Date),
        inspectionResult: null,
        inspectionObservation: null,
        inspectionRespondedAt: null,
        inspectionChecklist: Prisma.DbNull,
        inspectionCatalogDraft: Prisma.DbNull,
      },
    });
    expect(transactionMock.itseRequestHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        requestId: 21,
        actorId: 5,
        action: 'SUBSANACION_ENVIADA',
        fromStatus: 'OBSERVADO',
        toStatus: 'PENDIENTE',
      }),
    });
  });

  it('returns existing request without duplicating when submitDraft retries with the same Idempotency-Key', async () => {
    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({
        status: 'PENDIENTE',
        expedienteNumber: 'EXP-2026-000021',
        submittedAt: new Date('2026-12-17T05:00:00.000Z'),
        submissionIdempotencyKey: 'idem-submit-21',
      })
      .mockResolvedValueOnce({
        id: 21,
        expedienteNumber: 'EXP-2026-000021',
        submittedAt: new Date('2026-12-17T05:00:00.000Z'),
        procedureCode: ItseProcedureCode.SIG_ITSE_B,
        riskLevel: RiskLevel.BAJO,
        riskCriterion: 'Comercio',
        riskClassifiedAt: new Date(),
        riskClassifiedBy: null,
        applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
        establishmentFunctions: [EstablishmentFunction.COMERCIO],
        title: 'Local',
        description: 'Inspección',
        status: 'PENDIENTE',
        createdAt: new Date(),
        updatedAt: new Date(),
        startedAt: new Date(),
        dueAt: new Date(),
        inspectorId: null,
        user: { id: 5, name: 'Owner', email: 'owner@example.com' },
        inspector: null,
        payments: [],
        documents: [],
        history: [],
      });

    const result = await service.submitDraft(21, 5, 'idem-submit-21');

    expect(result.expedienteNumber).toBe('EXP-2026-000021');
    expect(result.hasCargo).toBe(true);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('rejects duplicate submitDraft when Idempotency-Key differs or is missing', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValue({
      status: 'PENDIENTE',
      expedienteNumber: 'EXP-2026-000021',
      submittedAt: new Date('2026-12-17T05:00:00.000Z'),
      submissionIdempotencyKey: 'idem-submit-21',
    });

    await expect(service.submitDraft(21, 5, 'other-key')).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(service.submitDraft(21, 5)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('generates cargo PDF for submitted requests and rejects non-submitted or unauthorized access', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.getCargoForDownload(21, 99, Role.ADMINISTRADO),
    ).rejects.toBeInstanceOf(NotFoundException);

    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({ id: 21 });
    prismaMock.itseRequest.findUnique.mockResolvedValueOnce({
      id: 21,
      status: 'PENDIENTE_PAGO',
      expedienteNumber: null,
      submittedAt: null,
      startedAt: null,
      dueAt: null,
      payments: [],
      documents: [],
      history: [],
      user: { id: 5, name: 'Owner', email: 'owner@example.com' },
      inspector: null,
      riskClassifiedBy: null,
    });
    await expect(
      service.getCargoForDownload(21, 5, Role.ADMINISTRADO),
    ).rejects.toBeInstanceOf(BadRequestException);

    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({ id: 21 });
    prismaMock.itseRequest.findUnique.mockResolvedValueOnce({
      id: 21,
      status: 'PENDIENTE',
      expedienteNumber: 'EXP-2026-000021',
      submittedAt: new Date('2026-12-17T05:00:00.000Z'),
      startedAt: new Date('2026-12-17T05:00:00.000Z'),
      dueAt: new Date('2026-12-30T00:00:00.000Z'),
      procedureCode: ItseProcedureCode.SIG_ITSE_B,
      riskLevel: RiskLevel.BAJO,
      riskCriterion: 'Comercio 7.1',
      applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
      establishmentFunctions: [EstablishmentFunction.COMERCIO],
      title: 'Bodega',
      description: 'Inspección ITSE posterior',
      applicantName: 'Maria Example',
      applicantCondition: ApplicantCondition.PROPIETARIO,
      applicantDocumentType: 'DNI',
      applicantDocumentNumber: '12345678',
      applicantAddress: 'Av. Prueba 123',
      applicantEmail: 'maria@example.com',
      applicantPhone: '+51999111222',
      establishmentBusinessName: 'Bodega SAC',
      establishmentRuc: '20123456789',
      establishmentAddress: 'Av. Prueba 123',
      establishmentReference: null,
      establishmentLocality: 'Lima',
      establishmentDistrict: 'San Miguel',
      establishmentActivity: 'Bodega',
      establishmentOpeningHours: '08:00 - 20:00',
      establishmentArea: 45,
      establishmentFloorCount: 1,
      establishmentOperatingFloors: '1',
      submittedSnapshot: null,
      payments: [
        {
          id: 1,
          receiptNumber: 'SIM-20261217-12345678',
          amount: 104.7,
          procedureCode: ItseProcedureCode.SIG_ITSE_B,
          status: PaymentStatus.REGISTRADO,
          paymentDate: new Date('2026-12-17T04:55:00.000Z'),
          annulledAt: null,
          annulmentReason: null,
          createdAt: new Date('2026-12-17T04:55:00.000Z'),
        },
      ],
      documents: [
        {
          id: 1,
          documentType: 'DECLARACION_JURADA',
          originalName: 'anexo4.pdf',
          mimeType: 'application/pdf',
          size: 50000,
          createdAt: new Date('2026-12-17T04:56:00.000Z'),
        },
      ],
      history: [],
      user: { id: 5, name: 'Owner', email: 'owner@example.com' },
      inspector: null,
      riskClassifiedBy: null,
    });

    const cargo = await service.getCargoForDownload(21, 5, Role.ADMINISTRADO);
    expect(cargo.filename).toBe('cargo-EXP-2026-000021.pdf');
    expect(cargo.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });
});
