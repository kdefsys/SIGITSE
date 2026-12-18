import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class DismissSyncConflictDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  note: string;
}
