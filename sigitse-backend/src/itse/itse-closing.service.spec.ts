import { jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ConclusionRoute,
  InspectionResult,
  RequestStatus,
  RiskLevel,
  Role,
  VisitStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ItseClosingService } from './itse-closing.service';
import { ItseRequestHistoryObserver } from './observers/itse-request-history.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';

describe('ItseClosingService (HU-027 / HU-028)', () => {
  let service: ItseClosingService;

  const transactionMock = {
    technicalReport: { create: jest.fn<(args: unknown) => Promise<unknown>>() },
    conclusionDocument: {
      findUnique: jest.fn<() => Promise<unknown>>(),
      create: jest.fn<() => Promise<unknown>>(),
    },
    itseCertificate: { create: jest.fn<() => Promise<unknown>>() },
    itseRequest: { findUnique: jest.fn<() => Promise<unknown>>() },
    user: { findUnique: jest.fn<() => Promise<unknown>>() },
    businessHoliday: { findMany: jest.fn<() => Promise<unknown>>() },
    itseRequestHistory: { create: jest.fn<() => Promise<unknown>>() },
  };

  const prismaMock = {
    itseRequest: { findFirst: jest.fn<() => Promise<unknown>>() },
    user: { findUnique: jest.fn<() => Promise<unknown>>() },
    inspectionSyncOperation: {
      count: jest.fn<() => Promise<number>>().mockResolvedValue(0),
    },
    $transaction: jest.fn(async (cb: (tx: typeof transactionMock) => Promise<unknown>) =>
      cb(transactionMock),
    ),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ItseClosingService,
        { provide: PrismaService, useValue: prismaMock },
        {
          provide: ItseRequestStatusSubject,
          useFactory: () => new ItseRequestStatusSubject([new ItseRequestHistoryObserver()]),
        },
      ],
    }).compile();

    service = module.get<ItseClosingService>(ItseClosingService);
  });

  const buildDetailStub = (id: number) => ({
    id,
    title: 'Local',
    description: 'Desc',
    status: RequestStatus.EN_REVISION,
    createdAt: new Date(),
    updatedAt: new Date(),
    startedAt: new Date(),
    dueAt: null,
    expedienteNumber: 'EXP-2026-000010',
    submittedAt: new Date(),
    procedureCode: null,
    riskLevel: RiskLevel.BAJO,
    riskCriterion: null,
    riskClassifiedAt: null,
    riskClassifiedBy: null,
    applicationCase: null,
    establishmentFunctions: [],
    applicantName: 'Ana',
    applicantCondition: null,
    applicantAddress: null,
    applicantDocumentType: 'DNI',
    applicantDocumentNumber: '44556677',
    applicantEmail: null,
    applicantPhone: null,
    applicantPhoneCountry: null,
    establishmentBusinessName: 'Bodega',
    establishmentRuc: null,
    establishmentAddress: 'Av. 1',
    establishmentReference: null,
    establishmentLocality: null,
    establishmentDistrict: 'San Miguel',
    establishmentActivity: 'Comercio',
    establishmentOpeningHours: null,
    establishmentArea: 50,
    establishmentFloorCount: 1,
    establishmentOperatingFloors: null,
    establishmentRiskDeclaration: null,
    inspectionResult: InspectionResult.CONFORME,
    inspectionObservation: 'Todo ok',
    inspectionRespondedAt: new Date('2026-12-17T11:00:00.000Z'),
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
    visits: [],
    inspectorId: 3,
    user: { id: 5, name: 'Ana', email: 'ana@example.com' },
    inspector: { id: 3, name: 'Inspector', email: 'insp@example.com' },
    payments: [],
    documents: [],
    history: [],
  });

  it('forbids ADMINISTRADO from generating technical report', async () => {
    await expect(
      service.generateTechnicalReport(10, 5, Role.ADMINISTRADO),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects technical report generation when an active visit is not finalized', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 10,
      inspectionRespondedAt: new Date(),
      inspectionResult: InspectionResult.CONFORME,
      visits: [{ id: 1, status: VisitStatus.INICIADA }],
      inspectionPhotos: [],
      technicalReports: [],
      user: { id: 5, name: 'Ana', email: 'a@e.com' },
      inspector: { id: 3, name: 'Insp', email: 'i@e.com' },
    });

    await expect(
      service.generateTechnicalReport(10, 3, Role.INSPECTOR),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('is idempotent when content hash matches the latest technical report version', async () => {
    const respondedAt = new Date('2026-12-17T11:00:00.000Z');
    const baseRecord = {
      id: 10,
      expedienteNumber: 'EXP-2026-000010',
      inspectionRespondedAt: respondedAt,
      inspectionResult: InspectionResult.CONFORME,
      inspectionObservation: 'Todo conforme',
      inspectionChecklist: null,
      inspectionCatalogDraft: null,
      riskLevel: RiskLevel.BAJO,
      establishmentBusinessName: 'Bodega',
      establishmentAddress: 'Av. 1',
      establishmentDistrict: 'San Miguel',
      establishmentActivity: 'Comercio',
      establishmentArea: 50,
      establishmentFloorCount: 1,
      applicantName: 'Ana',
      applicantDocumentType: 'DNI',
      applicantDocumentNumber: '44556677',
      visits: [{ id: 1, status: VisitStatus.FINALIZADA }],
      inspectionPhotos: [],
      technicalReports: [],
      user: { id: 5, name: 'Ana', email: 'ana@example.com' },
      inspector: { id: 3, name: 'Inspector', email: 'insp@example.com' },
    };

    prismaMock.itseRequest.findFirst.mockResolvedValueOnce(baseRecord);
    prismaMock.user.findUnique.mockResolvedValueOnce({ name: 'Inspector' });
    transactionMock.technicalReport.create.mockImplementationOnce(async () => ({}));
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce(buildDetailStub(10));

    await service.generateTechnicalReport(10, 3, Role.INSPECTOR);
    const createdArgs = transactionMock.technicalReport.create.mock.calls[0]?.[0] as unknown as {
      data: { sha256: string; reportNumber: string; version: number };
    };
    expect(createdArgs.data.version).toBe(1);

    // Second call with identical state -> no new version created
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      ...baseRecord,
      technicalReports: [
        {
          id: 99,
          version: 1,
          sha256: createdArgs.data.sha256,
          reportNumber: createdArgs.data.reportNumber,
        },
      ],
    });
    prismaMock.user.findUnique.mockResolvedValueOnce({ name: 'Inspector' });
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce(buildDetailStub(10));

    await service.generateTechnicalReport(10, 3, Role.INSPECTOR);
    expect(transactionMock.technicalReport.create).toHaveBeenCalledTimes(1);
  });

  it('emits ConclusionDocument and Certificate on favorable outcome, and skips Certificate on unfavorable outcome', async () => {
    transactionMock.conclusionDocument.findUnique.mockResolvedValue(null);
    transactionMock.itseRequest.findUnique.mockResolvedValue({
      id: 10,
      expedienteNumber: 'EXP-2026-000010',
      riskLevel: RiskLevel.BAJO,
      applicantName: 'Ana',
      applicantDocumentType: 'DNI',
      applicantDocumentNumber: '44556677',
      establishmentBusinessName: 'Bodega',
      establishmentAddress: 'Av. 1',
      establishmentDistrict: 'San Miguel',
      establishmentActivity: 'Comercio',
      establishmentArea: 50,
      establishmentFloorCount: 1,
      user: { name: 'Ana' },
    });
    transactionMock.user.findUnique.mockResolvedValue({ name: 'Funcionario' });
    transactionMock.conclusionDocument.create.mockResolvedValue({ id: 50 });
    transactionMock.businessHoliday.findMany.mockResolvedValue([]);
    transactionMock.itseCertificate.create.mockResolvedValue({ id: 80 });
    transactionMock.itseRequestHistory.create.mockResolvedValue({});

    await service.emitConclusionAndCertificateInTx(transactionMock as never, {
      requestId: 10,
      actorId: 2,
      route: ConclusionRoute.ORDINARIO_FAVORABLE,
      outcome: RequestStatus.APROBADO,
      motivation: 'Cumple todas las condiciones.',
      technicalReportId: 12,
      technicalReportNumber: 'INF-ITSE-2026-000010-V1',
      technicalReportVersion: 1,
      technicalResult: InspectionResult.CONFORME,
    });

    expect(transactionMock.conclusionDocument.create).toHaveBeenCalledTimes(1);
    expect(transactionMock.itseCertificate.create).toHaveBeenCalledTimes(1);

    jest.clearAllMocks();
    transactionMock.conclusionDocument.findUnique.mockResolvedValue(null);
    transactionMock.itseRequest.findUnique.mockResolvedValue({
      id: 11,
      expedienteNumber: 'EXP-2026-000011',
      riskLevel: RiskLevel.ALTO,
      applicantName: 'Luis',
      applicantDocumentType: 'DNI',
      applicantDocumentNumber: '11223344',
      establishmentBusinessName: 'Taller',
      establishmentAddress: 'Av. 2',
      establishmentDistrict: 'San Miguel',
      establishmentActivity: 'Industria',
      establishmentArea: 200,
      establishmentFloorCount: 2,
      user: { name: 'Luis' },
    });
    transactionMock.user.findUnique.mockResolvedValue({ name: 'Funcionario' });
    transactionMock.conclusionDocument.create.mockResolvedValue({ id: 51 });
    transactionMock.itseRequestHistory.create.mockResolvedValue({});

    await service.emitConclusionAndCertificateInTx(transactionMock as never, {
      requestId: 11,
      actorId: 2,
      route: ConclusionRoute.CIERRE_RIESGO_FUERA_ALCANCE,
      outcome: RequestStatus.RECHAZADO,
      motivation: 'Riesgo Alto corresponde a ITSE previa.',
    });

    expect(transactionMock.conclusionDocument.create).toHaveBeenCalledTimes(1);
    expect(transactionMock.itseCertificate.create).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when downloading certificate for non-approved request', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 11,
      status: RequestStatus.RECHAZADO,
      certificate: null,
    });

    await expect(
      service.downloadCertificatePdf(11, 5, Role.ADMINISTRADO),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects technical report generation with ConflictException when pending sync conflicts exist', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 10,
      inspectionRespondedAt: new Date(),
      inspectionResult: InspectionResult.CONFORME,
      visits: [{ id: 1, status: VisitStatus.FINALIZADA }],
      inspectionPhotos: [],
      technicalReports: [],
      user: { id: 5, name: 'Ana', email: 'a@e.com' },
      inspector: { id: 3, name: 'Insp', email: 'i@e.com' },
    });
    prismaMock.inspectionSyncOperation.count.mockResolvedValueOnce(1);

    await expect(
      service.generateTechnicalReport(10, 3, Role.INSPECTOR),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
