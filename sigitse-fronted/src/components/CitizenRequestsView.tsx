import React from 'react';
import { RequestStatus, type ItseRequest } from '../types';
import {
  formatShortDate,
  getWorkflowProgress,
  isRequestOverdue,
  PROCEDURE_SHORT_CODE,
} from '../utils/request-workflow';
import { ArrowRightIcon, PlusIcon } from './ui/Icons';
import { RequestStepper } from './ui/RequestStepper';
import { RiskBadge, StatusBadge } from './ui/StatusBadge';

interface CitizenRequestsViewProps {
  requests: ItseRequest[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  onNewDraft: () => void;
  onViewDetail: (requestId: number) => void;
  onCompleteSubmission: (request: ItseRequest) => void;
  onSubsanate: (request: ItseRequest) => void;
}

export const CitizenRequestsView: React.FC<CitizenRequestsViewProps> = ({
  requests,
  loading,
  error,
  onRetry,
  onNewDraft,
  onViewDetail,
  onCompleteSubmission,
  onSubsanate,
}) => {
  if (loading) {
    return (
      <div className="card">
        <p style={{ color: 'var(--ink-muted)' }}>Cargando tus solicitudes ITSE...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="alert alert-error" role="alert">
        <span>{error}</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          Reintentar
        </button>
      </div>
    );
  }

  if (requests.length === 0) {
    return (
      <div className="empty-state">
        <h3>Aún no tienes solicitudes enviadas</h3>
        <p>
          Inicia un borrador con los datos de tu establecimiento y el Anexo 2 para que la municipalidad clasifique el nivel de riesgo.
        </p>
        <button type="button" className="btn-primary" onClick={onNewDraft}>
          <PlusIcon /> Crear primera solicitud
        </button>
      </div>
    );
  }

  return (
    <div className="citizen-list">
      {requests.map((request) => {
        const progress = getWorkflowProgress(request.status);
        const overdue = isRequestOverdue(request);
        const turnClass =
          progress.tone === 'warn'
            ? 'citizen-turn-warn'
            : progress.tone === 'success'
              ? 'citizen-turn-success'
              : progress.tone === 'danger'
                ? 'citizen-turn-danger'
                : progress.actionRequired
                  ? 'citizen-turn-action'
                  : '';

        return (
          <article key={request.id} className="citizen-card">
            <div className="citizen-card-head">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span className="mono" style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
                    #{request.id}
                  </span>
                  <h3 style={{ fontSize: '1.05rem', color: 'var(--ink-strong)' }}>{request.title}</h3>
                </div>
                <div className="citizen-card-meta">
                  {request.establishmentBusinessName && <span>{request.establishmentBusinessName}</span>}
                  {request.procedureCode && (
                    <span className="mono">{PROCEDURE_SHORT_CODE[request.procedureCode]}</span>
                  )}
                  <span className="tnum">
                    Plazo:{' '}
                    {request.dueAt ? (
                      <>
                        {formatShortDate(request.dueAt)}
                        {overdue && <span className="deadline-list-alert">Vencido</span>}
                      </>
                    ) : (
                      'Inicia tras el pago y presentación'
                    )}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                {request.riskLevel && <RiskBadge riskLevel={request.riskLevel} />}
                <StatusBadge status={request.status} />
              </div>
            </div>

            <RequestStepper status={request.status} />

            <div className={`citizen-turn-banner ${turnClass}`}>
              <div style={{ flex: '1 1 280px' }}>
                <strong style={{ display: 'block', fontSize: '0.86rem', color: 'var(--ink-strong)' }}>
                  {progress.headline}
                </strong>
                <p style={{ fontSize: '0.82rem', color: 'var(--ink-body)', marginTop: '0.15rem' }}>
                  {progress.guidance}
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                {request.status === RequestStatus.PENDIENTE_PAGO && (
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={() => onCompleteSubmission(request)}
                  >
                    Pagar y presentar <ArrowRightIcon />
                  </button>
                )}
                {request.status === RequestStatus.OBSERVADO && (
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={() => onSubsanate(request)}
                  >
                    Subsanar observaciones <ArrowRightIcon />
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onViewDetail(request.id)}
                >
                  Ver detalle
                </button>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
};
