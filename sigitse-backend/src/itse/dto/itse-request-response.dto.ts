import {
  ApplicantCondition,
  ConclusionRoute,
  DocumentObservationStatus,
  DocumentRequirementStatus,
  DocumentType,
  EstablishmentFunction,
  InspectionResult,
  InspectionSyncOperationType,
  InspectionSyncStatus,
  ItseApplicationCase,
  ItseProcedureCode,
  LiftingItemOutcome,
  LiftingVerificationMode,
  ObservationLiftingStatus,
  PaymentStatus,
  Prisma,
  RiskLevel,
  VisitStatus,
  VisitSuspensionCause,
  VisitType,
} from '@prisma/client';
import {
  evaluateRiskMatrix,
  type RiskMatrixAssessment,
} from '../risk-matrix';

export const itseRequestResponseInclude = {
  user: { select: { id: true, name: true, email: true } },
  inspector: { select: { id: true, name: true, email: true } },
  riskClassifiedBy: { select: { id: true, name: true, email: true } },
  payments: {
    select: {
      id: true,
      receiptNumber: true,
      amount: true,
      procedureCode: true,
      status: true,
      paymentDate: true,
      annulledAt: true,
      annulmentReason: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  },
  documents: {
    select: {
      id: true,
      documentType: true,
      version: true,
      documentRequirementId: true,
      observationLiftingId: true,
      originalName: true,
      mimeType: true,
      size: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  },
  documentRequirement: {
    select: {
      id: true,
      status: true,
      summary: true,
      publishedAt: true,
      dueAt: true,
      createdBy: { select: { id: true, name: true, email: true } },
      responseText: true,
      respondedAt: true,
      respondedBy: { select: { id: true, name: true, email: true } },
      isLate: true,
      resolutionSummary: true,
      resolvedAt: true,
      resolvedBy: { select: { id: true, name: true, email: true } },
      observations: {
        select: {
          id: true,
          targetField: true,
          defect: true,
          requestedCorrection: true,
          resolutionStatus: true,
          resolutionNote: true,
          resolvedAt: true,
          author: { select: { id: true, name: true, email: true } },
          resolvedBy: { select: { id: true, name: true, email: true } },
          createdAt: true,
        },
        orderBy: { id: 'asc' },
      },
    },
  },
  observationLifting: {
    select: {
      id: true,
      status: true,
      grantedBusinessDays: true,
      publishedAt: true,
      dueAt: true,
      originVisitId: true,
      createdBy: { select: { id: true, name: true, email: true } },
      responseNote: true,
      respondedAt: true,
      respondedBy: { select: { id: true, name: true, email: true } },
      isLate: true,
      verificationMode: true,
      verificationStartedAt: true,
      verificationStartedBy: { select: { id: true, name: true, email: true } },
      verificationVisitId: true,
      resolutionSummary: true,
      resolvedAt: true,
      resolvedBy: { select: { id: true, name: true, email: true } },
      items: {
        select: {
          id: true,
          itemCode: true,
          itemLabel: true,
          originalDetail: true,
          applicantResponse: true,
          outcome: true,
          verificationNote: true,
          verificationMode: true,
          evidenceSummary: true,
          verifiedAt: true,
          verifiedBy: { select: { id: true, name: true, email: true } },
          createdAt: true,
        },
        orderBy: { id: 'asc' },
      },
      documents: {
        select: {
          id: true,
          documentType: true,
          version: true,
          documentRequirementId: true,
          observationLiftingId: true,
          originalName: true,
          mimeType: true,
          size: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      },
    },
  },
  visits: {
    select: {
      id: true,
      itseRequestId: true,
      inspectorId: true,
      visitType: true,
      status: true,
      scheduledDate: true,
      startTime: true,
      endTime: true,
      address: true,
      notes: true,
      cancelReason: true,
      originVisitId: true,
      suspensionCause: true,
      suspensionDetail: true,
      suspensionActaNumber: true,
      suspendedAt: true,
      suggestedResumeDate: true,
      suspensionRequiresClosure: true,
      resumptionCommunication: true,
      createdAt: true,
      inspector: { select: { id: true, name: true, email: true } },
      scheduledBy: { select: { id: true, name: true, email: true } },
      suspendedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  },
  inspectionPhotos: {
    select: {
      id: true,
      visitId: true,
      itemCode: true,
      caption: true,
      originalName: true,
      mimeType: true,
      size: true,
      createdAt: true,
      uploadedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  },
  syncOperations: {
    where: { status: InspectionSyncStatus.CONFLICTO },
    select: {
      id: true,
      clientOperationId: true,
      visitId: true,
      operationType: true,
      status: true,
      baseRevision: true,
      clientRecordedAt: true,
      receivedAt: true,
      conflictReason: true,
      resolvedAt: true,
      resolutionNote: true,
      actor: { select: { id: true, name: true, email: true } },
      resolvedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
  },
  technicalReports: {
    select: {
      id: true,
      version: true,
      reportNumber: true,
      result: true,
      sha256: true,
      photoCount: true,
      generatedAt: true,
      generatedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ version: 'desc' }],
  },
  conclusionDocument: {
    select: {
      id: true,
      documentNumber: true,
      route: true,
      outcome: true,
      motivation: true,
      technicalReportId: true,
      issuedAt: true,
      issuedBy: { select: { id: true, name: true, email: true } },
    },
  },
  certificate: {
    select: {
      id: true,
      certificateNumber: true,
      verificationCode: true,
      version: true,
      issuedAt: true,
      issuedDate: true,
      expiresAt: true,
      renewalReferenceDate: true,
    },
  },
  history: {
    include: { actor: { select: { id: true, name: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  },
} satisfies Prisma.ItseRequestInclude;

export type ItseRequestResponseRecord = Prisma.ItseRequestGetPayload<{
  include: typeof itseRequestResponseInclude;
}>;

export interface ItseRequestPersonDto {
  id: number;
  name: string;
  email: string;
}

export interface ItseRequestDocumentDto {
  id: number;
  documentType: DocumentType;
  version: number;
  documentRequirementId: number | null;
  observationLiftingId?: number | null;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: Date;
}

export interface DocumentObservationDto {
  id: number;
  targetField: string;
  defect: string;
  requestedCorrection: string;
  resolutionStatus: DocumentObservationStatus;
  resolutionNote: string | null;
  resolvedAt: Date | null;
  author: ItseRequestPersonDto | null;
  resolvedBy: ItseRequestPersonDto | null;
  createdAt: Date;
}

export interface DocumentRequirementDto {
  id: number;
  status: DocumentRequirementStatus;
  summary: string | null;
  publishedAt: Date;
  dueAt: Date;
  createdBy: ItseRequestPersonDto | null;
  responseText: string | null;
  respondedAt: Date | null;
  respondedBy: ItseRequestPersonDto | null;
  isLate: boolean;
  resolutionSummary: string | null;
  resolvedAt: Date | null;
  resolvedBy: ItseRequestPersonDto | null;
  observations: DocumentObservationDto[];
}

export interface ObservationLiftingItemDto {
  id: number;
  itemCode: string;
  itemLabel: string;
  originalDetail: string;
  applicantResponse: string | null;
  outcome: LiftingItemOutcome;
  verificationNote: string | null;
  verificationMode: LiftingVerificationMode | null;
  evidenceSummary: string | null;
  verifiedAt: Date | null;
  verifiedBy: ItseRequestPersonDto | null;
  createdAt: Date;
}

export interface ObservationLiftingDto {
  id: number;
  status: ObservationLiftingStatus;
  grantedBusinessDays: number;
  publishedAt: Date;
  dueAt: Date;
  originVisitId: number | null;
  createdBy: ItseRequestPersonDto | null;
  responseNote: string | null;
  respondedAt: Date | null;
  respondedBy: ItseRequestPersonDto | null;
  isLate: boolean;
  verificationMode: LiftingVerificationMode | null;
  verificationStartedAt: Date | null;
  verificationStartedBy: ItseRequestPersonDto | null;
  verificationVisitId: number | null;
  resolutionSummary: string | null;
  resolvedAt: Date | null;
  resolvedBy: ItseRequestPersonDto | null;
  items: ObservationLiftingItemDto[];
  documents: ItseRequestDocumentDto[];
}

export interface InspectionVisitDto {
  id: number;
  itseRequestId: number;
  inspectorId: number;
  visitType: VisitType;
  status: VisitStatus;
  scheduledDate: Date;
  startTime: string;
  endTime: string;
  address: string;
  notes: string | null;
  cancelReason: string | null;
  originVisitId: number | null;
  suspensionCause: VisitSuspensionCause | null;
  suspensionDetail: string | null;
  suspensionActaNumber: string | null;
  suspendedAt: Date | null;
  suggestedResumeDate: Date | null;
  suspensionRequiresClosure: boolean;
  resumptionCommunication: string | null;
  createdAt: Date;
  inspector: ItseRequestPersonDto;
  scheduledBy: ItseRequestPersonDto | null;
  suspendedBy: ItseRequestPersonDto | null;
}

export interface InspectionPhotoDto {
  id: number;
  visitId: number | null;
  itemCode: string | null;
  caption: string;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: Date;
  uploadedBy: ItseRequestPersonDto | null;
}

export interface InspectionSyncConflictDto {
  id: number;
  clientOperationId: string;
  visitId: number | null;
  operationType: InspectionSyncOperationType;
  status: InspectionSyncStatus;
  baseRevision: number | null;
  clientRecordedAt: Date;
  receivedAt: Date;
  conflictReason: string | null;
  resolvedAt: Date | null;
  resolutionNote: string | null;
  actor: ItseRequestPersonDto;
  resolvedBy: ItseRequestPersonDto | null;
}

export interface TechnicalReportSummaryDto {
  id: number;
  version: number;
  reportNumber: string;
  result: InspectionResult;
  sha256: string;
  photoCount: number;
  generatedAt: Date;
  generatedBy: ItseRequestPersonDto | null;
}

export interface ConclusionDocumentSummaryDto {
  id: number;
  documentNumber: string;
  route: ConclusionRoute;
  outcome: ItseRequestResponseRecord['status'];
  motivation: string;
  technicalReportId: number | null;
  issuedAt: Date;
  issuedBy: ItseRequestPersonDto | null;
}

export interface ItseCertificateSummaryDto {
  id: number;
  certificateNumber: string;
  verificationCode: string;
  version: number;
  issuedAt: Date;
  issuedDate: Date;
  expiresAt: Date;
  renewalReferenceDate: Date;
}

export interface ItseRequestPaymentDto {
  id: number;
  receiptNumber: string;
  amount: number;
  procedureCode: ItseProcedureCode | null;
  status: PaymentStatus;
  paymentDate: Date;
  annulledAt: Date | null;
  annulmentReason: string | null;
  createdAt: Date;
}

export interface ItseRequestHistoryDto {
  id: number;
  action: string;
  description: string;
  fromStatus: ItseRequestResponseRecord['status'] | null;
  toStatus: ItseRequestResponseRecord['status'] | null;
  createdAt: Date;
  actor: { id: number; name: string } | null;
}

export interface ItseRequestResponseDto {
  procedureCode: ItseProcedureCode | null;
  riskLevel: RiskLevel | null;
  riskCriterion: string | null;
  riskClassifiedAt: Date | null;
  riskClassifiedBy: ItseRequestPersonDto | null;
  applicationCase: ItseApplicationCase | null;
  establishmentFunctions: EstablishmentFunction[];
  id: number;
  title: string;
  description: string;
  status: ItseRequestResponseRecord['status'];
  createdAt: Date;
  updatedAt: Date;
  startedAt: Date | null;
  dueAt: Date | null;
  expedienteNumber: string | null;
  submittedAt: Date | null;
  hasCargo: boolean;
  applicantName: string | null;
  applicantCondition: ApplicantCondition | null;
  applicantAddress: string | null;
  applicantDocumentType: string | null;
  applicantDocumentNumber: string | null;
  applicantEmail: string | null;
  applicantPhone: string | null;
  applicantPhoneCountry: string | null;
  establishmentBusinessName: string | null;
  establishmentRuc: string | null;
  establishmentAddress: string | null;
  establishmentReference: string | null;
  establishmentLocality: string | null;
  establishmentDistrict: string | null;
  establishmentActivity: string | null;
  establishmentOpeningHours: string | null;
  establishmentArea: number | null;
  establishmentFloorCount: number | null;
  establishmentOperatingFloors: string | null;
  establishmentRiskDeclaration: Prisma.JsonValue | null;
  riskAssessment: RiskMatrixAssessment | null;
  inspectionResult: ItseRequestResponseRecord['inspectionResult'];
  inspectionObservation: string | null;
  inspectionRespondedAt: Date | null;
  inspectionChecklist: Prisma.JsonValue | null;
  inspectionCatalog: Prisma.JsonValue | null;
  inspectionRevision: number;
  pendingSyncConflictsCount: number;
  syncConflicts: InspectionSyncConflictDto[];
  inspectionPhotos: InspectionPhotoDto[];
  latestTechnicalReport: TechnicalReportSummaryDto | null;
  technicalReportsCount: number;
  conclusionDocument: ConclusionDocumentSummaryDto | null;
  certificate: ItseCertificateSummaryDto | null;
  reviewObservation: string | null;
  reviewCategories: string[];
  subsanationNote: string | null;
  subsanationSubmittedAt: Date | null;
  documentRequirement: DocumentRequirementDto | null;
  observationLifting: ObservationLiftingDto | null;
  visits: InspectionVisitDto[];
  activeVisit: InspectionVisitDto | null;
  inspectorId: number | null;
  user: ItseRequestPersonDto;
  inspector: ItseRequestPersonDto | null;
  payment: ItseRequestPaymentDto | null;
  payments: ItseRequestPaymentDto[];
  documents: ItseRequestDocumentDto[];
  history: ItseRequestHistoryDto[];
}

export function toItseRequestResponseDto(
  request: ItseRequestResponseRecord,
): ItseRequestResponseDto {
  const activePayment =
    request.payments.find(
      (item) => item.status === PaymentStatus.REGISTRADO,
    ) ?? null;
  const visits = request.visits ?? [];
  const activeVisit =
    visits.find(
      (visit) =>
        visit.status === VisitStatus.PROGRAMADA ||
        visit.status === VisitStatus.INICIADA,
    ) ?? null;
  return {
    procedureCode: request.procedureCode,
    riskLevel: request.riskLevel,
    riskCriterion: request.riskCriterion,
    riskClassifiedAt: request.riskClassifiedAt,
    riskClassifiedBy: request.riskClassifiedBy,
    applicationCase: request.applicationCase,
    establishmentFunctions: request.establishmentFunctions,
    id: request.id,
    title: request.title,
    description: request.description,
    status: request.status,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
    startedAt: request.startedAt,
    dueAt: request.dueAt,
    expedienteNumber: request.expedienteNumber,
    submittedAt: request.submittedAt,
    hasCargo: Boolean(request.expedienteNumber || request.submittedAt),
    applicantName: request.applicantName,
    applicantCondition: request.applicantCondition,
    applicantAddress: request.applicantAddress,
    applicantDocumentType: request.applicantDocumentType,
    applicantDocumentNumber: request.applicantDocumentNumber,
    applicantEmail: request.applicantEmail,
    applicantPhone: request.applicantPhone,
    applicantPhoneCountry: request.applicantPhoneCountry,
    establishmentBusinessName: request.establishmentBusinessName,
    establishmentRuc: request.establishmentRuc,
    establishmentAddress: request.establishmentAddress,
    establishmentReference: request.establishmentReference,
    establishmentLocality: request.establishmentLocality,
    establishmentDistrict: request.establishmentDistrict,
    establishmentActivity: request.establishmentActivity,
    establishmentOpeningHours: request.establishmentOpeningHours,
    establishmentArea: request.establishmentArea,
    establishmentFloorCount: request.establishmentFloorCount,
    establishmentOperatingFloors: request.establishmentOperatingFloors,
    establishmentRiskDeclaration: request.establishmentRiskDeclaration,
    riskAssessment: evaluateRiskMatrix(request.establishmentRiskDeclaration),
    inspectionResult: request.inspectionResult,
    inspectionObservation: request.inspectionObservation,
    inspectionRespondedAt: request.inspectionRespondedAt,
    inspectionChecklist: request.inspectionChecklist,
    inspectionCatalog: request.inspectionCatalogDraft ?? null,
    inspectionRevision: request.inspectionRevision ?? 0,
    pendingSyncConflictsCount: (request.syncOperations ?? []).length,
    syncConflicts: request.syncOperations ?? [],
    inspectionPhotos: request.inspectionPhotos ?? [],
    latestTechnicalReport: request.technicalReports?.[0] ?? null,
    technicalReportsCount: request.technicalReports?.length ?? 0,
    conclusionDocument: request.conclusionDocument ?? null,
    certificate: request.certificate ?? null,
    reviewObservation: request.reviewObservation,
    reviewCategories: request.reviewCategories,
    subsanationNote: request.subsanationNote,
    subsanationSubmittedAt: request.subsanationSubmittedAt,
    documentRequirement: request.documentRequirement ?? null,
    observationLifting: request.observationLifting ?? null,
    visits,
    activeVisit,
    inspectorId: request.inspectorId,
    user: request.user,
    inspector: request.inspector,
    payment: activePayment,
    payments: request.payments,
    documents: request.documents,
    history: request.history,
  };
}
