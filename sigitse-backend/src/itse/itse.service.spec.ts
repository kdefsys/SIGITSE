import { jest } from '@jest/globals';
import { Test, TestingModule } from '@nestjs/testing';
import { ItseService } from './itse.service';
import { ReviewAction } from './dto/review-itse.dto';
import { InspectionResult } from './dto/record-inspection-result.dto';
import { PrismaService } from '../prisma/prisma.service';
import {
  ApplicantCondition,
  DocumentType,
  EstablishmentFunction,
  ItseApplicationCase,
  ItseProcedureCode,
  PaymentStatus,
  Prisma,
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
    user: { findUnique: jest.fn<() => Promise<unknown>>() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.businessHoliday.findMany.mockReset();
    prismaMock.businessHoliday.findMany.mockResolvedValue([]);
    prismaMock.user.findUnique.mockReset();
    prismaMock.user.findUnique.mockResolvedValue(validApplicantProfile);
    prismaMock.payment.findFirst.mockReset();
    prismaMock.payment.findFirst.mockResolvedValue(null);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ItseService,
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

  it('creates a request using the authenticated user ID', async () => {
    const dto = {
      applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
      establishmentFunctions: [EstablishmentFunction.COMERCIO],
      title: 'Request',
      description: 'Details',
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
    };
    transactionMock.itseRequest.create.mockResolvedValue({
      id: 12,
      ...dto,
      userId: 5,
      status: 'PENDIENTE',
    });
    transactionMock.itseRequestHistory.create.mockResolvedValue({});

    await service.create(dto, 5);

    expect(transactionMock.itseRequest.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        ...dto,
        userId: 5,
        dueAt: expect.any(Date),
      }),
    });
    expect(transactionMock.itseRequestHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        requestId: 12,
        actorId: 5,
        action: 'SOLICITUD_RECIBIDA',
        toStatus: 'PENDIENTE',
      }),
    });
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

  it('does not allow presenting a draft without required information', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValue({
      id: 21,
      title: '   ',
      description: 'Descripción',
    });

    await expect(service.submitDraft(21, 5)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prismaMock.businessHoliday.findMany).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('requires a valid applicant email before presenting a draft', async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({
      ...validApplicantProfile,
      email: 'not-an-email',
    });
    prismaMock.itseRequest.findFirst.mockResolvedValue({
      id: 21,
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
    });

    await expect(service.submitDraft(21, 5)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prismaMock.businessHoliday.findMany).not.toHaveBeenCalled();
  });

  it('starts the nine-business-day deadline only when presenting a draft', async () => {
    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({
        id: 21,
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
        documents: [{ id: 1 }],
        payments: [
          {
            id: 1,
            procedureCode: ItseProcedureCode.SIG_ITSE_B,
            amount: 104.7,
          },
        ],
      })
      .mockResolvedValueOnce({
        id: 21,
        procedureCode: ItseProcedureCode.SIG_ITSE_B,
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

    await service.submitDraft(21, 5);

    expect(transactionMock.itseRequest.updateMany).toHaveBeenCalledWith({
      where: { id: 21, userId: 5, status: 'BORRADOR' },
      data: expect.objectContaining({
        status: 'PENDIENTE',
        startedAt: expect.any(Date),
        dueAt: expect.any(Date),
      }),
    });
    expect(transactionMock.itseRequestHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        fromStatus: 'BORRADOR',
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

  it('allows approving once the assigned inspector recorded a result', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValue({
      status: 'EN_REVISION',
      inspectorId: 8,
      inspectionRespondedAt: new Date(),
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
        data: { status: ReviewAction.APROBAR },
      }),
    );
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

  it('rejects presenting a draft without an attached Annex 4 sworn declaration', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 21,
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
    });

    await expect(service.submitDraft(21, 5)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prismaMock.businessHoliday.findMany).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('attaches a validated Annex 4 sworn declaration only to an owner draft', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'sigitse-dj-'));
    const filePath = join(tempDir, 'dj.pdf');
    writeFileSync(filePath, '%PDF-1.4\n');
    const file = {
      fieldname: 'file',
      originalname: 'anexo4-firmado.pdf',
      encoding: '7bit',
      mimetype: 'application/pdf',
      size: 9,
      destination: tempDir,
      filename: 'dj.pdf',
      path: filePath,
      buffer: Buffer.alloc(0),
      stream: undefined as never,
    };

    try {
      prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
        id: 21,
        status: 'BORRADOR',
      });
      transactionMock.document.create.mockResolvedValue({
        id: 99,
        documentType: DocumentType.DECLARACION_JURADA,
        originalName: 'anexo4-firmado.pdf',
        mimeType: 'application/pdf',
        size: 9,
        createdAt: new Date(),
      });
      transactionMock.itseRequestHistory.create.mockResolvedValue({});

      const created = await service.attachSwornDeclaration(
        21,
        file,
        5,
        Role.ADMINISTRADO,
      );

      expect(created.documentType).toBe(DocumentType.DECLARACION_JURADA);
      expect(transactionMock.itseRequestHistory.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          requestId: 21,
          actorId: 5,
          action: 'DECLARACION_JURADA_ADJUNTADA',
        }),
      });

      prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
        id: 21,
        status: 'PENDIENTE',
      });
      await expect(
        service.attachSwornDeclaration(21, file, 5, Role.ADMINISTRADO),
      ).rejects.toBeInstanceOf(BadRequestException);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('registers simulated payment with server fee, handles duplicates, and supports idempotency', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValue({
      id: 21,
      status: 'BORRADOR',
      procedureCode: ItseProcedureCode.SIG_ITSE_B,
    });
    const createdPayment = {
      id: 30,
      receiptNumber: 'REC-100',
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
      { receiptNumber: 'REC-100', paymentDate: '2026-12-16' },
      5,
      Role.ADMINISTRADO,
      'pay-key-1',
    );
    expect(registered).toEqual(createdPayment);
    expect(transactionMock.payment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        amount: 104.7,
        procedureCode: ItseProcedureCode.SIG_ITSE_B,
        status: PaymentStatus.REGISTRADO,
        idempotencyKey: 'pay-key-1',
      }),
    });

    prismaMock.payment.findFirst.mockResolvedValueOnce(createdPayment);
    const retry = await service.registerPayment(
      21,
      { receiptNumber: 'REC-100', paymentDate: '2026-12-16' },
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

  it('annuls a draft payment idempotently with reason and rejects changing procedure while paid', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      procedureCode: ItseProcedureCode.SIG_ITSE_B,
      payments: [{ id: 30 }],
    });
    await expect(
      service.updateDraft(21, 5, { procedureCode: ItseProcedureCode.SIG_ITSE_M }),
    ).rejects.toBeInstanceOf(ConflictException);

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
      status: 'BORRADOR',
    });
    const active = {
      id: 30,
      receiptNumber: 'REC-100',
      status: PaymentStatus.REGISTRADO,
      annulmentIdempotencyKey: null,
      annulmentReason: null,
    };
    const annulled = {
      ...active,
      status: PaymentStatus.ANULADO,
      annulmentReason: 'Cambio de riesgo',
      annulmentIdempotencyKey: 'annul-1',
    };
    prismaMock.payment.findFirst.mockResolvedValueOnce(active);
    transactionMock.payment.update.mockResolvedValueOnce(annulled);
    transactionMock.itseRequestHistory.create.mockResolvedValue({});

    const res = await service.annulPayment(
      21,
      30,
      { reason: '  Cambio de riesgo  ' },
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
        { reason: 'Cambio de riesgo' },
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
});
