import type { applicationCaseOptions, establishmentFunctionOptions } from '../itse-options';

export const Role = {
  ADMINISTRADO: 'ADMINISTRADO',
  INSPECTOR: 'INSPECTOR',
  FUNCIONARIO: 'FUNCIONARIO',
  ADMIN: 'ADMIN',
} as const;

export type Role = (typeof Role)[keyof typeof Role];

export const RequestStatus = {
  BORRADOR: 'BORRADOR',
  POR_CLASIFICAR: 'POR_CLASIFICAR',
  PENDIENTE_PAGO: 'PENDIENTE_PAGO',
  PENDIENTE: 'PENDIENTE',
  SUBSANACION_DOCUMENTAL: 'SUBSANACION_DOCUMENTAL',
  DOCUMENTOS_SUBSANADOS: 'DOCUMENTOS_SUBSANADOS',
  EN_REVISION: 'EN_REVISION',
  OBSERVADO: 'OBSERVADO',
  LEVANTAMIENTO_PRESENTADO: 'LEVANTAMIENTO_PRESENTADO',
  EN_VERIFICACION: 'EN_VERIFICACION',
  APROBADO: 'APROBADO',
  RECHAZADO: 'RECHAZADO',
} as const;

export type RequestStatus = (typeof RequestStatus)[keyof typeof RequestStatus];
export type RiskLevel = 'BAJO' | 'MEDIO' | 'ALTO' | 'MUY_ALTO';
export type RiskAdditionalFactorCode = 'GLP_OR_FUEL' | 'BOILER';
export type InspectionChecklistStatus = 'CUMPLE' | 'NO_CUMPLE' | 'NO_APLICA';
export type InspectionCatalogBlock =
  | 'INCENDIO'
  | 'COLAPSO'
  | 'OTROS_RIESGOS'
  | 'OBSERVACIONES_MENORES';
export type ApplicantConformity = 'CONFORME' | 'DISCONFORME' | 'NO_PRESENTE';
export type DeliveryReceiptStatus = 'ENTREGADO' | 'IMPOSIBLE_ENTREGAR';

export interface InspectionChecklistItem {
  code: string;
  status: InspectionChecklistStatus;
  detail?: string | null;
}

export interface InspectionCatalogItemAnswer {
  code: string;
  status: InspectionChecklistStatus;
  detail: string | null;
  noPhotoReason: string | null;
}

export interface InspectionCatalogPayload {
  catalogVersion: 'CAT-ITSE-POST-2018';
  preChecks: {
    riskMatchesEstablishment: boolean | null;
    establishmentImplemented: boolean | null;
  };
  items: InspectionCatalogItemAnswer[];
  outcome: {
    applicantConformity: ApplicantConformity | null;
    deliveryReceiptStatus: DeliveryReceiptStatus | null;
    deliveryReceiptNote: string | null;
    panelNoPhotoReason: string | null;
    compliesRelevantSafety: boolean | null;
    hasMinorObservations: boolean | null;
  };
}

export type ConclusionRoute =
  | 'ORDINARIO_FAVORABLE'
  | 'ORDINARIO_DESFAVORABLE'
  | 'CIERRE_DOCUMENTAL'
  | 'CIERRE_RIESGO_FUERA_ALCANCE'
  | 'CIERRE_ANTICIPADO_CAMPO';

export interface TechnicalReportSummary {
  id: number;
  version: number;
  reportNumber: string;
  result: 'CONFORME' | 'CON_OBSERVACIONES';
  sha256: string;
  photoCount: number;
  generatedAt: string;
  generatedBy?: Pick<User, 'id' | 'name' | 'email'> | null;
}

export interface ConclusionDocumentSummary {
  id: number;
  documentNumber: string;
  route: ConclusionRoute;
  outcome: RequestStatus;
  motivation: string;
  technicalReportId: number | null;
  issuedAt: string;
  issuedBy?: Pick<User, 'id' | 'name' | 'email'> | null;
}

export interface ItseCertificateSummary {
  id: number;
  certificateNumber: string;
  verificationCode: string;
  version: number;
  issuedAt: string;
  issuedDate: string;
  expiresAt: string;
  renewalReferenceDate: string;
}

export interface InspectionPhoto {
  id: number;
  visitId?: number | null;
  itemCode?: string | null;
  caption: string;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
  uploadedBy?: Pick<User, 'id' | 'name' | 'email'> | null;
}

export type InspectionSyncOperationType = 'SAVE_DRAFT' | 'UPLOAD_PHOTO';
export type InspectionSyncStatus = 'APLICADO' | 'CONFLICTO' | 'DESCARTADO';

export interface InspectionSyncConflict {
  id: number;
  clientOperationId: string;
  visitId: number | null;
  operationType: InspectionSyncOperationType;
  status: InspectionSyncStatus;
  baseRevision: number | null;
  clientRecordedAt: string;
  receivedAt: string;
  conflictReason: string | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
  actor: Pick<User, 'id' | 'name' | 'email'>;
  resolvedBy?: Pick<User, 'id' | 'name' | 'email'> | null;
}

