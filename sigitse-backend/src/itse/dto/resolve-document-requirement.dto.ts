import { DocumentObservationStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class DocumentObservationDecisionDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  observationId: number;

  @IsString()
  @IsIn([
    DocumentObservationStatus.ACEPTADA,
    DocumentObservationStatus.MANTENIDA,
  ])
  status: DocumentObservationStatus;

  @IsString()
  @IsNotEmpty({ message: 'Indica la motivación de la decisión.' })
  @MaxLength(1500)
  resolutionNote: string;
}

export class ResolveDocumentRequirementDto {
  @IsOptional()
  @IsBoolean()
  closeWithoutResponse?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  resolutionSummary?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DocumentObservationDecisionDto)
  decisions?: DocumentObservationDecisionDto[];
}
