import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { INSPECTION_CATEGORY_CODES } from '../inspection-checklist';

export enum InspectionResult {
  CONFORME = 'CONFORME',
  CON_OBSERVACIONES = 'CON_OBSERVACIONES',
}

export class InspectionChecklistItemDto {
  @IsString()
  @IsIn(INSPECTION_CATEGORY_CODES)
  code: string;

  @IsString()
  @IsIn(['CUMPLE', 'NO_CUMPLE', 'NO_APLICA'])
  status: 'CUMPLE' | 'NO_CUMPLE' | 'NO_APLICA';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  detail?: string | null;
}

export class RecordInspectionResultDto {
  @IsEnum(InspectionResult)
  result: InspectionResult;

  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  observation: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InspectionChecklistItemDto)
  checklist?: InspectionChecklistItemDto[];

  @IsOptional()
  @IsObject()
  catalogInspection?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  openLifting?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3)
  liftingBusinessDays?: number;
}
