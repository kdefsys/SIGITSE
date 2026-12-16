import { IsEnum, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export enum InspectionResult {
  CONFORME = 'CONFORME',
  CON_OBSERVACIONES = 'CON_OBSERVACIONES',
}

export class RecordInspectionResultDto {
  @IsEnum(InspectionResult)
  result: InspectionResult;

  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  observation: string;
}
