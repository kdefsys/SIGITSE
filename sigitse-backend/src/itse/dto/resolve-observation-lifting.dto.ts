import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class ResolveObservationLiftingItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(16)
  itemCode: string;

  @IsString()
  @IsIn(['CUMPLE', 'NO_CUMPLE'])
  outcome: 'CUMPLE' | 'NO_CUMPLE';

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  verificationNote: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  evidenceSummary?: string | null;
}

export class ResolveObservationLiftingDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  summary?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ResolveObservationLiftingItemDto)
  items: ResolveObservationLiftingItemDto[];
}
