import { ExecutionContext } from '@nestjs/common';
import { jest } from '@jest/globals';
import { Role } from '@prisma/client';
import { ItseService } from '../itse.service';
import { ItseRequestAccessGuard } from './itse-request-access.guard';

describe('ItseRequestAccessGuard', () => {
  const canAccessRequest = jest.fn<ItseService['canAccessRequest']>();
  const guard = new ItseRequestAccessGuard({
    canAccessRequest,
  } as unknown as ItseService);

  const createContext = (id: string, userId = 14, role: Role = Role.ADMINISTRADO) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({
          params: { id },
          user: { userId, role },
        }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    canAccessRequest.mockReset();
  });

  it('rejects non-integer request IDs without querying the service', async () => {
    await expect(guard.canActivate(createContext('abc'))).resolves.toBe(false);
    await expect(guard.canActivate(createContext('1.5'))).resolves.toBe(false);
    expect(canAccessRequest).not.toHaveBeenCalled();
  });

  it('rejects unauthorized access when canAccessRequest returns false (IDOR prevention)', async () => {
    canAccessRequest.mockResolvedValue(false);

    await expect(
      guard.canActivate(createContext('42', 99, Role.ADMINISTRADO)),
    ).resolves.toBe(false);
    expect(canAccessRequest).toHaveBeenCalledWith(42, 99, Role.ADMINISTRADO);
  });

  it('allows access when canAccessRequest returns true', async () => {
    canAccessRequest.mockResolvedValue(true);

    await expect(
      guard.canActivate(createContext('42', 14, Role.ADMINISTRADO)),
    ).resolves.toBe(true);
    expect(canAccessRequest).toHaveBeenCalledWith(42, 14, Role.ADMINISTRADO);
  });
});
