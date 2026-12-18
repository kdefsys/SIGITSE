import { jest } from '@jest/globals';
import { Role } from '@prisma/client';
import { AdminController } from './admin.controller';
import { UsersService } from './users.service';

describe('AdminController', () => {
  const usersServiceMock = {
    listUsers: jest.fn<() => Promise<unknown>>(),
    updateRole: jest.fn<() => Promise<unknown>>(),
  };

  const controller = new AdminController(
    usersServiceMock as unknown as UsersService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns admin dashboard welcome message', () => {
    expect(controller.getAdminDashboard()).toEqual({
      message: 'Bienvenido al panel de administración',
    });
  });

  it('lists users via UsersService', async () => {
    const users = [{ id: 1, name: 'Admin', email: 'a@sigitse.pe', role: Role.ADMIN }];
    usersServiceMock.listUsers.mockResolvedValue(users);

    await expect(controller.listUsers()).resolves.toEqual(users);
    expect(usersServiceMock.listUsers).toHaveBeenCalledTimes(1);
  });

  it('delegates role update with authenticated actor id', async () => {
    const updated = { id: 5, role: Role.INSPECTOR };
    usersServiceMock.updateRole.mockResolvedValue(updated);

    const result = await controller.updateUserRole(
      5,
      { role: Role.INSPECTOR },
      { user: { userId: 1, email: 'admin@sigitse.pe', role: Role.ADMIN } } as never,
    );

    expect(result).toEqual(updated);
    expect(usersServiceMock.updateRole).toHaveBeenCalledWith(5, Role.INSPECTOR, 1);
  });
});
