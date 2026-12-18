import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class SyncInspectionPhotoDto {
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

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  caption: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  itemCode?: string;
}
