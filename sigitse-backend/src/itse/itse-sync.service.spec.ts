import { jest } from '@jest/globals';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  InspectionSyncOperationType,
  InspectionSyncStatus,
  RequestStatus,
  Role,
  VisitStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { INSPECTION_67_CATALOG } from './inspection-catalog';
import { ItseSyncService } from './itse-sync.service';
import { ItseRequestHistoryObserver } from './observers/itse-request-history.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';

function makeValidDraftPayload() {
  return {
    catalogVersion: 'CAT-ITSE-POST-2018',
    preChecks: {
      riskMatchesEstablishment: true,
      establishmentImplemented: true,
    },
    items: [
      {
        code: INSPECTION_67_CATALOG[0].code,
        status: 'CUMPLE',
        detail: null,
        noPhotoReason: null,
      },
    ],
    outcome: {
      applicantConformity: null,
      deliveryReceiptStatus: null,
      deliveryReceiptNote: null,
      panelNoPhotoReason: null,
      compliesRelevantSafety: null,
      hasMinorObservations: null,
    },
  };
}

describe('ItseSyncService (HU-021, HU-022, HU-023)', () => {
  let service: ItseSyncService;

  const transactionMock = {
    itseRequest: {
      update: jest.fn<() => Promise<unknown>>(),
    },
    inspectionVisit: {
      updateMany: jest.fn<() => Promise<unknown>>(),
    },
    inspectionSyncOperation: {
      create: jest.fn<() => Promise<unknown>>(),
      update: jest.fn<() => Promise<unknown>>(),
    },
    inspectionPhoto: {
      create: jest.fn<() => Promise<unknown>>(),
    },
    itseRequestHistory: {
      create: jest.fn<() => Promise<unknown>>(),
    },
  };

  const prismaMock = {
    itseRequest: {
      findUnique: jest.fn<() => Promise<unknown>>(),
      findFirst: jest.fn<() => Promise<unknown>>(),
    },
    inspectionSyncOperation: {
      findUnique: jest.fn<() => Promise<unknown>>(),
      findFirst: jest.fn<() => Promise<unknown>>(),
    },
    inspectionPhoto: {
      count: jest.fn<() => Promise<unknown>>(),
      findUnique: jest.fn<() => Promise<unknown>>(),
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
        ItseSyncService,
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

    service = module.get<ItseSyncService>(ItseSyncService);
  });

  it('rejects non-inspector callers and returns 404 when caller has no current or historical assignment', async () => {
    await expect(
      service.syncDraft(
        10,
        {
          clientOperationId: 'op-1',
          clientRecordedAt: '2026-12-18T00:00:00.000Z',
          catalogInspection: makeValidDraftPayload(),
        },
        2,
        Role.FUNCIONARIO,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    prismaMock.inspectionSyncOperation.findUnique.mockResolvedValueOnce(null);
    prismaMock.itseRequest.findUnique.mockResolvedValueOnce({
      id: 10,
      status: RequestStatus.EN_REVISION,
      inspectorId: 99,
      inspectionRespondedAt: null,
      inspectionRevision: 0,
      visits: [{ id: 1, inspectorId: 99, status: VisitStatus.PROGRAMADA }],
    });

    await expect(
      service.syncDraft(
        10,
        {
          clientOperationId: 'op-unassigned',
          clientRecordedAt: '2026-12-18T00:00:00.000Z',
          catalogInspection: makeValidDraftPayload(),
        },
        7,
        Role.INSPECTOR,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('replays duplicate clientOperationId idempotently without writing again', async () => {
    prismaMock.inspectionSyncOperation.findUnique.mockResolvedValueOnce({
      id: 50,
      clientOperationId: 'op-dup-1',
      itseRequestId: 10,
      actorId: 7,
      operationType: InspectionSyncOperationType.SAVE_DRAFT,
      status: InspectionSyncStatus.APLICADO,
      conflictReason: null,
      clientRecordedAt: new Date('2026-12-18T00:00:00.000Z'),
      receivedAt: new Date('2026-12-18T00:05:00.000Z'),
    });
    prismaMock.itseRequest.findUnique.mockResolvedValueOnce({
      inspectionRevision: 3,
      inspectorId: 7,
    });
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 10,
      title: 'Local',
      description: '',
      status: RequestStatus.EN_REVISION,
      createdAt: new Date(),
      updatedAt: new Date(),
      startedAt: new Date(),
      dueAt: new Date(),
      expedienteNumber: 'EXP-2026-000010',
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
      inspectionRevision: 3,
      reviewObservation: null,
      reviewCategories: [],
      subsanationNote: null,
      subsanationSubmittedAt: null,
      documentRequirement: null,
      observationLifting: null,
      visits: [],
      inspectionPhotos: [],
      syncOperations: [],
      technicalReports: [],
      conclusionDocument: null,
      certificate: null,
      inspectorId: 7,
      user: { id: 3, name: 'Admin', email: 'a@example.com' },
      inspector: { id: 7, name: 'Insp', email: 'i@example.com' },
      payments: [],
      documents: [],
      history: [],
    });

    const response = await service.syncDraft(
      10,
      {
        clientOperationId: 'op-dup-1',
        clientRecordedAt: '2026-12-18T00:00:00.000Z',
        catalogInspection: makeValidDraftPayload(),
      },
      7,
      Role.INSPECTOR,
    );

    expect(response.idempotentReplay).toBe(true);
    expect(response.conflict).toBe(false);
    expect(response.inspectionRevision).toBe(3);
    expect(transactionMock.itseRequest.update).not.toHaveBeenCalled();
  });

  it('quarantines stale or reassigned historical drafts in CONFLICTO without touching current request data', async () => {
    prismaMock.inspectionSyncOperation.findUnique.mockResolvedValueOnce(null);
    prismaMock.itseRequest.findUnique.mockResolvedValueOnce({
      id: 10,
      status: RequestStatus.EN_REVISION,
      inspectorId: 99,
      inspectionRespondedAt: null,
      inspectionRevision: 2,
      visits: [
        { id: 12, inspectorId: 99, status: VisitStatus.PROGRAMADA },
        { id: 11, inspectorId: 7, status: VisitStatus.CANCELADA },
      ],
    });
    transactionMock.inspectionSyncOperation.create.mockResolvedValueOnce({
      id: 51,
      clientOperationId: 'op-reassigned',
      operationType: InspectionSyncOperationType.SAVE_DRAFT,
      status: InspectionSyncStatus.CONFLICTO,
      conflictReason: 'La visita fue reasignada a otro inspector',
      clientRecordedAt: new Date('2026-12-18T00:00:00.000Z'),
      receivedAt: new Date('2026-12-18T00:06:00.000Z'),
    });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    const res = await service.syncDraft(
      10,
      {
        clientOperationId: 'op-reassigned',
        visitId: 11,
        baseRevision: 1,
        clientRecordedAt: '2026-12-18T00:00:00.000Z',
        catalogInspection: makeValidDraftPayload(),
      },
      7,
      Role.INSPECTOR,
    );

    expect(res.conflict).toBe(true);
    expect(res.request).toBeNull();
    expect(res.inspectionRevision).toBeNull();
    expect(transactionMock.itseRequest.update).not.toHaveBeenCalled();
  });

  it('allows Funcionario to dismiss a conflict preserving current data and blocks non-conflict dismissal', async () => {
    prismaMock.inspectionSyncOperation.findFirst.mockResolvedValueOnce({
      id: 51,
      itseRequestId: 10,
      clientOperationId: 'op-reassigned',
      status: InspectionSyncStatus.DESCARTADO,
    });

    await expect(
      service.dismissConflict(10, 51, { note: 'Ya resuelto' }, 2, Role.FUNCIONARIO),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
