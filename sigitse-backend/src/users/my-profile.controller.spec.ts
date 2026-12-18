import { jest } from '@jest/globals';
import { Role } from '@prisma/client';
import { MyProfileController } from './my-profile.controller';
import { UsersService } from './users.service';

describe('MyProfileController', () => {
  const usersServiceMock = {
    getMyProfile: jest.fn<() => Promise<unknown>>(),
    updateMyProfile: jest.fn<() => Promise<unknown>>(),
  };

  const controller = new MyProfileController(
    usersServiceMock as unknown as UsersService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('loads profile for the authenticated user', async () => {
    const profile = { id: 7, name: 'Ciudadano', email: 'c@sigitse.pe' };
    usersServiceMock.getMyProfile.mockResolvedValue(profile);

    await expect(
      controller.getProfile({ user: { userId: 7, role: Role.ADMINISTRADO } } as never),
    ).resolves.toEqual(profile);
    expect(usersServiceMock.getMyProfile).toHaveBeenCalledWith(7);
  });

  it('updates profile for the authenticated user', async () => {
    const dto = {
      name: 'Ciudadano Actualizado',
      documentType: 'DNI',
      documentNumber: '12345678',
      address: 'Av. Perú 100',
      phone: '999888777',
      phoneCountry: 'PE',
    };
    const updated = { id: 7, ...dto };
    usersServiceMock.updateMyProfile.mockResolvedValue(updated);

    await expect(
      controller.updateProfile(dto, {
        user: { userId: 7, role: Role.ADMINISTRADO },
      } as never),
    ).resolves.toEqual(updated);
    expect(usersServiceMock.updateMyProfile).toHaveBeenCalledWith(7, dto);
  });
});
