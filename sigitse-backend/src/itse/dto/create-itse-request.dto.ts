import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { Transform } from 'class-transformer';
import {
  ApplicantCondition,
  EstablishmentFunction,
  ItseApplicationCase,
  ItseProcedureCode,
} from '@prisma/client';

export class CreateItseRequestDto {
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsEnum(ItseProcedureCode)
  procedureCode?: ItseProcedureCode;

  @IsEnum(ItseApplicationCase)
  applicationCase: ItseApplicationCase;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @ArrayUnique()
  @IsEnum(EstablishmentFunction, { each: true })
  establishmentFunctions: EstablishmentFunction[];

  @IsString()
  @IsNotEmpty()
  title: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  description?: string;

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

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  establishmentReference?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  establishmentLocality?: string;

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

  @IsObject()
  establishmentRiskDeclaration: Record<string, unknown>;
}
