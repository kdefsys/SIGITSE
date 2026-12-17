import { IsObject } from 'class-validator';

export class SaveInspectionDraftDto {
  @IsObject({ message: 'Formato inválido del borrador de inspección.' })
  catalogInspection: Record<string, unknown>;
}
