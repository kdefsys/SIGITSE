import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { getJwtSecret } from './jwt-secret';

describe('getJwtSecret', () => {
  it('returns the configured secret when it has at least 32 characters', () => {
    const validSecret = 'a'.repeat(32);
    const configService = {
      get: jest.fn().mockReturnValue(validSecret),
    } as unknown as ConfigService;

    expect(getJwtSecret(configService)).toBe(validSecret);
  });

  it('throws when JWT_SECRET is missing or shorter than 32 characters', () => {
    const missingConfig = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;
    const shortConfig = {
      get: jest.fn().mockReturnValue('too-short-secret'),
    } as unknown as ConfigService;

    expect(() => getJwtSecret(missingConfig)).toThrow(
      'JWT_SECRET must be configured with at least 32 characters.',
    );
    expect(() => getJwtSecret(shortConfig)).toThrow(
      'JWT_SECRET must be configured with at least 32 characters.',
    );
  });
});