export interface RiskMatrixMatchedCriterion {
  code: string;
  fire: RiskLevel;
  collapse: RiskLevel;
}

export interface RiskMatrixAssessment {
  fireRisk: RiskLevel;
  collapseRisk: RiskLevel;
  suggestedRiskLevel: RiskLevel;
  suggestedProcedureCode: ItseProcedureCode | null;
  matchedCriteria: RiskMatrixMatchedCriterion[];
  additionalFactorsTriggered: RiskAdditionalFactorCode[];
  suggestedCriterion: string;
}

export interface InspectorOption {
  id: number;
  name: string;
  activeAssignments: number;
}

export type VisitType = 'INICIAL' | 'CONTINUACION' | 'VERIFICACION_LEVANTAMIENTO';
export type VisitStatus = 'PROGRAMADA' | 'INICIADA' | 'SUSPENDIDA' | 'FINALIZADA' | 'CANCELADA';
export type VisitSuspensionCause =
  | 'AUSENCIA_ADMINISTRADO'
  | 'COMPLEJIDAD_ESTABLECIMIENTO'
  | 'IMPEDIMENTO_VERIFICACION'
  | 'CASO_FORTUITO_FUERZA_MAYOR';

export interface InspectionVisit {
  id: number;
  itseRequestId: number;
  inspectorId: number;
  visitType: VisitType;
  status: VisitStatus;
  scheduledDate: string;
  startTime: string;
  endTime: string;
  address: string;
  notes: string | null;
  cancelReason: string | null;
  originVisitId: number | null;
  suspensionCause?: VisitSuspensionCause | null;
  suspensionDetail?: string | null;
  suspensionActaNumber?: string | null;
  suspendedAt?: string | null;
  suggestedResumeDate?: string | null;
  suspensionRequiresClosure?: boolean;
  resumptionCommunication?: string | null;
  createdAt: string;
  inspector: Pick<User, 'id' | 'name' | 'email'>;
  scheduledBy?: Pick<User, 'id' | 'name' | 'email'> | null;
  suspendedBy?: Pick<User, 'id' | 'name' | 'email'> | null;
}

export interface InspectorScheduleSlot {
  id: number;
  itseRequestId: number;
  expedienteNumber: string | null;
  requestTitle: string;
  scheduledDate: string;
  startTime: string;
  endTime: string;
  visitType: VisitType;
  status: VisitStatus;
}

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
}

export interface ApplicantProfile {
  id: number;
  name: string;
  email: string;
  documentType: 'DNI' | 'CE' | null;
  documentNumber: string | null;
  address: string | null;
  phone: string | null;
  phoneCountry: string | null;
}

export interface AdminUser extends User {
  createdAt: string;
}

export interface AuthResponse {
  message: string;
  token: {
    access_token: string;
  };
  user: User;
}

export type ItseProcedureCode = 'SIG_ITSE_B' | 'SIG_ITSE_M';

export interface Payment {
  id: number;
  receiptNumber: string;
  amount: number;
  procedureCode?: ItseProcedureCode | null;
  status?: 'REGISTRADO' | 'ANULADO';
  paymentDate: string;
  annulledAt?: string | null;
  annulmentReason?: string | null;
  createdAt?: string;
}

export type DocumentRequirementStatus =
  | 'ABIERTO'
  | 'RESPONDIDO'
  | 'ACEPTADO'
  | 'RECHAZADO'
  | 'VENCIDO_CERRADO';

export type DocumentObservationStatus = 'PENDIENTE' | 'ACEPTADA' | 'MANTENIDA';

export type ObservationLiftingStatus =
  | 'PENDIENTE'
  | 'PRESENTADO'
  | 'EN_VERIFICACION'
  | 'RESUELTO_CONFORME'
  | 'RESUELTO_CON_OBSERVACIONES'
  | 'VENCIDO_CERRADO';

export type LiftingVerificationMode = 'DOCUMENTAL' | 'PRESENCIAL';

export type LiftingItemOutcome = 'PENDIENTE' | 'CUMPLE' | 'NO_CUMPLE';

export interface ObservationLiftingItemSummary {
  id: number;
  itemCode: string;
  itemLabel: string;
  originalDetail: string;
  applicantResponse: string | null;
  outcome: LiftingItemOutcome;
  verificationNote: string | null;
  verificationMode: LiftingVerificationMode | null;
  evidenceSummary: string | null;
  verifiedAt: string | null;
  verifiedBy?: Pick<User, 'id' | 'name' | 'email'> | null;
  createdAt: string;
}

