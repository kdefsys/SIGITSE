import React from 'react';
import { RequestStatus, type ItseRequest } from '../types';
import {
  formatShortDate,
  getWorkflowProgress,
  isDocumentRequirementOverdue,
  isLiftingOverdue,
  isRequestOverdue,
  PROCEDURE_SHORT_CODE,
} from '../utils/request-workflow';
import { AlertCircleIcon, ArrowRightIcon, PlusIcon } from './ui/Icons';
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
  onRespondDocumentRequirement: (request: ItseRequest) => void;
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
  onRespondDocumentRequirement,
  onSubsanate,
}) => {
  if (loading) {
    return (
      <div className="ds-panel">
        <div className="ds-panel-body">
          <p style={{ color: 'var(--ds-text-subtlest)', fontSize: 'var(--ds-text-body)' }}>
            Cargando tus solicitudes ITSE...
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="ds-banner ds-banner-danger" role="alert" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--ds-space-100)' }}>
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>{error}</span>
        </div>
        <button type="button" className="ds-btn ds-btn-secondary ds-btn-sm" onClick={onRetry}>
          Reintentar
        </button>
      </div>
    );
  }

  if (requests.length === 0) {
    return (
      <div className="ds-empty-state">
        <h3>Aún no tienes solicitudes enviadas</h3>
        <p>
          Inicia un borrador con los datos de tu establecimiento y el Anexo 2 para que la municipalidad clasifique el
          nivel de riesgo.
        </p>
        <button type="button" className="ds-btn ds-btn-md ds-btn-primary" onClick={onNewDraft}>
          <PlusIcon size={15} /> Crear primera solicitud
        </button>
      </div>
    );
  }

  return (
    <div className="ds-request-list">
      {requests.map((request) => {
        const progress = getWorkflowProgress(request.status);
        const overdue = isRequestOverdue(request);
        const turnClass =
          progress.tone === 'warn'
            ? 'ds-turn-bar-warn'
            : progress.tone === 'success'
              ? 'ds-turn-bar-success'
              : progress.tone === 'danger'
                ? 'ds-turn-bar-danger'
                : progress.actionRequired
                  ? 'ds-turn-bar-info'
                  : 'ds-turn-bar-neutral';

        return (
          <article key={request.id} className="ds-request-card">
            <div className="ds-request-card-head">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--ds-space-100)', flexWrap: 'wrap' }}>
                  <span
                    className="mono"
                    style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtlest)', fontWeight: 600 }}
                  >
                    {request.expedienteNumber ? `${request.expedienteNumber} · #${request.id}` : `#${request.id}`}
                  </span>
                  <h3 className="ds-request-card-title">{request.title}</h3>
                </div>
                <div className="ds-request-card-meta">
                  {request.establishmentBusinessName && <span>{request.establishmentBusinessName}</span>}
                  {request.procedureCode && (
                    <span className="mono">{PROCEDURE_SHORT_CODE[request.procedureCode]}</span>
                  )}
                  <span className="tnum" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    Plazo:{' '}
                    {request.dueAt ? (
                      <>
                        {formatShortDate(request.dueAt)}
                        {overdue && <span className="ds-lozenge ds-lozenge-danger">Vencido</span>}
                      </>
                    ) : (
                      'Inicia tras el pago y presentación'
                    )}
                  </span>
                  {request.status === RequestStatus.SUBSANACION_DOCUMENTAL &&
                    request.documentRequirement && (
                      <span className="tnum" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        Subsanación doc.: {formatShortDate(request.documentRequirement.dueAt)}
                        {isDocumentRequirementOverdue(request) && (
                          <span className="ds-lozenge ds-lozenge-danger">Plazo vencido</span>
                        )}
                      </span>
                    )}
                  {request.status === RequestStatus.OBSERVADO &&
                    request.observationLifting && (
                      <span className="tnum" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        Levantamiento ({request.observationLifting.grantedBusinessDays} d.h.):{' '}
                        {formatShortDate(request.observationLifting.dueAt)}
                        {request.observationLifting.isLate ? (
                          <span className="ds-lozenge ds-lozenge-danger">Presentado fuera de plazo</span>
                        ) : (
                          isLiftingOverdue(request) && (
                            <span className="ds-lozenge ds-lozenge-danger">Plazo vencido</span>
                          )
                        )}
                      </span>
                    )}
                  {request.activeVisit && (
                    <span className="tnum">
                      {request.activeVisit.visitType === 'VERIFICACION_LEVANTAMIENTO'
                        ? 'Visita de verificación: '
                        : 'Visita: '}
                      {formatShortDate(request.activeVisit.scheduledDate)} · {request.activeVisit.startTime}–
                      {request.activeVisit.endTime}
                    </span>
                  )}
                  {request.status === RequestStatus.APROBADO && request.certificate && (
                    <span className="ds-status-meta mono">
                      <span className="ds-status-dot ds-status-dot-success" aria-hidden="true" />
                      <span>Certificado {request.certificate.certificateNumber}</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="ds-card-badges">
                {request.riskLevel && <RiskBadge riskLevel={request.riskLevel} />}
                <StatusBadge status={request.status} />
              </div>
            </div>

            <RequestStepper status={request.status} />

            <div className={`ds-turn-bar ${turnClass}`}>
              <div style={{ flex: '1 1 280px' }}>
                <strong style={{ display: 'block', fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text)' }}>
                  {progress.headline}
                </strong>
                <p style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtle)', marginTop: '2px' }}>
                  {progress.guidance}
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--ds-space-100)', flexWrap: 'wrap' }}>
                {request.status === RequestStatus.PENDIENTE_PAGO && (
                  <button
                    type="button"
                    className="ds-btn ds-btn-sm ds-btn-primary"
                    onClick={() => onCompleteSubmission(request)}
                  >
                    Pagar y presentar <ArrowRightIcon size={14} />
                  </button>
                )}
                {request.status === RequestStatus.SUBSANACION_DOCUMENTAL && (
                  <button
                    type="button"
                    className="ds-btn ds-btn-sm ds-btn-primary"
                    onClick={() => onRespondDocumentRequirement(request)}
                  >
                    Responder observaciones <ArrowRightIcon size={14} />
                  </button>
                )}
                {request.status === RequestStatus.OBSERVADO &&
                  (request.observationLifting?.respondedAt ? (
                    <span className="ds-lozenge ds-lozenge-danger">
                      Descargo extemporáneo registrado · En evaluación municipal
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="ds-btn ds-btn-sm ds-btn-primary"
                      onClick={() => onSubsanate(request)}
                    >
                      Subsanar observaciones <ArrowRightIcon size={14} />
                    </button>
                  ))}
                <button
                  type="button"
                  className="ds-btn ds-btn-sm ds-btn-secondary"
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
