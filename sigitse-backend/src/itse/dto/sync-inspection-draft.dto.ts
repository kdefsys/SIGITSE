import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class SyncInspectionDraftDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  clientOperationId: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  visitId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  baseRevision?: number;

  @IsDateString()
  clientRecordedAt: string;

  @IsObject()
  catalogInspection: Record<string, unknown>;
}
