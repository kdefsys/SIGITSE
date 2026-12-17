import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { LiftingVerificationMode } from '@prisma/client';

export class SelectLiftingVerificationModeDto {
  @IsEnum(LiftingVerificationMode)
  mode: LiftingVerificationMode;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
