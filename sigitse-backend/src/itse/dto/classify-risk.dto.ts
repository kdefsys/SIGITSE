import { RiskLevel } from '@prisma/client';
import { IsEnum, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class ClassifyRiskDto {
  @IsEnum(RiskLevel)
  riskLevel: RiskLevel;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  criterion: string;
}
