import { BadRequestException } from '@nestjs/common';
import { open, unlink } from 'fs/promises';
import { extname } from 'path';

export const MAX_PDF_SIZE_BYTES = 10 * 1024 * 1024;
const PDF_SIGNATURE = '%PDF-';

export async function removeUploadedFile(path?: string): Promise<void> {
  if (!path) return;
  await unlink(path).catch(() => undefined);
}

export async function validatePdfFile(file: Express.Multer.File): Promise<void> {
  const reject = async (message: string): Promise<never> => {
    await removeUploadedFile(file.path);
    throw new BadRequestException(message);
  };

  const extension = extname(file.originalname || '').toLowerCase();
  if (extension !== '.pdf' || file.mimetype !== 'application/pdf') {
    await reject('La declaración jurada debe ser un archivo PDF válido.');
  }

  if (file.size <= 0 || file.size > MAX_PDF_SIZE_BYTES) {
    await reject('La declaración jurada en PDF no debe superar los 10 MB.');
  }

  try {
    const handle = await open(file.path, 'r');
    try {
      const buffer = Buffer.alloc(PDF_SIGNATURE.length);
      const { bytesRead } = await handle.read(
        buffer,
        0,
        PDF_SIGNATURE.length,
        0,
      );
      if (
        bytesRead < PDF_SIGNATURE.length ||
        buffer.toString('ascii') !== PDF_SIGNATURE
      ) {
        await reject(
          'El archivo no corresponde a un documento PDF válido.',
        );
      }
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    await reject('No se pudo validar el archivo PDF cargado.');
  }
}
