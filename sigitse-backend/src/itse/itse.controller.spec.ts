import { Test, TestingModule } from '@nestjs/testing';
import { ItseController } from './itse.controller';
import { ItseService } from './itse.service';
import { ItseClosingService } from './itse-closing.service';
import { ItseDocumentReviewService } from './itse-document-review.service';
import { ItseDocumentsService } from './itse-documents.service';
import { ItseInspectionService } from './itse-inspection.service';
import { ItsePaymentsService } from './itse-payments.service';
import { ItseVisitsService } from './itse-visits.service';
import { ItseWorkflowService } from './itse-workflow.service';
import { PrismaService } from '../prisma/prisma.service';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';

describe('ItseController', () => {
  let controller: ItseController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ItseController],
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
          useValue: {}, // Mock del servicio de Prisma para pruebas unitarias
        },
        {
          provide: ItseRequestStatusSubject,
          useValue: new ItseRequestStatusSubject(),
        },
      ],
    }).compile();

    controller = module.get<ItseController>(ItseController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
