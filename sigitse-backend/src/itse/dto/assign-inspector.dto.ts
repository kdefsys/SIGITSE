import { VisitType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class AssignInspectorDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsNotEmpty()
  inspectorId: number;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'La fecha programada debe tener formato YYYY-MM-DD.',
  })
  scheduledDate?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}$/, {
    message: 'La hora de inicio debe tener formato HH:mm.',
  })
  startTime?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}$/, {
    message: 'La hora de fin debe tener formato HH:mm.',
  })
  endTime?: string;

  @IsOptional()
  @IsEnum(VisitType)
  visitType?: VisitType;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
