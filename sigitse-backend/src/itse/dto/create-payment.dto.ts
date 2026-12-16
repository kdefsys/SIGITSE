import { IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreatePaymentDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  receiptNumber?: string;

  @IsOptional()
  @IsDateString()
  paymentDate?: string;
}
