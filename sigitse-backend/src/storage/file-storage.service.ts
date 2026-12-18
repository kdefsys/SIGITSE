import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Injectable, NotFoundException } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import { readFile, unlink } from 'node:fs/promises';
import { basename, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';

const R2_PREFIX = 'r2://';

export type StorageDriver = 'local' | 'r2';

export interface S3StorageConfig {
  driver: 'r2';
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface LocalStorageConfig {
  driver: 'local';
}

export type StorageConfig = LocalStorageConfig | S3StorageConfig;

export interface S3LikeClient {
  send(command: unknown): Promise<{ Body?: unknown }>;
}

function loadStorageConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): StorageConfig {
  const driverRaw = (env.STORAGE_DRIVER ?? 'local').trim().toLowerCase();
  if (driverRaw === 'local') {
    return { driver: 'local' };
  }
  if (driverRaw !== 'r2') {
    throw new Error(`Unsupported STORAGE_DRIVER value: ${driverRaw}`);
  }

  const endpoint = env.R2_ENDPOINT?.trim();
  const bucket = env.R2_BUCKET?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  const region = env.R2_REGION?.trim() || 'auto';

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error(
      'R2 storage driver requires R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY.',
    );
  }

  return {
    driver: 'r2',
    endpoint,
    bucket,
    region,
    accessKeyId,
    secretAccessKey,
  };
}

function parseR2Key(storedPath: string): string | null {
  if (!storedPath.startsWith(R2_PREFIX)) {
    return null;
  }
  const key = storedPath.slice(R2_PREFIX.length).replace(/^\/+/, '');
  if (!key || key.includes('..')) {
    return null;
  }
  return key;
}

function isS3NotFound(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const err = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  return (
    err.name === 'NoSuchKey' ||
    err.name === 'NotFound' ||
    err.$metadata?.httpStatusCode === 404
  );
}

async function bodyToBuffer(body: unknown): Promise<Buffer> {
  if (body instanceof Readable) {
    const chunks: Buffer[] = [];
    for await (const chunk of body) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
    }
    return Buffer.concat(chunks);
  }
  if (
    typeof body === 'object' &&
    body !== null &&
    'transformToByteArray' in body &&
    typeof (body as { transformToByteArray: unknown }).transformToByteArray === 'function'
  ) {
    const bytes = await (
      body as { transformToByteArray: () => Promise<Uint8Array> }
    ).transformToByteArray();
    return Buffer.from(bytes);
  }
  throw new Error('Unsupported S3 response body type.');
}

async function bodyToReadable(body: unknown): Promise<Readable> {
  if (body instanceof Readable) {
    return body;
  }
  const buffer = await bodyToBuffer(body);
  return Readable.from(buffer);
}

@Injectable()
export class FileStorageService {
  private readonly config: StorageConfig;
  private readonly s3Client: S3LikeClient | null;

  constructor() {
    this.config = loadStorageConfigFromEnv(process.env);
    this.s3Client =
      this.config.driver === 'r2'
        ? new S3Client({
            region: this.config.region,
            endpoint: this.config.endpoint,
            credentials: {
              accessKeyId: this.config.accessKeyId,
              secretAccessKey: this.config.secretAccessKey,
            },
            forcePathStyle: true,
          })
        : null;
  }

  private constructorWithDeps(config: StorageConfig, client: S3LikeClient | null) {
    Object.assign(this, { config, s3Client: client });
  }

  static createForTest(config: StorageConfig, client: S3LikeClient | null): FileStorageService {
    const instance = Object.create(FileStorageService.prototype) as FileStorageService;
    instance.constructorWithDeps(config, client);
    return instance;
  }

  getDriver(): StorageDriver {
    return this.config.driver;
  }

  async persistUploadedFile(file: Express.Multer.File): Promise<string> {
    if (this.config.driver === 'local' || !this.s3Client) {
      return file.path;
    }

    const safeName = basename(file.filename || basename(file.path));
    if (!safeName || safeName === '.' || safeName === '..') {
      throw new Error('Nombre de archivo inválido para almacenamiento.');
    }

    const key = `uploads/${safeName}`;
    const bytes = await readFile(file.path);
    await this.s3Client.send(
      new PutObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
        Body: bytes,
        ContentType: file.mimetype || 'application/octet-stream',
      }),
    );

    await this.unlinkIgnoringMissing(file.path);
    return `${R2_PREFIX}${key}`;
  }

  async readBuffer(storedPath: string): Promise<Buffer> {
    if (storedPath.startsWith(R2_PREFIX)) {
      const { client, bucket, key } = this.requireR2Object(storedPath);
      try {
        const res = await client.send(
          new GetObjectCommand({ Bucket: bucket, Key: key }),
        );
        return await bodyToBuffer(res.Body);
      } catch (error) {
        if (isS3NotFound(error)) {
          throw new NotFoundException('Archivo no encontrado en almacenamiento.');
        }
        throw error;
      }
    }

    const localTarget = this.resolveSafeLocalPath(storedPath);
    try {
      return await readFile(localTarget);
    } catch (error) {
      if (this.isEnoent(error)) {
        throw new NotFoundException('Archivo no encontrado.');
      }
      throw error;
    }
  }

  async getDownloadStream(storedPath: string): Promise<Readable> {
    if (storedPath.startsWith(R2_PREFIX)) {
      const { client, bucket, key } = this.requireR2Object(storedPath);
      try {
        const res = await client.send(
          new GetObjectCommand({ Bucket: bucket, Key: key }),
        );
        return await bodyToReadable(res.Body);
      } catch (error) {
        if (isS3NotFound(error)) {
          throw new NotFoundException('Archivo no encontrado en almacenamiento.');
        }
        throw error;
      }
    }

    const localTarget = this.resolveSafeLocalPath(storedPath);
    return createReadStream(localTarget);
  }

  async deleteStoredFile(storedPath?: string | null): Promise<void> {
    if (!storedPath) return;

    if (storedPath.startsWith(R2_PREFIX)) {
      if (this.config.driver !== 'r2' || !this.s3Client) {
        return;
      }
      const key = parseR2Key(storedPath);
      if (!key) return;
      try {
        await this.s3Client.send(
          new DeleteObjectCommand({
            Bucket: this.config.bucket,
            Key: key,
          }),
        );
      } catch {
        // Ignore cleanup errors for absent remote objects
      }
      return;
    }

    await this.unlinkIgnoringMissing(storedPath);
  }

  private resolveSafeLocalPath(storedPath: string): string {
    const uploadsRoot = resolve(process.cwd(), 'uploads');
    const target = resolve(process.cwd(), storedPath);
    if (!target.startsWith(`${uploadsRoot}${sep}`)) {
      throw new NotFoundException('Ruta de archivo fuera del directorio autorizado.');
    }
    return target;
  }

  private requireR2Object(storedPath: string): {
    client: S3LikeClient;
    bucket: string;
    key: string;
  } {
    if (this.config.driver !== 'r2' || !this.s3Client) {
      throw new NotFoundException(
        'El archivo remoto requiere configurar STORAGE_DRIVER=r2.',
      );
    }
    const key = parseR2Key(storedPath);
    if (!key) {
      throw new NotFoundException('Clave de almacenamiento R2 inválida.');
    }
    return {
      client: this.s3Client,
      bucket: this.config.bucket,
      key,
    };
  }

  private isEnoent(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === 'ENOENT'
    );
  }

  private async unlinkIgnoringMissing(filePath: string): Promise<void> {
    try {
      await unlink(filePath);
    } catch (error) {
      if (!this.isEnoent(error)) {
        throw error;
      }
    }
  }
}
