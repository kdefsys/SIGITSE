import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { NotFoundException } from '@nestjs/common';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { FileStorageService } from './file-storage.service';

describe('FileStorageService', () => {
  it('stores and reads local files safely inside uploads/ and rejects path traversal', async () => {
    const baseUploads = resolve(process.cwd(), 'uploads');
    mkdirSync(baseUploads, { recursive: true });
    const uploadsDir = mkdtempSync(join(baseUploads, 'storage-spec-'));
    const tempFile = join(uploadsDir, 'sample.txt');
    writeFileSync(tempFile, 'hola-sigitse', 'utf8');

    try {
      const service = FileStorageService.createForTest({ driver: 'local' }, null);
      const relative = tempFile.slice(process.cwd().length + 1);
      const persisted = await service.persistUploadedFile({
        path: relative,
        filename: 'sample.txt',
        mimetype: 'text/plain',
      } as Express.Multer.File);
      expect(persisted).toBe(relative);

      const content = await service.readBuffer(persisted);
      expect(content.toString('utf8')).toBe('hola-sigitse');

      await expect(service.readBuffer('../../etc/passwd')).rejects.toThrow(
        NotFoundException,
      );

      await service.deleteStoredFile(persisted);
      expect(existsSync(tempFile)).toBe(false);
    } finally {
      rmSync(uploadsDir, { recursive: true, force: true });
    }
  });

  it('persists, reads, streams, and deletes objects on Cloudflare R2 (S3) and unlinks local temp file', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'sigitse-r2-test-'));
    const localTemp = join(tempDir, 'foto.png');
    const payload = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    writeFileSync(localTemp, payload);

    const commands: unknown[] = [];
    const mockClient = {
      send: async (command: unknown) => {
        commands.push(command);
        if (command instanceof GetObjectCommand) {
          return { Body: Readable.from(payload) };
        }
        return {};
      },
    };

    try {
      const service = FileStorageService.createForTest(
        {
          driver: 'r2',
          endpoint: 'https://example.r2.cloudflarestorage.com',
          bucket: 'sigitse-uploads',
          region: 'auto',
          accessKeyId: 'key',
          secretAccessKey: 'secret',
        },
        mockClient,
      );

      const stored = await service.persistUploadedFile({
        path: localTemp,
        filename: 'foto-123.png',
        mimetype: 'image/png',
      } as Express.Multer.File);

      expect(stored).toBe('r2://uploads/foto-123.png');
      expect(existsSync(localTemp)).toBe(false);
      expect(commands[0]).toBeInstanceOf(PutObjectCommand);

      const readBack = await service.readBuffer(stored);
      expect(readBack).toEqual(payload);

      const stream = await service.getDownloadStream(stored);
      const chunks: Buffer[] = [];
      for await (const c of stream) {
        chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c as Uint8Array));
      }
      expect(Buffer.concat(chunks)).toEqual(payload);

      await service.deleteStoredFile(stored);
      expect(commands.some((cmd) => cmd instanceof DeleteObjectCommand)).toBe(true);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
