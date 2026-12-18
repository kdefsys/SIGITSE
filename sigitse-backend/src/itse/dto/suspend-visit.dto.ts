import { VisitSuspensionCause } from '@prisma/client';
import {
  IsEnum,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class SuspendVisitDto {
  @IsEnum(VisitSuspensionCause)
  cause: VisitSuspensionCause;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  detail: string;

  @IsOptional()
  @IsObject()
  catalogInspection?: Record<string, unknown>;
}
