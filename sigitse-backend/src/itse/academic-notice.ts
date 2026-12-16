import { resolve } from 'path';

export const ACADEMIC_WATERMARK =
  'DEMOSTRACIÓN ACADÉMICA — SIN VALIDEZ ADMINISTRATIVA';

export const ACADEMIC_PRIVACY_SUMMARY =
  'Prototipo académico sin validez administrativa. Usa datos ficticios; la información y los documentos adjuntos solo se muestran a los roles autorizados del trámite.';

export type ReferenceFormatCode =
  | 'anexo-2'
  | 'anexo-3'
  | 'anexo-4'
  | 'anexo-6'
  | 'anexo-6a';

export interface ReferenceFormatDescriptor {
  code: ReferenceFormatCode;
  title: string;
  description: string;
  filename: string;
  filePath: string;
}

const FORMATS_DIR = resolve(process.cwd(), 'assets', 'formats');

export const REFERENCE_FORMATS: readonly ReferenceFormatDescriptor[] = [
  {
    code: 'anexo-2',
    title: 'Anexo 2 · Información para la determinación del riesgo',
    description:
      'Formato referencial de características del establecimiento y factores adicionales.',
    filename: 'anexo-2-riesgo.pdf',
    filePath: resolve(FORMATS_DIR, 'anexo-2-riesgo.pdf'),
  },
  {
    code: 'anexo-3',
    title: 'Anexo 3 · Reporte de nivel de riesgo del establecimiento',
    description:
      'Formato referencial utilizado por la autoridad para clasificar el nivel de riesgo.',
    filename: 'anexo-3-reporte-riesgo.pdf',
    filePath: resolve(FORMATS_DIR, 'anexo-3-reporte-riesgo.pdf'),
  },
  {
    code: 'anexo-4',
    title: 'Anexo 4 · Declaración Jurada de Cumplimiento de Condiciones de Seguridad',
    description:
      'Formato oficial descargable para completar, firmar y adjuntar en PDF en la solicitud.',
    filename: 'anexo-4-declaracion-jurada.pdf',
    filePath: resolve(FORMATS_DIR, 'anexo-4-declaracion-jurada.pdf'),
  },
  {
    code: 'anexo-6',
    title: 'Anexo 6 · Informe de verificación de condiciones de seguridad',
    description: 'Formato referencial del informe de inspección ITSE posterior.',
    filename: 'anexo-6-informe-itse.pdf',
    filePath: resolve(FORMATS_DIR, 'anexo-6-informe-itse.pdf'),
  },
  {
    code: 'anexo-6a',
    title: 'Anexo 6a · Verificación de la Declaración Jurada (ITSE posterior)',
    description: 'Lista de verificación referencial para diligencia ITSE posterior.',
    filename: 'anexo-6a-verificacion.pdf',
    filePath: resolve(FORMATS_DIR, 'anexo-6a-verificacion.pdf'),
  },
] as const;

export function listReferenceFormats() {
  return {
    academicNotice: ACADEMIC_WATERMARK,
    formats: REFERENCE_FORMATS.map(({ code, title, description, filename }) => ({
      code,
      title,
      description,
      filename,
    })),
  };
}

export function resolveReferenceFormat(
  code: string,
): ReferenceFormatDescriptor | undefined {
  return REFERENCE_FORMATS.find((item) => item.code === code);
}

export function buildAcademicDocumentBanner() {
  return {
    header: ACADEMIC_WATERMARK,
    watermark: ACADEMIC_WATERMARK,
    disclaimer: ACADEMIC_PRIVACY_SUMMARY,
  };
}
