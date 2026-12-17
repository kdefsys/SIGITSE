import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { DOCUMENT_OBSERVATION_TARGETS } from '../document-review';

export class DocumentObservationItemDto {
  @IsString()
  @IsIn(DOCUMENT_OBSERVATION_TARGETS)
  targetField: string;

  @IsString()
  @IsNotEmpty({ message: 'Indica el defecto detectado.' })
  @MaxLength(1000)
  defect: string;

  @IsString()
  @IsNotEmpty({ message: 'Indica la corrección solicitada.' })
  @MaxLength(1000)
  requestedCorrection: string;
}

export class CreateDocumentRequirementDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  summary?: string;

  @IsArray()
  @ArrayMinSize(1, {
    message: 'Debes registrar al menos una observación documental.',
  })
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => DocumentObservationItemDto)
  observations: DocumentObservationItemDto[];
}
