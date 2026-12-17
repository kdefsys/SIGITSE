import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule, type JwtModuleOptions } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';
import { JwtStrategy } from './jwt.strategy';
import { getJwtSecret } from './jwt-secret';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    JwtModule.registerAsync({
      global: true,
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const rawExpiresIn = (
          configService.get<string>('JWT_EXPIRES_IN') ?? '8h'
        ).trim();
        if (!/^\d+(?:s|m|h|d)?$/.test(rawExpiresIn)) {
          throw new Error(`Invalid JWT_EXPIRES_IN value: ${rawExpiresIn}`);
        }
        const expiresIn = (/^\d+$/.test(rawExpiresIn)
          ? Number(rawExpiresIn)
          : rawExpiresIn) as NonNullable<
          JwtModuleOptions['signOptions']
        >['expiresIn'];
        return {
          secret: getJwtSecret(configService),
          signOptions: { expiresIn },
        };
      },
    }),
    PassportModule.register({}),
  ],
  controllers: [AuthController],
  providers: [AuthService, AuthRateLimitGuard, JwtStrategy],
  exports: [AuthService],
})
export class AuthModule {}
