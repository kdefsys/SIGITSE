import React from 'react';
import { RequestStatus, type RiskLevel } from '../../types';
import { RISK_LABELS, STATUS_LABELS } from '../../utils/request-workflow';

const STATUS_TONE: Record<RequestStatus, string> = {
  [RequestStatus.BORRADOR]: 'ds-lozenge-neutral',
  [RequestStatus.POR_CLASIFICAR]: 'ds-lozenge-info',
  [RequestStatus.PENDIENTE_PAGO]: 'ds-lozenge-warning',
  [RequestStatus.PENDIENTE]: 'ds-lozenge-info',
  [RequestStatus.SUBSANACION_DOCUMENTAL]: 'ds-lozenge-warning',
  [RequestStatus.DOCUMENTOS_SUBSANADOS]: 'ds-lozenge-info',
  [RequestStatus.EN_REVISION]: 'ds-lozenge-info',
  [RequestStatus.OBSERVADO]: 'ds-lozenge-warning',
  [RequestStatus.LEVANTAMIENTO_PRESENTADO]: 'ds-lozenge-info',
  [RequestStatus.EN_VERIFICACION]: 'ds-lozenge-info',
  [RequestStatus.APROBADO]: 'ds-lozenge-success',
  [RequestStatus.RECHAZADO]: 'ds-lozenge-danger',
};

const RISK_TONE: Record<RiskLevel, string> = {
  BAJO: 'ds-lozenge-success',
  MEDIO: 'ds-lozenge-warning',
  ALTO: 'ds-lozenge-danger',
  MUY_ALTO: 'ds-lozenge-danger',
};

export const StatusBadge: React.FC<{ status: RequestStatus }> = ({ status }) => (
  <span className={`ds-lozenge ${STATUS_TONE[status] ?? 'ds-lozenge-neutral'}`}>
    {STATUS_LABELS[status] ?? status}
  </span>
);

export const RiskBadge: React.FC<{ riskLevel?: RiskLevel | null }> = ({ riskLevel }) => {
  if (!riskLevel) {
    return (
      <span style={{ color: 'var(--ds-text-subtlest)', fontSize: 'var(--ds-text-body-sm)' }}>
        Sin clasificar
      </span>
    );
  }
  return (
    <span className={`ds-lozenge ${RISK_TONE[riskLevel] ?? 'ds-lozenge-neutral'}`}>
      {RISK_LABELS[riskLevel]}
    </span>
  );
};
