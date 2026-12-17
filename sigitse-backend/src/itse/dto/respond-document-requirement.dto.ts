import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RespondDocumentRequirementDto {
  @IsString()
  @IsNotEmpty({
    message: 'Describe las correcciones o aclaraciones enviadas.',
  })
  @MaxLength(4000)
  responseText: string;
}
