import { Type } from 'class-transformer';
import {
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class LiftingItemResponseDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(16)
  itemCode: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  response: string;
}

export class RespondObservationLiftingDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  responseNote: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LiftingItemResponseDto)
  itemResponses?: LiftingItemResponseDto[];
}
