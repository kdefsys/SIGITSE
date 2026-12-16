import { IsIn, IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

export class UpdateMyProfileDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsIn(['DNI', 'CE'])
  documentType: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  documentNumber: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  address: string;

  @Matches(/^[A-Z]{2}$/)
  phoneCountry: string;

  @IsString()
  @Matches(/^\+\d{7,15}$/, { message: 'Ingresa un teléfono internacional válido.' })
  phone: string;
}
