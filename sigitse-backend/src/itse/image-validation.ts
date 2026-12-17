import { BadRequestException } from '@nestjs/common';
import { open } from 'fs/promises';
import { extname } from 'path';
import { removeUploadedFile } from './pdf-validation';

export const MAX_PHOTO_SIZE_BYTES = 5 * 1024 * 1024;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_PREFIX = Buffer.from([0xff, 0xd8, 0xff]);

export async function validateImageFile(
  file: Express.Multer.File,
): Promise<void> {
  const reject = async (message: string): Promise<never> => {
    await removeUploadedFile(file.path);
    throw new BadRequestException(message);
  };

  const extension = extname(file.originalname || '').toLowerCase();
  const isJpegExt = extension === '.jpg' || extension === '.jpeg';
  const isPngExt = extension === '.png';

  if (
    (!isJpegExt && !isPngExt) ||
    (isJpegExt && file.mimetype !== 'image/jpeg') ||
    (isPngExt && file.mimetype !== 'image/png')
  ) {
    await reject('La fotografía debe ser un archivo JPEG o PNG válido.');
  }

  if (file.size <= 0) {
    await reject('El archivo de imagen está vacío.');
  }

  if (file.size > MAX_PHOTO_SIZE_BYTES) {
    await reject('La fotografía no debe superar los 5 MB.');
  }

  try {
    const handle = await open(file.path, 'r');
    try {
      const header = Buffer.alloc(8);
      const { bytesRead } = await handle.read(header, 0, 8, 0);
      if (isPngExt) {
        if (bytesRead < 8 || !header.subarray(0, 8).equals(PNG_SIGNATURE)) {
          await reject('El archivo no corresponde a una imagen PNG válida.');
        }
      } else if (bytesRead < 3 || !header.subarray(0, 3).equals(JPEG_PREFIX)) {
        await reject('El archivo no corresponde a una imagen JPEG válida.');
      }
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    await reject('No se pudo validar la imagen cargada.');
  }
}
