import { jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  DocumentObservationStatus,
  DocumentRequirementStatus,
  DocumentType,
  EstablishmentFunction,
  ItseApplicationCase,
  ItseProcedureCode,
  RequestStatus,
  RiskLevel,
  Role,
} from '@prisma/client';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { PrismaService } from '../prisma/prisma.service';
import { ItseDocumentReviewService } from './itse-document-review.service';
import { ItseRequestHistoryObserver } from './observers/itse-request-history.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';

describe('ItseDocumentReviewService (HU-015 / HU-016)', () => {
  let service: ItseDocumentReviewService;
  const tempDirs: string[] = [];

  const transactionMock = {
    documentRequirement: {
      create: jest.fn<() => Promise<unknown>>(),
      update: jest.fn<() => Promise<unknown>>(),
    },
    documentObservation: {
      update: jest.fn<() => Promise<unknown>>(),
    },
    document: {
      findFirst: jest.fn<() => Promise<unknown>>(),
      create: jest.fn<() => Promise<unknown>>(),
    },
    itseRequest: {
      update: jest.fn<() => Promise<unknown>>(),
    },
    itseRequestHistory: {
      create: jest.fn<() => Promise<unknown>>(),
    },
  };

  const prismaMock = {
    itseRequest: {
      findFirst: jest.fn<() => Promise<unknown>>(),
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

  const buildDetailRecord = (overrides: Record<string, unknown> = {}) => ({
    id: 21,
    title: 'Bodega San Miguel',
    description: 'Inspección ITSE',
    status: RequestStatus.SUBSANACION_DOCUMENTAL,
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    updatedAt: new Date('2026-12-17T10:00:00.000Z'),
    startedAt: new Date('2026-12-17T08:00:00.000Z'),
    dueAt: new Date('2026-12-30T00:00:00.000Z'),
    expedienteNumber: 'EXP-2026-000021',
    submittedAt: new Date('2026-12-17T08:00:00.000Z'),
    procedureCode: ItseProcedureCode.SIG_ITSE_B,
    riskLevel: RiskLevel.BAJO,
    riskCriterion: 'Comercio',
    riskClassifiedAt: new Date('2026-12-17T07:00:00.000Z'),
    riskClassifiedBy: { id: 9, name: 'Func', email: 'func@example.com' },
    applicationCase: ItseApplicationCase.NO_REQUIERE_LICENCIA,
    establishmentFunctions: [EstablishmentFunction.COMERCIO],
    inspectorId: null,
    user: { id: 5, name: 'Owner', email: 'owner@example.com' },
    inspector: null,
    payments: [],
    documents: [],
    history: [],
    documentRequirement: null,
    ...overrides,
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.businessHoliday.findMany.mockResolvedValue([]);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ItseDocumentReviewService,
        {
          provide: PrismaService,
          useValue: prismaMock,
        },
        ItseRequestHistoryObserver,
        {
          provide: ItseRequestStatusSubject,
          useFactory: (observer: ItseRequestHistoryObserver) =>
            new ItseRequestStatusSubject([observer]),
          inject: [ItseRequestHistoryObserver],
        },
      ],
    }).compile();

    service = module.get<ItseDocumentReviewService>(ItseDocumentReviewService);
  });

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) rmSync(dir, { recursive: true, force: true });
    }
  });

  it('allows only FUNCIONARIO to issue a single grouped document requirement with a 2-business-day deadline', async () => {
    await expect(
      service.createRequirement(
        21,
        {
          observations: [
            {
              targetField: 'DECLARACION_JURADA',
              defect: 'Sin firma',
              requestedCorrection: 'Adjuntar firmado',
            },
          ],
        },
        5,
        Role.ADMINISTRADO,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Rejects second requirement (single requirement rule)
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 21,
      status: RequestStatus.PENDIENTE,
      documentRequirement: { id: 99 },
    });
    await expect(
      service.createRequirement(
        21,
        {
          observations: [
            {
              targetField: 'DECLARACION_JURADA',
              defect: 'Sin firma',
              requestedCorrection: 'Adjuntar firmado',
            },
          ],
        },
        9,
        Role.FUNCIONARIO,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    // Valid creation
    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({
        id: 21,
        status: RequestStatus.PENDIENTE,
        documentRequirement: null,
      })
      .mockResolvedValueOnce(
        buildDetailRecord({
          status: RequestStatus.SUBSANACION_DOCUMENTAL,
          documentRequirement: {
            id: 1,
            status: DocumentRequirementStatus.ABIERTO,
            summary: 'Revisar Anexo 4 y dirección',
            publishedAt: new Date(),
            dueAt: new Date('2026-12-21T00:00:00.000Z'),
            createdBy: { id: 9, name: 'Func', email: 'func@example.com' },
            responseText: null,
            respondedAt: null,
            respondedBy: null,
            isLate: false,
            resolutionSummary: null,
            resolvedAt: null,
            resolvedBy: null,
            observations: [],
          },
        }),
      );
    transactionMock.documentRequirement.create.mockResolvedValueOnce({ id: 1 });
    transactionMock.itseRequest.update.mockResolvedValueOnce({ id: 21 });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    const detail = await service.createRequirement(
      21,
      {
        summary: 'Revisar Anexo 4 y dirección',
        observations: [
          {
            targetField: 'DECLARACION_JURADA',
            defect: 'Firma ilegible',
            requestedCorrection: 'Subir PDF firmado nítido',
          },
          {
            targetField: 'DATOS_ESTABLECIMIENTO',
            defect: 'Falta interior',
            requestedCorrection: 'Indicar número de puesto',
          },
        ],
      },
      9,
      Role.FUNCIONARIO,
    );

    expect(detail.status).toBe(RequestStatus.SUBSANACION_DOCUMENTAL);
    expect(transactionMock.documentRequirement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        itseRequestId: 21,
        status: DocumentRequirementStatus.ABIERTO,
        createdById: 9,
        dueAt: expect.any(Date),
        observations: {
          create: [
            {
              targetField: 'DECLARACION_JURADA',
              defect: 'Firma ilegible',
              requestedCorrection: 'Subir PDF firmado nítido',
              authorId: 9,
            },
            {
              targetField: 'DATOS_ESTABLECIMIENTO',
              defect: 'Falta interior',
              requestedCorrection: 'Indicar número de puesto',
              authorId: 9,
            },
          ],
        },
      }),
    });
    expect(transactionMock.itseRequestHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'REQUERIMIENTO_DOCUMENTAL_EMITIDO',
        fromStatus: RequestStatus.PENDIENTE,
        toStatus: RequestStatus.SUBSANACION_DOCUMENTAL,
      }),
    });
  });

  it('versions uploaded subsanation PDFs without deleting original files', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sigitse-subdoc-'));
    tempDirs.push(dir);
    const pdfPath = join(dir, 'anexo4-v2.pdf');
    writeFileSync(pdfPath, '%PDF-1.4\n%%EOF\n');

    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 21,
      status: RequestStatus.SUBSANACION_DOCUMENTAL,
      documentRequirement: {
        id: 7,
        status: DocumentRequirementStatus.ABIERTO,
        _count: { documents: 1 },
      },
    });
    transactionMock.document.findFirst.mockResolvedValueOnce({ version: 1 });
    transactionMock.document.create.mockResolvedValueOnce({
      id: 14,
      documentType: DocumentType.DECLARACION_JURADA,
      version: 2,
      documentRequirementId: 7,
      originalName: 'anexo4-v2.pdf',
      mimeType: 'application/pdf',
      size: 16,
      createdAt: new Date(),
    });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    const created = await service.attachSubsanationDocument(
      21,
      {
        fieldname: 'file',
        originalname: 'anexo4-v2.pdf',
        encoding: '7bit',
        mimetype: 'application/pdf',
        destination: dir,
        filename: 'subsanacion-doc-1.pdf',
        path: pdfPath,
        size: 16,
      } as Express.Multer.File,
      DocumentType.DECLARACION_JURADA,
      5,
      Role.ADMINISTRADO,
    );

    expect(created.version).toBe(2);
    expect(transactionMock.document.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        documentType: DocumentType.DECLARACION_JURADA,
        version: 2,
        documentRequirementId: 7,
      }),
      select: expect.any(Object),
    });
  });

  it('marks late responses when submitted after the 2-business-day deadline', async () => {
    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({
        id: 21,
        status: RequestStatus.SUBSANACION_DOCUMENTAL,
        documentRequirement: {
          id: 7,
          status: DocumentRequirementStatus.ABIERTO,
          dueAt: new Date('2020-01-10T00:00:00.000Z'),
        },
      })
      .mockResolvedValueOnce(
        buildDetailRecord({
          status: RequestStatus.DOCUMENTOS_SUBSANADOS,
        }),
      );
    transactionMock.documentRequirement.update.mockResolvedValueOnce({ id: 7 });
    transactionMock.itseRequest.update.mockResolvedValueOnce({ id: 21 });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    await service.respondRequirement(
      21,
      { responseText: 'Se adjunta el Anexo 4 corregido.' },
      5,
      Role.ADMINISTRADO,
    );

    expect(transactionMock.documentRequirement.update).toHaveBeenCalledWith({
      where: { id: 7 },
      data: expect.objectContaining({
        status: DocumentRequirementStatus.RESPONDIDO,
        isLate: true,
        respondedById: 5,
      }),
    });
    expect(transactionMock.itseRequest.update).toHaveBeenCalledWith({
      where: { id: 21 },
      data: { status: RequestStatus.DOCUMENTOS_SUBSANADOS },
    });
  });

  it('returns to PENDIENTE when all observations are accepted and closes as RECHAZADO when any is kept', async () => {
    // 1) All accepted -> PENDIENTE
    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({
        id: 21,
        status: RequestStatus.DOCUMENTOS_SUBSANADOS,
        documentRequirement: {
          id: 7,
          status: DocumentRequirementStatus.RESPONDIDO,
          dueAt: new Date('2026-12-20T00:00:00.000Z'),
          observations: [{ id: 100 }],
        },
      })
      .mockResolvedValueOnce(buildDetailRecord({ status: RequestStatus.PENDIENTE }));
    transactionMock.documentObservation.update.mockResolvedValue({});
    transactionMock.documentRequirement.update.mockResolvedValueOnce({ id: 7 });
    transactionMock.itseRequest.update.mockResolvedValueOnce({ id: 21 });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    const acceptedResult = await service.resolveRequirement(
      21,
      {
        resolutionSummary: 'Documentación conforme.',
        decisions: [
          {
            observationId: 100,
            status: DocumentObservationStatus.ACEPTADA,
            resolutionNote: 'Anexo 4 v2 válido y legible.',
          },
        ],
      },
      9,
      Role.FUNCIONARIO,
    );
    expect(acceptedResult.status).toBe(RequestStatus.PENDIENTE);

    // 2) Maintained without summary fails validation
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 21,
      status: RequestStatus.DOCUMENTOS_SUBSANADOS,
      documentRequirement: {
        id: 7,
        status: DocumentRequirementStatus.RESPONDIDO,
        dueAt: new Date('2026-12-20T00:00:00.000Z'),
        observations: [{ id: 100 }],
      },
    });
    await expect(
      service.resolveRequirement(
        21,
        {
          resolutionSummary: '   ',
          decisions: [
            {
              observationId: 100,
              status: DocumentObservationStatus.MANTENIDA,
              resolutionNote: 'Sigue sin firma del declarante.',
            },
          ],
        },
        9,
        Role.FUNCIONARIO,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // 3) Maintained with summary closes as RECHAZADO
    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({
        id: 21,
        status: RequestStatus.DOCUMENTOS_SUBSANADOS,
        documentRequirement: {
          id: 7,
          status: DocumentRequirementStatus.RESPONDIDO,
          dueAt: new Date('2026-12-20T00:00:00.000Z'),
          observations: [{ id: 100 }],
        },
      })
      .mockResolvedValueOnce(buildDetailRecord({ status: RequestStatus.RECHAZADO }));
    transactionMock.documentObservation.update.mockResolvedValue({});
    transactionMock.documentRequirement.update.mockResolvedValueOnce({ id: 7 });
    transactionMock.itseRequest.update.mockResolvedValueOnce({ id: 21 });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    const rejectedResult = await service.resolveRequirement(
      21,
      {
        resolutionSummary: 'Persiste defecto en la Declaración Jurada.',
        decisions: [
          {
            observationId: 100,
            status: DocumentObservationStatus.MANTENIDA,
            resolutionNote: 'Documento cargado sin firma.',
          },
        ],
      },
      9,
      Role.FUNCIONARIO,
    );
    expect(rejectedResult.status).toBe(RequestStatus.RECHAZADO);
    expect(transactionMock.itseRequest.update).toHaveBeenLastCalledWith({
      where: { id: 21 },
      data: {
        status: RequestStatus.RECHAZADO,
        reviewObservation: 'Persiste defecto en la Declaración Jurada.',
      },
    });
  });

  it('allows closing without response only after the 2-business-day deadline has expired', async () => {
    prismaMock.itseRequest.findFirst.mockResolvedValueOnce({
      id: 21,
      status: RequestStatus.SUBSANACION_DOCUMENTAL,
      documentRequirement: {
        id: 7,
        status: DocumentRequirementStatus.ABIERTO,
        dueAt: new Date('2099-01-01T00:00:00.000Z'),
        observations: [{ id: 100 }],
      },
    });

    await expect(
      service.resolveRequirement(
        21,
        {
          closeWithoutResponse: true,
          resolutionSummary: 'No subsanó en plazo.',
        },
        9,
        Role.FUNCIONARIO,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    prismaMock.itseRequest.findFirst
      .mockResolvedValueOnce({
        id: 21,
        status: RequestStatus.SUBSANACION_DOCUMENTAL,
        documentRequirement: {
          id: 7,
          status: DocumentRequirementStatus.ABIERTO,
          dueAt: new Date('2020-01-01T00:00:00.000Z'),
          observations: [{ id: 100 }],
        },
      })
      .mockResolvedValueOnce(buildDetailRecord({ status: RequestStatus.RECHAZADO }));
    transactionMock.documentRequirement.update.mockResolvedValueOnce({ id: 7 });
    transactionMock.itseRequest.update.mockResolvedValueOnce({ id: 21 });
    transactionMock.itseRequestHistory.create.mockResolvedValueOnce({});

    const closed = await service.resolveRequirement(
      21,
      {
        closeWithoutResponse: true,
        resolutionSummary: 'Venció el plazo de 2 días hábiles sin respuesta.',
      },
      9,
      Role.FUNCIONARIO,
    );
    expect(closed.status).toBe(RequestStatus.RECHAZADO);
  });
});
