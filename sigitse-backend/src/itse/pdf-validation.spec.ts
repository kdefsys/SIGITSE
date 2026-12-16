import { BadRequestException } from '@nestjs/common';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  ACADEMIC_WATERMARK,
  buildAcademicDocumentBanner,
  listReferenceFormats,
  resolveReferenceFormat,
} from './academic-notice';
import { MAX_PDF_SIZE_BYTES, validatePdfFile } from './pdf-validation';

function makeFile(overrides: Partial<Express.Multer.File>): Express.Multer.File {
  return {
    fieldname: 'file',
    originalname: 'declaracion.pdf',
    encoding: '7bit',
    mimetype: 'application/pdf',
    size: 100,
    destination: '',
    filename: 'dj-test.pdf',
    path: '',
    buffer: Buffer.alloc(0),
    stream: undefined as never,
    ...overrides,
  };
}

describe('PDF validation and academic notices', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'sigitse-pdf-'));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('accepts a genuine PDF file starting with %PDF-', async () => {
    const filePath = join(tempDir, 'valid.pdf');
    writeFileSync(filePath, '%PDF-1.4\n1 0 obj\n<<>>\nendobj\n');

    await expect(
      validatePdfFile(makeFile({ path: filePath, size: 32 })),
    ).resolves.toBeUndefined();
    expect(existsSync(filePath)).toBe(true);
  });

  it('rejects a fake PDF without %PDF- signature and removes it from disk', async () => {
    const filePath = join(tempDir, 'fake.pdf');
    writeFileSync(filePath, 'not a pdf at all');

    await expect(
      validatePdfFile(makeFile({ path: filePath, size: 16 })),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(existsSync(filePath)).toBe(false);
  });

  it('rejects non-pdf mimetype or oversized files and cleans up disk', async () => {
    const wrongMime = join(tempDir, 'image.png');
    writeFileSync(wrongMime, '%PDF-1.4\n');
    await expect(
      validatePdfFile(
        makeFile({
          originalname: 'image.png',
          mimetype: 'image/png',
          path: wrongMime,
          size: 9,
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(existsSync(wrongMime)).toBe(false);

    const tooBig = join(tempDir, 'big.pdf');
    writeFileSync(tooBig, '%PDF-1.4\n');
    await expect(
      validatePdfFile(
        makeFile({
          path: tooBig,
          size: MAX_PDF_SIZE_BYTES + 1,
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(existsSync(tooBig)).toBe(false);
  });

  it('provides official formats and rejects traversal codes', () => {
    const listing = listReferenceFormats();
    expect(listing.academicNotice).toBe(ACADEMIC_WATERMARK);
    expect(listing.formats.some((item) => item.code === 'anexo-4')).toBe(true);
    expect(resolveReferenceFormat('anexo-4')?.filename).toBe(
      'anexo-4-declaracion-jurada.pdf',
    );
    expect(resolveReferenceFormat('../secret')).toBeUndefined();
    expect(buildAcademicDocumentBanner().watermark).toBe(ACADEMIC_WATERMARK);
  });
});
