import { jest } from '@jest/globals';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  const configService = {
    get: jest.fn().mockReturnValue('s'.repeat(32)),
  } as unknown as ConfigService;

  const prismaMock = {
    user: {
      findUnique: jest.fn<() => Promise<unknown>>(),
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns normalized session user when the account exists', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: 14,
      email: 'inspector@sigitse.pe',
      role: Role.INSPECTOR,
    });

    const strategy = new JwtStrategy(
      configService,
      prismaMock as unknown as PrismaService,
    );

    await expect(strategy.validate({ sub: 14 })).resolves.toEqual({
      userId: 14,
      email: 'inspector@sigitse.pe',
      role: Role.INSPECTOR,
    });
    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
      where: { id: 14 },
      select: { id: true, email: true, role: true },
    });
  });

  it('throws UnauthorizedException when the account no longer exists', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);

    const strategy = new JwtStrategy(
      configService,
      prismaMock as unknown as PrismaService,
    );

    await expect(strategy.validate({ sub: 999 })).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
