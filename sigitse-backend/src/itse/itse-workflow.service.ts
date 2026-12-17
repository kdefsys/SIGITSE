import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  ConclusionRoute,
  ItseProcedureCode,
  Prisma,
  RequestStatus,
  RiskLevel,
  Role,
  VisitStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AssignInspectorDto } from './dto/assign-inspector.dto';
import { ClassifyRiskDto } from './dto/classify-risk.dto';
import {
  InspectionResult,
  RecordInspectionResultDto,
} from './dto/record-inspection-result.dto';
import { ReviewAction, ReviewItseDto } from './dto/review-itse.dto';
import { SubsanateRequestDto } from './dto/subsanate-request.dto';
import {
  formatInspectionChecklistSummary,
  getInspectionCategoryLabel,
  validateInspectionChecklist,
  validateReviewCategories,
} from './inspection-checklist';
import { validateInspectionCatalogFinal } from './inspection-catalog';
import {
  asJsonField,
  buildRequestAccessWhere,
  findItseRequestDetail,
} from './itse-access.helper';
import {
  assertStatusTransition,
  isReviewableStatus,
  isTerminalStatus,
} from './itse-state-machine';
import { ItseClosingService } from './itse-closing.service';
import { ItseVisitsService } from './itse-visits.service';
import { HISTORY_ACTION } from './observers/itse-request-status.observer';
import { ItseRequestStatusSubject } from './observers/itse-request-status.subject';
import { getProcedureFee } from './payment-catalog';

const REVIEW_ACTION_TO_STATUS: Record<ReviewAction, RequestStatus> = {
  [ReviewAction.APROBAR]: RequestStatus.APROBADO,
  [ReviewAction.OBSERVAR]: RequestStatus.OBSERVADO,
  [ReviewAction.RECHAZAR]: RequestStatus.RECHAZADO,
};

