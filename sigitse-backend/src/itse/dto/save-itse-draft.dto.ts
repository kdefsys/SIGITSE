import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  ApplicantCondition,
  EstablishmentFunction,
  ItseApplicationCase,
  ItseProcedureCode,
} from '@prisma/client';

export class SaveItseDraftDto {
  @IsOptional()
  @IsEnum(ItseProcedureCode)
  procedureCode?: ItseProcedureCode | null;

  @IsOptional()
  @IsEnum(ItseApplicationCase)
  applicationCase?: ItseApplicationCase | null;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(8)
  @ArrayUnique()
  @IsEnum(EstablishmentFunction, { each: true })
  establishmentFunctions?: EstablishmentFunction[];

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  title?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  description?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  applicantName?: string;

  @IsOptional()
  @IsEnum(ApplicantCondition)
  applicantCondition?: ApplicantCondition | null;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  applicantAddress?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  applicantDocumentType?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  applicantDocumentNumber?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  applicantEmail?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  applicantPhone?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  applicantPhoneCountry?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  establishmentBusinessName?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  establishmentRuc?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  establishmentAddress?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  establishmentReference?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  establishmentLocality?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  establishmentDistrict?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  establishmentActivity?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  establishmentOpeningHours?: string;

  @IsOptional()
  @IsNumber()
  establishmentArea?: number | null;

  @IsOptional()
  @IsInt()
  @Min(-2147483648)
  @Max(2147483647)
  establishmentFloorCount?: number | null;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  establishmentOperatingFloors?: string;

  @IsOptional()
  @IsObject()
  establishmentRiskDeclaration?: Record<string, unknown>;
}
