import { BadRequestException } from '@nestjs/common';
import { DocumentObservationStatus } from '@prisma/client';
import { limaDate } from './business-calendar';

export const DOCUMENT_OBSERVATION_TARGETS = [
  'DECLARACION_JURADA',
  'DATOS_SOLICITANTE',
  'DATOS_ESTABLECIMIENTO',
  'ANEXO_2',
  'PAGO_DERECHO',
  'OTRO_DOCUMENTO',
] as const;

export type DocumentObservationTarget =
  (typeof DOCUMENT_OBSERVATION_TARGETS)[number];

export const DOCUMENT_OBSERVATION_TARGET_LABELS: Record<
  DocumentObservationTarget,
  string
> = {
  DECLARACION_JURADA: 'Declaración Jurada (Anexo 4)',
  DATOS_SOLICITANTE: 'Datos del solicitante',
  DATOS_ESTABLECIMIENTO: 'Datos del establecimiento',
  ANEXO_2: 'Declaración Anexo 2 (características)',
  PAGO_DERECHO: 'Pago por derecho de trámite',
  OTRO_DOCUMENTO: 'Otro documento o requisito',
};

const VALID_TARGETS = new Set<string>(DOCUMENT_OBSERVATION_TARGETS);

export interface ObservationDraftInput {
  targetField: string;
  defect: string;
  requestedCorrection: string;
}

export interface ValidatedObservationDraft {
  targetField: DocumentObservationTarget;
  defect: string;
  requestedCorrection: string;
}

export interface ObservationDecisionInput {
  observationId: number;
  status: DocumentObservationStatus;
  resolutionNote: string;
}

export interface ValidatedObservationDecision {
  observationId: number;
  status: 'ACEPTADA' | 'MANTENIDA';
  resolutionNote: string;
}

export function getDocumentObservationTargetLabel(target: string): string {
  if (VALID_TARGETS.has(target)) {
    return DOCUMENT_OBSERVATION_TARGET_LABELS[
      target as DocumentObservationTarget
    ];
  }
  return target;
}

export function validateObservationDrafts(
  items: readonly ObservationDraftInput[],
): ValidatedObservationDraft[] {
  if (!Array.isArray(items) || items.length === 0) {
    throw new BadRequestException(
      'Debes registrar al menos una observación documental.',
    );
  }
  if (items.length > 20) {
    throw new BadRequestException(
      'Se admite un máximo de 20 observaciones documentales por requerimiento.',
    );
  }

  return items.map((item, index) => {
    const target = item.targetField?.trim();
    if (!target || !VALID_TARGETS.has(target)) {
      throw new BadRequestException(
        `El campo o documento observado de la fila ${index + 1} no es válido.`,
      );
    }
    const defect = item.defect?.trim();
    if (!defect) {
      throw new BadRequestException(
        `Indica el defecto detectado en la observación ${index + 1}.`,
      );
    }
    const requestedCorrection = item.requestedCorrection?.trim();
    if (!requestedCorrection) {
      throw new BadRequestException(
        `Indica la corrección solicitada en la observación ${index + 1}.`,
      );
    }
    return {
      targetField: target as DocumentObservationTarget,
      defect,
      requestedCorrection,
    };
  });
}

export function isDocumentResponseLate(respondedAt: Date, dueAt: Date): boolean {
  return limaDate(respondedAt) > dueAt.toISOString().slice(0, 10);
}

export function evaluateDocumentResolution(
  originalObservationIds: readonly number[],
  decisions: readonly ObservationDecisionInput[],
): {
  decisions: ValidatedObservationDecision[];
  allAccepted: boolean;
  keptCount: number;
} {
  if (originalObservationIds.length === 0) {
    throw new BadRequestException(
      'El requerimiento documental no tiene observaciones registradas.',
    );
  }
  if (!Array.isArray(decisions) || decisions.length === 0) {
    throw new BadRequestException(
      'Debes pronunciarte sobre cada observación original del requerimiento.',
    );
  }

  const expectedIds = new Set(originalObservationIds);
  const seen = new Set<number>();
  const validated: ValidatedObservationDecision[] = [];

  for (const decision of decisions) {
    if (!expectedIds.has(decision.observationId)) {
      throw new BadRequestException(
        `La observación #${decision.observationId} no pertenece a este requerimiento.`,
      );
    }
    if (seen.has(decision.observationId)) {
      throw new BadRequestException(
        `La observación #${decision.observationId} está repetida en la resolución.`,
      );
    }
    if (
      decision.status !== DocumentObservationStatus.ACEPTADA &&
      decision.status !== DocumentObservationStatus.MANTENIDA
    ) {
      throw new BadRequestException(
        'Cada observación debe resolverse como ACEPTADA o MANTENIDA.',
      );
    }
    const resolutionNote = decision.resolutionNote?.trim();
    if (!resolutionNote) {
      throw new BadRequestException(
        `Indica la motivación para la observación #${decision.observationId}.`,
      );
    }
    seen.add(decision.observationId);
    validated.push({
      observationId: decision.observationId,
      status: decision.status,
      resolutionNote,
    });
  }

  if (seen.size !== expectedIds.size) {
    throw new BadRequestException(
      'Debes resolver todas las observaciones originales sin omitir ninguna.',
    );
  }

  const keptCount = validated.filter(
    (item) => item.status === DocumentObservationStatus.MANTENIDA,
  ).length;
  return {
    decisions: validated,
    allAccepted: keptCount === 0,
    keptCount,
  };
}
