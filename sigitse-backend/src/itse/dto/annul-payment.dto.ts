import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class AnnulPaymentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}
