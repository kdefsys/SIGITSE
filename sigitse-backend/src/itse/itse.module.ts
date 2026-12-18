import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { ItseRequestAccessGuard } from './guards/itse-request-access.guard';
import { ItseClosingService } from './itse-closing.service';
import { ItseController } from './itse.controller';
import { ItseDocumentReviewService } from './itse-document-review.service';
import { ItseDocumentsService } from './itse-documents.service';
import { ItseInspectionService } from './itse-inspection.service';
import { ItseLiftingService } from './itse-lifting.service';
import { ItsePaymentsService } from './itse-payments.service';
import { ItseService } from './itse.service';
import { ItseSyncService } from './itse-sync.service';
import { ItseVisitsService } from './itse-visits.service';
import { ItseWorkflowService } from './itse-workflow.service';
import { ItseRequestHistoryObserver } from './observers/itse-request-history.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';

@Module({
  imports: [StorageModule],
  controllers: [ItseController],
  providers: [
    ItseService,
    ItseClosingService,
    ItseDocumentReviewService,
    ItseDocumentsService,
    ItseInspectionService,
    ItseLiftingService,
    ItsePaymentsService,
    ItseSyncService,
    ItseVisitsService,
    ItseWorkflowService,
    ItseRequestAccessGuard,
    ItseRequestHistoryObserver,
    {
      provide: ItseRequestStatusSubject,
      useFactory: (historyObserver: ItseRequestHistoryObserver) =>
        new ItseRequestStatusSubject([historyObserver]),
      inject: [ItseRequestHistoryObserver],
    },
  ],
})
export class ItseModule {}
