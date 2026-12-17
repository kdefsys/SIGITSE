import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class UploadInspectionPhotoDto {
  @IsString()
  @IsNotEmpty({ message: 'Describe la evidencia fotográfica.' })
  @MaxLength(300)
  caption: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  itemCode?: string;
}
