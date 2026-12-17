import { jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';

describe('AuthService', () => {
  let service: AuthService;
  const user = {
    id: 7,
    name: 'Test User',
    email: 'test@example.com',
    password: 'hashed-password',
    role: Role.INSPECTOR,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const registerPayload = {
    name: user.name,
    email: user.email,
    password: 'securepass123',
    documentType: 'DNI' as const,
    documentNumber: '12345678',
    address: 'Av. Prueba 123, San Miguel',
    phoneCountry: 'PE',
    phone: '+51999111222',
  };
  const findUnique = jest.fn<() => Promise<typeof user | null>>();
  const create = jest.fn<() => Promise<typeof user>>();
  const signAsync = jest.fn<() => Promise<string>>();

  beforeEach(async () => {
    findUnique.mockReset();
    create.mockReset();
    signAsync.mockReset();
    signAsync.mockResolvedValue('signed-token');

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: PrismaService,
          useValue: {
            user: { findUnique, create },
          },
        },
        {
          provide: JwtService,
          useValue: {
            signAsync,
          },
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('includes the persisted user role in the registration token', async () => {
    findUnique.mockResolvedValue(null);
    create.mockResolvedValue(user);

    const result = await service.register(registerPayload);

    expect(signAsync).toHaveBeenCalledWith({
      sub: user.id,
      email: user.email,
      role: Role.INSPECTOR,
    });
    expect(result.token).toEqual({ access_token: 'signed-token' });
    expect(result.user.role).toBe(Role.INSPECTOR);
  });

  it('rejects registration with an invalid DNI format', async () => {
    await expect(
      service.register({
        ...registerPayload,
        documentType: 'DNI',
        documentNumber: '12345',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects registration with a password shorter than 12 characters', async () => {
    await expect(
      service.register({ ...registerPayload, password: 'shortpass' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects registration passwords exceeding bcrypt 72-byte limit', async () => {
    await expect(
      service.register({ ...registerPayload, password: '🔐'.repeat(19) }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects registration with an invalid CE format', async () => {
    await expect(
      service.register({
        ...registerPayload,
        documentType: 'CE',
        documentNumber: 'AB-123!',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });

  it('includes the persisted user role in the login token', async () => {
    const storedUser = {
      ...user,
      password: await bcrypt.hash('password123', 4),
    };
    findUnique.mockResolvedValue(storedUser);

    const result = await service.login({
      email: user.email,
      password: 'password123',
    });

    expect(signAsync).toHaveBeenCalledWith({
      sub: user.id,
      email: user.email,
      role: Role.INSPECTOR,
    });
    expect(result.user.role).toBe(Role.INSPECTOR);
  });
});
