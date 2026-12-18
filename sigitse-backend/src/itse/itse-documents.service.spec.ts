import { jest } from '@jest/globals';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DocumentType, RequestStatus, Role } from '@prisma/client';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { FileStorageService } from '../storage/file-storage.service';
import { ItseDocumentsService } from './itse-documents.service';
import { ItseRequestHistoryObserver } from './observers/itse-request-history.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';

function makeTempPdf(dir: string, name = 'doc.pdf'): Express.Multer.File {
  const filePath = join(dir, name);
  writeFileSync(filePath, Buffer.from('%PDF-1.4\n%test\n'));
  return {
    fieldname: 'file',
    originalname: name,
    encoding: '7bit',
    mimetype: 'application/pdf',
    size: 16,
    destination: dir,
    filename: name,
    path: filePath,
  } as Express.Multer.File;
}

describe('ItseDocumentsService', () => {
  let service: ItseDocumentsService;

  const transactionMock = {
    document: {
      create: jest.fn<() => Promise<unknown>>(),
    },
    itseRequestHistory: {
      create: jest.fn<() => Promise<unknown>>(),
    },
  };

  const prismaMock = {
    itseRequest: {
      findFirst: jest.fn<() => Promise<unknown>>(),
      findUnique: jest.fn<() => Promise<unknown>>(),
    },
    document: {
      findFirst: jest.fn<() => Promise<unknown>>(),
    },
    $transaction: jest.fn(
      async (callback: (tx: typeof transactionMock) => Promise<unknown>) =>
        callback(transactionMock),
    ),
  };

  const storageMock = {
    persistUploadedFile: jest.fn<(file: Express.Multer.File) => Promise<string>>(),
    deleteStoredFile: jest.fn<(path?: string | null) => Promise<void>>(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ItseDocumentsService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: FileStorageService, useValue: storageMock },
        ItseRequestHistoryObserver,
        {
          provide: ItseRequestStatusSubject,
          useFactory: (observer: ItseRequestHistoryObserver) =>
            new ItseRequestStatusSubject([observer]),
          inject: [ItseRequestHistoryObserver],
        },
      ],
    }).compile();

    service = module.get<ItseDocumentsService>(ItseDocumentsService);
  });

  it('lists reference formats and resolves downloadable format or throws NotFoundException', () => {
    const result = service.listFormats();
    expect(result.academicNotice).toContain('DEMOSTRACIÓN ACADÉMICA');
    expect(result.formats.length).toBeGreaterThanOrEqual(5);
    expect(result.formats.some((f) => f.code === 'anexo-4')).toBe(true);

    const anexo4 = service.getFormatForDownload('anexo-4');
    expect(anexo4.filename).toBe('anexo-4-declaracion-jurada.pdf');
    expect(existsSync(anexo4.filePath)).toBe(true);

    expect(() => service.getFormatForDownload('inexistente')).toThrow(NotFoundException);
  });

  it('rejects sworn declaration upload from non-owner roles, missing requests, or wrong workflow states and cleans temp file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sigitse-docs-spec-'));
    try {
      const f1 = makeTempPdf(dir, 'f1.pdf');
      await expect(
        service.attachSwornDeclaration(1, f1, 2, Role.FUNCIONARIO),
      ).rejects.toThrow(ForbiddenException);
      expect(existsSync(f1.path)).toBe(false);

      const f2 = makeTempPdf(dir, 'f2.pdf');
      prismaMock.itseRequest.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.attachSwornDeclaration(99, f2, 3, Role.ADMINISTRADO),
      ).rejects.toThrow(NotFoundException);
      expect(existsSync(f2.path)).toBe(false);

      const f3 = makeTempPdf(dir, 'f3.pdf');
      prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
        id: 10,
        status: RequestStatus.BORRADOR,
      });
      await expect(
        service.attachSwornDeclaration(10, f3, 3, Role.ADMINISTRADO),
      ).rejects.toThrow(BadRequestException);
      expect(existsSync(f3.path)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('persists sworn declaration in PENDIENTE_PAGO and rolls back stored file if DB transaction fails', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sigitse-docs-happy-'));
    try {
      const file = makeTempPdf(dir, 'anexo4-firmado.pdf');
      prismaMock.itseRequest.findFirst.mockResolvedValue({
        id: 10,
        status: RequestStatus.PENDIENTE_PAGO,
      });
      storageMock.persistUploadedFile.mockResolvedValue('r2://uploads/anexo4-firmado.pdf');
      const createdDoc = {
        id: 21,
        documentType: DocumentType.DECLARACION_JURADA,
        originalName: 'anexo4-firmado.pdf',
      };
      transactionMock.document.create.mockResolvedValueOnce(createdDoc);
      transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

      await expect(
        service.attachSwornDeclaration(10, file, 3, Role.ADMINISTRADO),
      ).resolves.toEqual(createdDoc);
      expect(transactionMock.document.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            path: 'r2://uploads/anexo4-firmado.pdf',
            documentType: DocumentType.DECLARACION_JURADA,
          }),
        }),
      );

      transactionMock.document.create.mockRejectedValueOnce(new Error('DB write error'));
      await expect(
        service.attachSwornDeclaration(10, file, 3, Role.ADMINISTRADO),
      ).rejects.toThrow('DB write error');
      expect(storageMock.deleteStoredFile).toHaveBeenCalledWith(
        'r2://uploads/anexo4-firmado.pdf',
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('validates role and access on attachDocument and cleans up stored file on failure', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sigitse-docs-attach-'));
    try {
      const f1 = makeTempPdf(dir, 'nonowner.pdf');
      await expect(
        service.attachDocument(10, f1, 2, Role.INSPECTOR),
      ).rejects.toThrow(ForbiddenException);
      expect(existsSync(f1.path)).toBe(false);

      const f2 = makeTempPdf(dir, 'denied.pdf');
      prismaMock.itseRequest.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.attachDocument(10, f2, 99, Role.ADMINISTRADO),
      ).rejects.toThrow(NotFoundException);
      expect(existsSync(f2.path)).toBe(false);

      const f3 = makeTempPdf(dir, 'ok.pdf');
      prismaMock.itseRequest.findFirst.mockResolvedValueOnce({ id: 10 });
      storageMock.persistUploadedFile.mockResolvedValueOnce('uploads/ok.pdf');
      transactionMock.document.create.mockResolvedValueOnce({ id: 44 });
      transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

      await expect(
        service.attachDocument(10, f3, 3, Role.ADMINISTRADO),
      ).resolves.toEqual({ id: 44 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('finds authorized document for download and builds submission cargo PDF only after formal submission', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({ id: 10 });
    prismaMock.document.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.findDocumentForDownload(10, 500, 3, Role.ADMINISTRADO),
    ).rejects.toThrow(NotFoundException);

    const doc = { id: 5, itseRequestId: 10, originalName: 'recibo.pdf' };
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({ id: 10 });
    prismaMock.document.findFirst.mockResolvedValueOnce(doc);
    await expect(
      service.findDocumentForDownload(10, 5, 3, Role.ADMINISTRADO),
    ).resolves.toEqual(doc);

    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({ id: 10 });
    prismaMock.itseRequest.findUnique.mockResolvedValueOnce({
      id: 10,
      status: RequestStatus.PENDIENTE_PAGO,
      startedAt: null,
      expedienteNumber: null,
      submittedAt: null,
    });
    await expect(
      service.getCargoForDownload(10, 3, Role.ADMINISTRADO),
    ).rejects.toThrow(BadRequestException);

    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({ id: 10 });
    prismaMock.itseRequest.findUnique.mockResolvedValueOnce({
      id: 10,
      title: 'Bodega',
      description: 'Venta',
      status: RequestStatus.EN_REVISION,
      startedAt: new Date('2026-12-17T10:00:00.000Z'),
      dueAt: new Date('2026-12-29T10:00:00.000Z'),
      createdAt: new Date('2026-12-17T09:00:00.000Z'),
      expedienteNumber: 'EXP-2026-000010',
      submittedAt: new Date('2026-12-17T10:00:00.000Z'),
      submittedSnapshot: null,
      applicantName: 'Ana Pérez',
      applicantDocumentType: 'DNI',
      applicantDocumentNumber: '44556677',
      applicantCondition: 'PROPIETARIO',
      applicantAddress: 'Av. Perú 100',
      applicantEmail: 'ana@sigitse.pe',
      applicantPhone: '999888777',
      applicantPhoneCountry: 'PE',
      establishmentBusinessName: 'Bodega Central',
      establishmentRuc: '20123456789',
      establishmentAddress: 'Jr. Lima 200',
      establishmentDistrict: 'Lima',
      establishmentActivity: 'Comercio',
      establishmentArea: 70,
      establishmentFloorCount: 1,
      establishmentOperatingFloors: '1',
      establishmentFunctions: ['COMERCIO'],
      applicationCase: 'INDIVIDUAL',
      riskLevel: 'BAJO',
      procedureCode: 'TUPA-BAJO',
      user: { name: 'Ana Pérez', email: 'ana@sigitse.pe' },
      payments: [{ id: 1, amount: 120, receiptNumber: 'REC-1', status: 'PAGADO', paidAt: new Date() }],
      documents: [],
    });

    const cargo = await service.getCargoForDownload(10, 3, Role.ADMINISTRADO);
    expect(cargo.filename).toBe('cargo-EXP-2026-000010.pdf');
    expect(cargo.buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });
});
