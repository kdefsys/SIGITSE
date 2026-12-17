import { BadRequestException } from '@nestjs/common';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  MAX_PHOTO_SIZE_BYTES,
  validateImageFile,
} from './image-validation';

describe('image-validation (HU-020)', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) rmSync(dir, { recursive: true, force: true });
    }
  });

  const makeTempFile = (
    name: string,
    bytes: Buffer,
    mimetype: string,
    sizeOverride?: number,
  ): Express.Multer.File => {
    const dir = mkdtempSync(join(tmpdir(), 'sigitse-img-'));
    tempDirs.push(dir);
    const filePath = join(dir, name);
    writeFileSync(filePath, bytes);
    return {
      fieldname: 'file',
      originalname: name,
      encoding: '7bit',
      mimetype,
      destination: dir,
      filename: name,
      path: filePath,
      size: sizeOverride ?? bytes.length,
    } as Express.Multer.File;
  };

  it('accepts genuine JPEG and PNG files up to 5 MB', async () => {
    const validPng = makeTempFile(
      'evidencia.png',
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
      'image/png',
    );
    await expect(validateImageFile(validPng)).resolves.toBeUndefined();

    const validJpg = makeTempFile(
      'evidencia.jpg',
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
      'image/jpeg',
    );
    await expect(validateImageFile(validJpg)).resolves.toBeUndefined();
  });

  it('rejects oversized, spoofed, or mismatched-signature images and deletes them', async () => {
    const spoofedJpg = makeTempFile(
      'falsa.jpg',
      Buffer.from('%PDF-1.4\n%%EOF\n'),
      'image/jpeg',
    );
    await expect(validateImageFile(spoofedJpg)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(existsSync(spoofedJpg.path)).toBe(false);

    const pngNamedAsJpg = makeTempFile(
      'mismatched.jpg',
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      'image/jpeg',
    );
    await expect(validateImageFile(pngNamedAsJpg)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(existsSync(pngNamedAsJpg.path)).toBe(false);

    const emptyPng = makeTempFile('vacia.png', Buffer.alloc(0), 'image/png', 0);
    await expect(validateImageFile(emptyPng)).rejects.toThrow(
      'El archivo de imagen está vacío.',
    );
    expect(existsSync(emptyPng.path)).toBe(false);

    const oversized = makeTempFile(
      'grande.png',
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      'image/png',
      MAX_PHOTO_SIZE_BYTES + 1,
    );
    await expect(validateImageFile(oversized)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(existsSync(oversized.path)).toBe(false);
  });
});
