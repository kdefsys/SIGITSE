import { ItseProcedureCode } from '@prisma/client';

export const SIMULATED_PAYMENT_NOTICE =
  'Pago simulado para demostración académica. No se realizará ningún cobro.';

export interface ProcedureFee {
  code: ItseProcedureCode;
  displayCode: string;
  label: string;
  riskLevel: 'BAJO' | 'MEDIO';
  amount: number;
}

export const PROCEDURE_FEES: Record<ItseProcedureCode, ProcedureFee> = {
  [ItseProcedureCode.SIG_ITSE_B]: {
    code: ItseProcedureCode.SIG_ITSE_B,
    displayCode: 'SIG-ITSE-B',
    label: 'ITSE posterior — Riesgo Bajo',
    riskLevel: 'BAJO',
    amount: 104.7,
  },
  [ItseProcedureCode.SIG_ITSE_M]: {
    code: ItseProcedureCode.SIG_ITSE_M,
    displayCode: 'SIG-ITSE-M',
    label: 'ITSE posterior — Riesgo Medio',
    riskLevel: 'MEDIO',
    amount: 125.3,
  },
};

export function getProcedureFee(code: ItseProcedureCode): ProcedureFee {
  return PROCEDURE_FEES[code];
}