export interface ObservationLiftingSummary {
  id: number;
  status: ObservationLiftingStatus;
  grantedBusinessDays: number;
  publishedAt: string;
  dueAt: string;
  originVisitId: number | null;
  createdBy?: Pick<User, 'id' | 'name' | 'email'> | null;
  responseNote: string | null;
  respondedAt: string | null;
  respondedBy?: Pick<User, 'id' | 'name' | 'email'> | null;
  isLate: boolean;
  verificationMode: LiftingVerificationMode | null;
  verificationStartedAt: string | null;
  verificationStartedBy?: Pick<User, 'id' | 'name' | 'email'> | null;
  verificationVisitId: number | null;
  resolutionSummary: string | null;
  resolvedAt: string | null;
  resolvedBy?: Pick<User, 'id' | 'name' | 'email'> | null;
  items: ObservationLiftingItemSummary[];
  documents?: ItseDocument[];
}

export interface DocumentObservation {
  id: number;
  targetField: string;
  defect: string;
  requestedCorrection: string;
  resolutionStatus: DocumentObservationStatus;
  resolutionNote: string | null;
  resolvedAt: string | null;
  author?: Pick<User, 'id' | 'name' | 'email'> | null;
  resolvedBy?: Pick<User, 'id' | 'name' | 'email'> | null;
  createdAt: string;
}

export interface DocumentRequirement {
  id: number;
  status: DocumentRequirementStatus;
  summary: string | null;
  publishedAt: string;
  dueAt: string;
  createdBy?: Pick<User, 'id' | 'name' | 'email'> | null;
  responseText: string | null;
  respondedAt: string | null;
  respondedBy?: Pick<User, 'id' | 'name' | 'email'> | null;
  isLate: boolean;
  resolutionSummary: string | null;
  resolvedAt: string | null;
  resolvedBy?: Pick<User, 'id' | 'name' | 'email'> | null;
  observations: DocumentObservation[];
}

export interface ItseDocument {
  id: number;
  documentType?:
    | 'DECLARACION_JURADA'
    | 'SUBSANACION_DOCUMENTAL'
    | 'LEVANTAMIENTO_OBSERVACIONES'
    | 'OTRO';
  version?: number;
  documentRequirementId?: number | null;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

export interface ItseHistoryEntry {
  id: number;
  action: string;
  description: string;
  fromStatus?: RequestStatus | null;
  toStatus?: RequestStatus | null;
  createdAt: string;
  actor?: Pick<User, 'id' | 'name'> | null;
}

export interface ItseRequest {
  procedureCode?: ItseProcedureCode | null;
  riskLevel?: RiskLevel | null;
  riskCriterion?: string | null;
  riskClassifiedAt?: string | null;
  riskClassifiedBy?: Pick<User, 'id' | 'name' | 'email'> | null;
  applicationCase: (typeof applicationCaseOptions)[number]['value'] | null;
  establishmentFunctions: (typeof establishmentFunctionOptions)[number]['value'][];
  id: number;
  title: string;
  status: RequestStatus;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  dueAt: string | null;
  expedienteNumber?: string | null;
  submittedAt?: string | null;
  hasCargo?: boolean;
  applicantName: string | null;
  applicantCondition: 'PROPIETARIO' | 'REPRESENTANTE_LEGAL' | 'CONDUCTOR_ADMINISTRADOR' | null;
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
  establishmentRiskDeclaration?: {
    version: 'ANITSE_20250528_200';
    criteria: Record<string, 'APLICA' | 'NO_CORRESPONDE'>;
    additionalFactors: { glpOrFuel: boolean | null; boiler: boolean | null };
    declarationAccepted: boolean;
  } | null;
  riskAssessment?: RiskMatrixAssessment | null;
  inspectionResult?: 'CONFORME' | 'CON_OBSERVACIONES' | null;
  inspectionObservation?: string | null;
  inspectionRespondedAt?: string | null;
  inspectionChecklist?: InspectionChecklistItem[] | null;
  inspectionCatalog?: InspectionCatalogPayload | null;
  inspectionRevision?: number;
  pendingSyncConflictsCount?: number;
  syncConflicts?: InspectionSyncConflict[];
  inspectionPhotos?: InspectionPhoto[];
  latestTechnicalReport?: TechnicalReportSummary | null;
  technicalReportsCount?: number;
  conclusionDocument?: ConclusionDocumentSummary | null;
  certificate?: ItseCertificateSummary | null;
  reviewObservation?: string | null;
  reviewCategories?: string[];
  subsanationNote?: string | null;
  subsanationSubmittedAt?: string | null;
  documentRequirement?: DocumentRequirement | null;
  observationLifting?: ObservationLiftingSummary | null;
  visits?: InspectionVisit[];
  activeVisit?: InspectionVisit | null;
  description?: string;
  inspectorId?: number;
  payment?: Payment | null;
  payments?: Payment[];
  documents?: ItseDocument[];
  history?: ItseHistoryEntry[];
  user?: Pick<User, 'id' | 'name' | 'email'>;
  inspector?: Pick<User, 'id' | 'name' | 'email'> | null;
}
