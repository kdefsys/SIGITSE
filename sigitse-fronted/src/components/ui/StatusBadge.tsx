import React from 'react';
import type { RequestStatus, RiskLevel } from '../../types';
import { RISK_LABELS, STATUS_LABELS } from '../../utils/request-workflow';

export const StatusBadge: React.FC<{ status: RequestStatus }> = ({ status }) => (
  <span className={`badge badge-${status.toLowerCase()}`}>
    {STATUS_LABELS[status] ?? status}
  </span>
);

export const RiskBadge: React.FC<{ riskLevel?: RiskLevel | null }> = ({ riskLevel }) => {
  if (!riskLevel) {
    return <span style={{ color: 'var(--ink-muted)', fontSize: '0.8rem' }}>Sin clasificar</span>;
  }
  return (
    <span className={`badge badge-risk-${riskLevel.toLowerCase()}`}>
      {RISK_LABELS[riskLevel]}
    </span>
  );
};
