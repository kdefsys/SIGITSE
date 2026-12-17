import { jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  EstablishmentFunction,
  ItseApplicationCase,
  ItseProcedureCode,
  RequestStatus,
  RiskLevel,
  Role,
  VisitStatus,
} from '@prisma/client';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { PrismaService } from '../prisma/prisma.service';
import { ItseInspectionService } from './itse-inspection.service';
import { ItseRequestHistoryObserver } from './observers/itse-request-history.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';

describe('ItseInspectionService (HU-019 / HU-020)', () => {
  let service: ItseInspectionService;
  const tempDirs: string[] = [];

  const transactionMock = {
    itseRequest: {
      update: jest.fn<() => Promise<unknown>>(),
    },
    inspectionVisit: {
      updateMany: jest.fn<() => Promise<unknown>>(),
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
      findFirst: jest.fn<() => Promise<unknown>>(),
    },
    inspectionPhoto: {
      findFirst: jest.fn<() => Promise<unknown>>(),
      delete: jest.fn<() => Promise<unknown>>(),
    },
    $transaction: jest.fn(
      async (
        callback: (transaction: typeof transactionMock) => Promise<unknown>,
      ) => callback(transactionMock),
    ),
  };

  const detailRecord = {
    id: 21,
    title: 'Local',
    description: 'Inspección',
    status: RequestStatus.EN_REVISION,
    createdAt: new Date(),
    updatedAt: new Date(),
    startedAt: new Date(),
    dueAt: new Date(),
    expedienteNumber: 'EXP-2026-000021',
    submittedAt: new Date(),
    procedureCode: ItseProcedureCode.SIG_ITSE_B,
    riskLevel: RiskLevel.BAJO,
    riskCriterion: 'Comercio',
    riskClassifiedAt: new Date(),
    riskClassifiedBy: null,
    applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
    establishmentFunctions: [EstablishmentFunction.COMERCIO],
    inspectorId: 8,
    user: { id: 5, name: 'Owner', email: 'owner@example.com' },
    inspector: { id: 8, name: 'Inspector', email: 'inspector@example.com' },
    payments: [],
    documents: [],
    visits: [],
    inspectionPhotos: [],
    history: [],
    documentRequirement: null,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ItseInspectionService,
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

    service = module.get<ItseInspectionService>(ItseInspectionService);
  });

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) rmSync(dir, { recursive: true, force: true });
    }
  });

  it('saves partial catalog draft and transitions scheduled visit to INICIADA', async () => {
    await expect(
      service.saveDraft(21, { catalogInspection: {} }, 9, Role.FUNCIONARIO),
    ).rejects.toBeInstanceOf(ForbiddenException);

    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({
        id: 21,
        status: RequestStatus.EN_REVISION,
        inspectionRespondedAt: null,
      })
      .mockResolvedValueOnce({
        ...detailRecord,
        inspectionCatalogDraft: { catalogVersion: 'CAT-ITSE-POST-2018', items: [] },
      });
    transactionMock.itseRequest.update.mockResolvedValueOnce({ id: 21 });
    transactionMock.inspectionVisit.updateMany.mockResolvedValueOnce({ count: 1 });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    const updated = await service.saveDraft(
      21,
      {
        catalogInspection: {
          preChecks: {
            riskMatchesEstablishment: true,
            establishmentImplemented: true,
          },
          items: [{ code: 'K01', status: 'CUMPLE', detail: null }],
        },
      },
      8,
      Role.INSPECTOR,
    );

    expect(updated.expedienteNumber).toBe('EXP-2026-000021');
    expect(transactionMock.inspectionVisit.updateMany).toHaveBeenCalledWith({
      where: {
        itseRequestId: 21,
        inspectorId: 8,
        status: VisitStatus.PROGRAMADA,
      },
      data: { status: VisitStatus.INICIADA },
    });
    expect(transactionMock.itseRequestHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'VISITA_INICIADA' }),
    });
  });

  it('uploads valid PNG photo linked to K01 and deletes unlinked file on invalid itemCode', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sigitse-insp-'));
    tempDirs.push(dir);
    const badPath = join(dir, 'bad.png');
    writeFileSync(badPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 21,
      status: RequestStatus.EN_REVISION,
      inspectionRespondedAt: null,
      _count: { inspectionPhotos: 0 },
      visits: [],
    });

    await expect(
      service.uploadPhoto(
        21,
        {
          fieldname: 'file',
          originalname: 'bad.png',
          encoding: '7bit',
          mimetype: 'image/png',
          destination: dir,
          filename: 'bad.png',
          path: badPath,
          size: 8,
        } as Express.Multer.File,
        { caption: 'Foto', itemCode: 'K99' },
        8,
        Role.INSPECTOR,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(existsSync(badPath)).toBe(false);

    const goodPath = join(dir, 'good.png');
    writeFileSync(goodPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 21,
      status: RequestStatus.EN_REVISION,
      inspectionRespondedAt: null,
      _count: { inspectionPhotos: 0 },
      visits: [{ id: 50, status: VisitStatus.PROGRAMADA }],
    });
    transactionMock.inspectionVisit.update.mockResolvedValueOnce({ id: 50 });
    transactionMock.inspectionPhoto.create.mockResolvedValueOnce({
      id: 1,
      visitId: 50,
      itemCode: 'K01',
      caption: 'Pasadizo menor a 1.20 m',
      originalName: 'good.png',
      mimeType: 'image/png',
      size: 8,
      createdAt: new Date(),
      uploadedBy: { id: 8, name: 'Inspector', email: 'inspector@example.com' },
    });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    const created = await service.uploadPhoto(
      21,
      {
        fieldname: 'file',
        originalname: 'good.png',
        encoding: '7bit',
        mimetype: 'image/png',
        destination: dir,
        filename: 'good.png',
        path: goodPath,
        size: 8,
      } as Express.Multer.File,
      { caption: 'Pasadizo menor a 1.20 m', itemCode: 'K01' },
      8,
      Role.INSPECTOR,
    );

    expect(created.itemCode).toBe('K01');
    expect(transactionMock.inspectionVisit.update).toHaveBeenCalledWith({
      where: { id: 50 },
      data: { status: VisitStatus.INICIADA },
    });
    expect(transactionMock.itseRequestHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'EVIDENCIA_FOTOGRAFICA_ADJUNTADA' }),
    });
  });

  it('prevents deleting photos after visit is finalized and enforces anti-IDOR on photo download', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 21,
      status: RequestStatus.EN_REVISION,
      inspectionRespondedAt: new Date(),
    });

    await expect(
      service.deletePhoto(21, 1, 8, Role.INSPECTOR),
    ).rejects.toBeInstanceOf(ConflictException);

    prismaMock.itseRequest.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.findPhotoForDownload(21, 1, 99, Role.ADMINISTRADO),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
