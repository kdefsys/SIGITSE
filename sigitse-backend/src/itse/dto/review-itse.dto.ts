import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { INSPECTION_CATEGORY_CODES } from '../inspection-checklist';

export enum ReviewAction {
  APROBAR = 'APROBADO',
  OBSERVAR = 'OBSERVADO',
  RECHAZAR = 'RECHAZADO',
}

export class ReviewItseDto {
  @IsEnum(ReviewAction)
  action: ReviewAction;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @ValidateIf(
    (dto: ReviewItseDto) =>
      dto.action !== ReviewAction.APROBAR || dto.observation !== undefined,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  observation?: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(INSPECTION_CATEGORY_CODES, { each: true })
  observationCategories?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3)
  liftingBusinessDays?: number;
}