@Injectable()
export class ItseWorkflowService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestStatusSubject: ItseRequestStatusSubject,
    private readonly visitsService: ItseVisitsService,
    @Optional() private readonly closingService?: ItseClosingService,
  ) {}

  async classifyRisk(
    id: number,
    dto: ClassifyRiskDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.FUNCIONARIO) {
      throw new ForbiddenException(
        'Solo el funcionario puede clasificar el nivel de riesgo.',
      );
    }
    const currentRequest = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(id, userId, role),
      select: { id: true, status: true },
    });
    if (!currentRequest) {
      throw new NotFoundException('Solicitud no encontrada.');
    }

    const procedureCode =
      dto.riskLevel === RiskLevel.BAJO
        ? ItseProcedureCode.SIG_ITSE_B
        : dto.riskLevel === RiskLevel.MEDIO
          ? ItseProcedureCode.SIG_ITSE_M
          : null;
    const nextStatus = procedureCode
      ? RequestStatus.PENDIENTE_PAGO
      : RequestStatus.RECHAZADO;
    assertStatusTransition(
      currentRequest.status,
      nextStatus,
      'La solicitud no está pendiente de clasificación de riesgo.',
    );

    const criterion = dto.criterion.trim();
    if (!criterion) {
      throw new BadRequestException(
        'Indica el criterio o sustento de la clasificación según la Matriz de Riesgos.',
      );
    }

    const fee = procedureCode ? getProcedureFee(procedureCode) : null;
    const summary = fee
      ? `Nivel de riesgo clasificado como ${dto.riskLevel} (${fee.displayCode}, tasa S/ ${fee.amount.toFixed(2)}). Sustento (Anexo 3): ${criterion}`
      : `Nivel de riesgo clasificado como ${dto.riskLevel}. Cierre motivado: corresponde trámite de ITSE previa al inicio de actividades. Sustento (Anexo 3): ${criterion}`;

    await this.prisma.$transaction(async (transaction) => {
      await transaction.itseRequest.update({
        where: { id },
        data: {
          riskLevel: dto.riskLevel,
          riskCriterion: criterion,
          riskClassifiedAt: new Date(),
          riskClassifiedById: userId,
          procedureCode,
          status: nextStatus,
        },
      });
      await this.requestStatusSubject.notify({
        transaction,
        requestId: id,
        actorId: userId,
        action: HISTORY_ACTION.RISK_CLASSIFIED,
        description: summary,
        fromStatus: currentRequest.status,
        toStatus: nextStatus,
      });
      if (nextStatus === RequestStatus.RECHAZADO && this.closingService) {
        await this.closingService.emitConclusionAndCertificateInTx(
          transaction,
          {
            requestId: id,
            actorId: userId,
            route: ConclusionRoute.CIERRE_RIESGO_FUERA_ALCANCE,
            outcome: RequestStatus.RECHAZADO,
            motivation: summary,
            supportNotes: [
              `Nivel de riesgo clasificado: ${dto.riskLevel}.`,
              `Sustento (Anexo 3): ${criterion}`,
            ],
          },
        );
      }
    });

    return findItseRequestDetail(this.prisma, id, userId, role);
  }

  assignInspector(
    itseRequestId: number,
    dto: AssignInspectorDto,
    role: Role,
    userId: number,
  ) {
    return this.visitsService.assignAndSchedule(
      itseRequestId,
      dto,
      role,
      userId,
    );
  }

  async recordInspectionResult(
    id: number,
    dto: RecordInspectionResultDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.INSPECTOR) {
      throw new ForbiddenException(
        'Solo el inspector asignado puede registrar el resultado.',
      );
    }
    const request = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(id, userId, role),
      select: { id: true, status: true },
    });
    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    if (request.status !== RequestStatus.EN_REVISION) {
      throw new BadRequestException(
        'La solicitud no está pendiente de resultado de inspección.',
      );
    }

    const observation = dto.observation.trim();
    const validatedChecklist =
      dto.checklist !== undefined
        ? validateInspectionChecklist(dto.checklist, dto.result)
        : undefined;

    let validatedCatalog:
      | ReturnType<typeof validateInspectionCatalogFinal>
      | undefined;
    if (dto.catalogInspection !== undefined) {
      const photos = await this.prisma.inspectionPhoto.findMany({
        where: { itseRequestId: id },
        select: { itemCode: true },
      });
      const linkedCodes = new Set(
        photos
          .map((photo) => photo.itemCode)
          .filter((code): code is string => Boolean(code)),
      );
      validatedCatalog = validateInspectionCatalogFinal(
        dto.catalogInspection,
        dto.result,
        linkedCodes,
        photos.length,
      );
    }

    const checklistSummary =
      validatedCatalog?.summary ??
      (validatedChecklist
        ? formatInspectionChecklistSummary(validatedChecklist)
        : null);

    return this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.itseRequest.update({
        where: { id },
        data: {
          inspectionResult: dto.result,
          inspectionObservation: observation,
          inspectionRespondedAt: new Date(),
          ...(validatedChecklist !== undefined
            ? { inspectionChecklist: asJsonField(validatedChecklist) }
            : {}),
          ...(validatedCatalog !== undefined
            ? { inspectionCatalogDraft: asJsonField(validatedCatalog.payload) }
            : {}),
        },
      });
      const visitRepo = (
        transaction as unknown as {
          inspectionVisit?: {
            updateMany?: (args: {
              where: {
                itseRequestId: number;
                status: { in: VisitStatus[] };
              };
              data: { status: VisitStatus };
            }) => Promise<unknown>;
          };
        }
      ).inspectionVisit;
      if (visitRepo?.updateMany) {
        await visitRepo.updateMany({
          where: {
            itseRequestId: id,
            status: { in: [VisitStatus.PROGRAMADA, VisitStatus.INICIADA] },
          },
          data: { status: VisitStatus.FINALIZADA },
        });
      }
      await this.requestStatusSubject.notify({
        transaction,
        requestId: id,
        actorId: userId,
        action: HISTORY_ACTION.INSPECTION_RECORDED,
        description: [
          `Resultado del inspector: ${dto.result === InspectionResult.CONFORME ? 'conforme' : 'con observaciones'}.`,
          checklistSummary,
          observation,
        ]
          .filter(Boolean)
          .join(' '),
      });
      return updated;
    });
  }

  async reviewRequest(
    id: number,
    reviewDto: ReviewItseDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.FUNCIONARIO) {
      throw new ForbiddenException(
        'No tienes permiso para revisar solicitudes.',
      );
    }
    const currentRequest = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(id, userId, role),
      select: {
        status: true,
        inspectorId: true,
        inspectionRespondedAt: true,
        inspectionResult: true,
        technicalReports: {
          orderBy: { version: 'desc' },
          take: 1,
          select: {
            id: true,
            reportNumber: true,
            version: true,
            result: true,
          },
        },
      },
    });
    if (!currentRequest) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    if (isTerminalStatus(currentRequest.status)) {
      throw new BadRequestException('La solicitud ya tiene un dictamen final.');
    }
    if (!isReviewableStatus(currentRequest.status)) {
      throw new BadRequestException(
        'La solicitud aún no ha sido presentada formalmente para dictamen.',
      );
    }
    const latestReport = currentRequest.technicalReports?.[0] ?? null;
    if (
      reviewDto.action === ReviewAction.APROBAR &&
      (!currentRequest.inspectorId || !currentRequest.inspectionRespondedAt)
    ) {
      throw new BadRequestException(
        'Asigna un inspector y espera su resultado antes de aprobar la solicitud.',
      );
    }
    if (
      reviewDto.action === ReviewAction.APROBAR &&
      currentRequest.inspectionResult === InspectionResult.CON_OBSERVACIONES
    ) {
      throw new BadRequestException(
        'No se puede concluir favorablemente un expediente con resultado técnico desfavorable o con observaciones.',
      );
    }
    if (reviewDto.action === ReviewAction.APROBAR && !latestReport) {
      throw new BadRequestException(
        'Genera primero el informe técnico y panel fotográfico antes de concluir favorablemente.',
      );
    }

    const nextStatus = REVIEW_ACTION_TO_STATUS[reviewDto.action];
    assertStatusTransition(currentRequest.status, nextStatus);

    const observation = reviewDto.observation?.trim();
    if (reviewDto.action !== ReviewAction.APROBAR && !observation) {
      throw new BadRequestException(
        'Debes indicar el motivo de la observación o rechazo.',
      );
    }
    const normalizedCategories =
      reviewDto.action !== ReviewAction.APROBAR &&
      reviewDto.observationCategories?.length
        ? validateReviewCategories(reviewDto.observationCategories)
        : [];
    const categoryText =
      normalizedCategories.length > 0
        ? `Categorías: ${normalizedCategories.map(getInspectionCategoryLabel).join(', ')}.`
        : null;

    return this.prisma.$transaction(async (transaction) => {
      const request = await transaction.itseRequest.update({
        where: buildRequestAccessWhere(id, userId, role),
        data: {
          status: nextStatus,
          reviewObservation:
            reviewDto.action === ReviewAction.APROBAR
              ? null
              : (observation ?? null),
          reviewCategories:
            reviewDto.action === ReviewAction.APROBAR
              ? []
              : normalizedCategories,
        },
      });
      await this.requestStatusSubject.notify({
        transaction,
        requestId: id,
        actorId: userId,
        action: HISTORY_ACTION.STATUS_CHANGED,
        description: [
          `Estado actualizado de ${currentRequest.status} a ${request.status}.`,
          categoryText,
          observation ? `Observación: ${observation}` : null,
        ]
          .filter(Boolean)
          .join(' '),
        fromStatus: currentRequest.status,
        toStatus: request.status,
      });
      if (
        this.closingService &&
        (nextStatus === RequestStatus.APROBADO ||
          nextStatus === RequestStatus.RECHAZADO)
      ) {
        const route =
          nextStatus === RequestStatus.APROBADO
            ? ConclusionRoute.ORDINARIO_FAVORABLE
            : currentRequest.inspectionRespondedAt
              ? ConclusionRoute.ORDINARIO_DESFAVORABLE
              : ConclusionRoute.CIERRE_DOCUMENTAL;
        const motivation =
          nextStatus === RequestStatus.APROBADO
            ? 'Procedimiento concluido favorablemente tras verificación técnica y emisión del informe técnico consolidado.'
            : (observation ?? 'Cierre desfavorable del procedimiento ITSE.');
        await this.closingService.emitConclusionAndCertificateInTx(
          transaction,
          {
            requestId: id,
            actorId: userId,
            route,
            outcome: nextStatus,
            motivation,
            technicalReportId: latestReport?.id ?? null,
            technicalReportNumber: latestReport?.reportNumber ?? null,
            technicalReportVersion: latestReport?.version ?? null,
            technicalResult:
              latestReport?.result ?? currentRequest.inspectionResult ?? null,
            supportNotes: [categoryText, observation].filter(
              (item): item is string => Boolean(item),
            ),
          },
        );
      }
      return request;
    });
  }

  async submitSubsanation(
    id: number,
    dto: SubsanateRequestDto,
    userId: number,
    role: Role,
  ) {
    if (role !== Role.ADMINISTRADO) {
      throw new ForbiddenException(
        'Solo el propietario puede enviar la subsanación de observaciones.',
      );
    }
    const currentRequest = await this.prisma.itseRequest.findFirst({
      where: buildRequestAccessWhere(id, userId, role),
      select: { id: true, status: true },
    });
    if (!currentRequest) {
      throw new NotFoundException('Solicitud no encontrada.');
    }
    assertStatusTransition(
      currentRequest.status,
      RequestStatus.PENDIENTE,
      'Solo puedes subsanar solicitudes que se encuentren en estado Observado.',
    );

    const note = dto.note.trim();
    if (!note) {
      throw new BadRequestException(
        'Describe las acciones realizadas para subsanar las observaciones.',
      );
    }

    await this.prisma.$transaction(async (transaction) => {
      await transaction.itseRequest.update({
        where: { id },
        data: {
          status: RequestStatus.PENDIENTE,
          subsanationNote: note,
          subsanationSubmittedAt: new Date(),
          inspectionResult: null,
          inspectionObservation: null,
          inspectionRespondedAt: null,
          inspectionChecklist: Prisma.DbNull,
          inspectionCatalogDraft: Prisma.DbNull,
        },
      });
      await this.requestStatusSubject.notify({
        transaction,
        requestId: id,
        actorId: userId,
        action: HISTORY_ACTION.SUBSANATION_SUBMITTED,
        description: `El administrado envió subsanación de observaciones: ${note}`,
        fromStatus: currentRequest.status,
        toStatus: RequestStatus.PENDIENTE,
      });
    });

    return findItseRequestDetail(this.prisma, id, userId, role);
  }
}
