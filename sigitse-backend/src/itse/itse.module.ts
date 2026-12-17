import { Module } from '@nestjs/common';
import { ItseRequestAccessGuard } from './guards/itse-request-access.guard';
import { ItseController } from './itse.controller';
import { ItseDocumentsService } from './itse-documents.service';
import { ItsePaymentsService } from './itse-payments.service';
import { ItseService } from './itse.service';
import { ItseWorkflowService } from './itse-workflow.service';
import { ItseRequestHistoryObserver } from './observers/itse-request-history.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';

@Module({
  controllers: [ItseController],
  providers: [
    ItseService,
    ItseDocumentsService,
    ItsePaymentsService,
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
