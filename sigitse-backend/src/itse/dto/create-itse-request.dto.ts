import {
  IsEnum,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ApplicantCondition } from '@prisma/client';

export class CreateItseRequestDto {
  @IsString()
  @IsNotEmpty()
  title: string;

  @IsString()
  @IsNotEmpty()
  description: string;

  @IsString()
  @IsNotEmpty()
  applicantName: string;

  @IsEnum(ApplicantCondition)
  applicantCondition: ApplicantCondition;

  @IsString()
  @IsNotEmpty()
  applicantAddress: string;

  @IsString()
  @IsNotEmpty()
  applicantDocumentType: string;

  @IsString()
  @IsNotEmpty()
  applicantDocumentNumber: string;

  @IsEmail()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  applicantEmail: string;

  @IsString()
  @IsNotEmpty()
  applicantPhone: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  applicantPhoneCountry?: string;

  @IsString()
  @IsNotEmpty()
  establishmentBusinessName: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  establishmentRuc?: string;

  @IsString()
  @IsNotEmpty()
  establishmentAddress: string;

  @IsString()
  @IsNotEmpty()
  establishmentDistrict: string;

  @IsString()
  @IsNotEmpty()
  establishmentActivity: string;

  @IsString()
  @IsNotEmpty()
  establishmentOpeningHours: string;

  @IsNumber()
  establishmentArea: number;

  @IsInt()
  @Min(-2147483648)
  @Max(2147483647)
  establishmentFloorCount: number;

  @IsString()
  @IsNotEmpty()
  establishmentOperatingFloors: string;
}
