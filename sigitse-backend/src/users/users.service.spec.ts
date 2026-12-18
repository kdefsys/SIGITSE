import { jest } from '@jest/globals';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';

describe('UsersService', () => {
  const transactionClient = {
    user: {
      findUnique: jest.fn<() => Promise<unknown>>(),
      count: jest.fn<() => Promise<unknown>>(),
      update: jest.fn<() => Promise<unknown>>(),
    },
  };
  const prismaMock = {
    $transaction: jest.fn(
      async (callback: (transaction: typeof transactionClient) => Promise<unknown>) =>
        callback(transactionClient),
    ),
    user: {
      findMany: jest.fn<() => Promise<unknown>>(),
      findUnique: jest.fn<() => Promise<unknown>>(),
      update: jest.fn<() => Promise<unknown>>(),
    },
  };
  const service = new UsersService(prismaMock as unknown as PrismaService);
  const adminUser = { id: 1, name: 'Admin', email: 'admin@example.com', role: Role.ADMIN };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('lists users ordered by creation date descending', async () => {
    prismaMock.user.findMany.mockResolvedValue([adminUser]);

    await expect(service.listUsers()).resolves.toEqual([adminUser]);
    expect(prismaMock.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: { createdAt: 'desc' } }),
    );
  });

  it('returns profile for existing user and throws NotFoundException when missing', async () => {
    const profile = { id: 7, name: 'Ana', email: 'ana@example.com' };
    prismaMock.user.findUnique.mockResolvedValueOnce(profile).mockResolvedValueOnce(null);

    await expect(service.getMyProfile(7)).resolves.toEqual(profile);
    await expect(service.getMyProfile(999)).rejects.toThrow(NotFoundException);
  });

  it('validates DNI/CE format, trims fields, and maps Prisma P2002 duplicate errors on profile update', async () => {
    await expect(
      service.updateMyProfile(7, {
        name: 'Ana',
        documentType: 'dni',
        documentNumber: '123',
        address: 'Av. 1',
        phone: '999888777',
        phoneCountry: 'pe',
      }),
    ).rejects.toThrow(ConflictException);

    await expect(
      service.updateMyProfile(7, {
        name: 'Ana',
        documentType: 'ce',
        documentNumber: 'CE-INVALID!',
        address: 'Av. 1',
        phone: '999888777',
        phoneCountry: 'pe',
      }),
    ).rejects.toThrow(ConflictException);

    const updated = { id: 7, documentType: 'CE', documentNumber: 'AB1234' };
    prismaMock.user.update.mockResolvedValueOnce(updated);

    await expect(
      service.updateMyProfile(7, {
        name: ' Ana ',
        documentType: 'ce',
        documentNumber: ' ab1234 ',
        address: ' Av. Lima 10 ',
        phone: ' 999888777 ',
        phoneCountry: ' pe ',
      }),
    ).resolves.toEqual(updated);
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          name: 'Ana',
          documentType: 'CE',
          documentNumber: 'AB1234',
          address: 'Av. Lima 10',
          phone: '999888777',
          phoneCountry: 'PE',
        },
      }),
    );

    const uniqueError = new Prisma.PrismaClientKnownRequestError('Duplicate', {
      code: 'P2002',
      clientVersion: '5.22.0',
    });
    prismaMock.user.update.mockRejectedValueOnce(uniqueError);
    await expect(
      service.updateMyProfile(7, {
        name: 'Ana',
        documentType: 'DNI',
        documentNumber: '12345678',
        address: 'Av. Lima 10',
        phone: '999888777',
        phoneCountry: 'PE',
      }),
    ).rejects.toThrow(ConflictException);

    prismaMock.user.update.mockRejectedValueOnce(new Error('DB offline'));
    await expect(
      service.updateMyProfile(7, {
        name: 'Ana',
        documentType: 'DNI',
        documentNumber: '12345678',
        address: 'Av. Lima 10',
        phone: '999888777',
        phoneCountry: 'PE',
      }),
    ).rejects.toThrow('DB offline');
  });

  it('throws NotFoundException when updating role of a nonexistent user', async () => {
    transactionClient.user.findUnique.mockResolvedValueOnce(null);

    await expect(service.updateRole(404, Role.FUNCIONARIO, 1)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('does not allow an administrator to remove their own role', async () => {
    expect(() => service.updateRole(1, Role.ADMINISTRADO, 1)).toThrow(ForbiddenException);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('keeps the last administrator from losing the admin role', async () => {
    transactionClient.user.findUnique.mockResolvedValue({ id: 1, role: Role.ADMIN });
    transactionClient.user.count.mockResolvedValue(1);

    await expect(service.updateRole(2, Role.INSPECTOR, 1)).rejects.toThrow(ConflictException);
    expect(transactionClient.user.update).not.toHaveBeenCalled();
  });

  it('updates the role when another administrator remains', async () => {
    const updatedUser = { ...adminUser, role: Role.INSPECTOR };
    transactionClient.user.findUnique.mockResolvedValue({ id: 2, role: Role.ADMIN });
    transactionClient.user.count.mockResolvedValue(2);
    transactionClient.user.update.mockResolvedValue(updatedUser);

    await expect(service.updateRole(2, Role.INSPECTOR, 1)).resolves.toEqual(updatedUser);
    expect(transactionClient.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 2 }, data: { role: Role.INSPECTOR } }),
    );
    expect(prismaMock.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  });
});
