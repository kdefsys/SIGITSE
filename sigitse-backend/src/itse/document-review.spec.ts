import { BadRequestException } from '@nestjs/common';
import { DocumentObservationStatus } from '@prisma/client';
import {
  DOCUMENT_OBSERVATION_TARGETS,
  evaluateDocumentResolution,
  isDocumentResponseLate,
  validateObservationDrafts,
} from './document-review';

describe('document-review (HU-015 / HU-016)', () => {
  it('defines the official document observation targets', () => {
    expect(DOCUMENT_OBSERVATION_TARGETS).toEqual([
      'DECLARACION_JURADA',
      'DATOS_SOLICITANTE',
      'DATOS_ESTABLECIMIENTO',
      'ANEXO_2',
      'PAGO_DERECHO',
      'OTRO_DOCUMENTO',
    ]);
  });

  it('validates observation drafts and rejects empty or invalid targets', () => {
    expect(() => validateObservationDrafts([])).toThrow(BadRequestException);
    expect(() =>
      validateObservationDrafts([
        {
          targetField: 'INVALIDO',
          defect: 'Falta firma',
          requestedCorrection: 'Firmar PDF',
        },
      ]),
    ).toThrow(BadRequestException);
    expect(() =>
      validateObservationDrafts([
        {
          targetField: 'DECLARACION_JURADA',
          defect: '   ',
          requestedCorrection: 'Firmar PDF',
        },
      ]),
    ).toThrow(BadRequestException);

    const valid = validateObservationDrafts([
      {
        targetField: 'DECLARACION_JURADA',
        defect: '  PDF ilegible en la firma  ',
        requestedCorrection: '  Adjuntar Anexo 4 escaneado con firma legible  ',
      },
      {
        targetField: 'DATOS_ESTABLECIMIENTO',
        defect: 'Dirección incompleta',
        requestedCorrection: 'Precisar número municipal del local',
      },
    ]);

    expect(valid).toEqual([
      {
        targetField: 'DECLARACION_JURADA',
        defect: 'PDF ilegible en la firma',
        requestedCorrection: 'Adjuntar Anexo 4 escaneado con firma legible',
      },
      {
        targetField: 'DATOS_ESTABLECIMIENTO',
        defect: 'Dirección incompleta',
        requestedCorrection: 'Precisar número municipal del local',
      },
    ]);
  });

  it('detects late document subsanation using America/Lima calendar day', () => {
    const dueAt = new Date('2026-12-22T00:00:00.000Z');
    // 2026-12-23T04:59:59Z -> 2026-12-22 23:59:59 in America/Lima (on time)
    expect(isDocumentResponseLate(new Date('2026-12-23T04:59:59.000Z'), dueAt)).toBe(false);
    // 2026-12-23T05:00:00Z -> 2026-12-23 00:00:00 in America/Lima (late)
    expect(isDocumentResponseLate(new Date('2026-12-23T05:00:00.000Z'), dueAt)).toBe(true);
  });

  it('requires complete resolution decisions matching all original observations without duplicates', () => {
    expect(() =>
      evaluateDocumentResolution(
        [10, 11],
        [
          {
            observationId: 10,
            status: DocumentObservationStatus.ACEPTADA,
            resolutionNote: 'Conforme',
          },
        ],
      ),
    ).toThrow(BadRequestException);

    expect(() =>
      evaluateDocumentResolution(
        [10, 11],
        [
          {
            observationId: 10,
            status: DocumentObservationStatus.ACEPTADA,
            resolutionNote: 'Conforme',
          },
          {
            observationId: 10,
            status: DocumentObservationStatus.ACEPTADA,
            resolutionNote: 'Duplicada',
          },
        ],
      ),
    ).toThrow(BadRequestException);

    expect(() =>
      evaluateDocumentResolution(
        [10, 11],
        [
          {
            observationId: 10,
            status: DocumentObservationStatus.ACEPTADA,
            resolutionNote: '   ',
          },
          {
            observationId: 11,
            status: DocumentObservationStatus.ACEPTADA,
            resolutionNote: 'Conforme',
          },
        ],
      ),
    ).toThrow(BadRequestException);

    const accepted = evaluateDocumentResolution(
      [10, 11],
      [
        {
          observationId: 10,
          status: DocumentObservationStatus.ACEPTADA,
          resolutionNote: '  Se adjuntó Anexo 4 legible. ',
        },
        {
          observationId: 11,
          status: DocumentObservationStatus.ACEPTADA,
          resolutionNote: 'Se precisó numeración.',
        },
      ],
    );
    expect(accepted.allAccepted).toBe(true);
    expect(accepted.keptCount).toBe(0);

    const partial = evaluateDocumentResolution(
      [10, 11],
      [
        {
          observationId: 10,
          status: DocumentObservationStatus.ACEPTADA,
          resolutionNote: 'Subsanado.',
        },
        {
          observationId: 11,
          status: DocumentObservationStatus.MANTENIDA,
          resolutionNote: 'No acreditó la numeración correcta.',
        },
      ],
    );
    expect(partial.allAccepted).toBe(false);
    expect(partial.keptCount).toBe(1);
  });
});
