import React, { useMemo, useState } from 'react';
import { RequestStatus, type ItseRequest } from '../types';
import {
  computeOperatorFilterCounts,
  filterOperatorRequests,
  formatShortDate,
  getPendingSuspendedVisit,
  isDocumentRequirementOverdue,
  isLiftingOverdue,
  isLiftingVerificationPendingVisit,
  isRequestOverdue,
  PROCEDURE_SHORT_CODE,
  SUSPENSION_CAUSE_LABELS,
  type OperatorFilterKey,
} from '../utils/request-workflow';
import { AlertCircleIcon, SearchIcon } from './ui/Icons';
import { RiskBadge, StatusBadge } from './ui/StatusBadge';

interface FuncionarioInboxViewProps {
  requests: ItseRequest[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  onViewDetail: (requestId: number) => void;
  onClassifyRisk: (request: ItseRequest) => void;
  onIssueDocumentRequirement: (request: ItseRequest) => void;
  onResolveDocumentRequirement: (request: ItseRequest) => void;
  onAssignInspector: (request: ItseRequest) => void;
  onReview: (request: ItseRequest) => void;
}

const FILTER_OPTIONS: ReadonlyArray<{ key: OperatorFilterKey; label: string }> = [
  { key: 'ALL', label: 'Todos' },
  { key: 'POR_CLASIFICAR', label: 'Por clasificar' },
  { key: 'POR_ASIGNAR', label: 'Por asignar' },
  { key: 'DOC_REVIEW', label: 'Revisión documental' },
  { key: 'LISTOS_DICTAMEN', label: 'Con informe listo' },
  { key: 'OBSERVADOS', label: 'Observados' },
  { key: 'VENCIDOS', label: 'Vencidos' },
];

export const FuncionarioInboxView: React.FC<FuncionarioInboxViewProps> = ({
  requests,
  loading,
  error,
  onRetry,
  onViewDetail,
  onClassifyRisk,
  onIssueDocumentRequirement,
  onResolveDocumentRequirement,
  onAssignInspector,
  onReview,
}) => {
  const [filter, setFilter] = useState<OperatorFilterKey>('ALL');
  const [query, setQuery] = useState('');

  const counts = useMemo(() => computeOperatorFilterCounts(requests), [requests]);
  const filtered = useMemo(
    () => filterOperatorRequests(requests, filter, query),
    [requests, filter, query],
  );

  const renderActions = (req: ItseRequest) => {
    const canClassify = req.status === RequestStatus.POR_CLASIFICAR;
    const canObserveDocs = req.status === RequestStatus.PENDIENTE && !req.documentRequirement;
    const canResolveDocs = req.status === RequestStatus.DOCUMENTOS_SUBSANADOS;
    const docOverdue =
      req.status === RequestStatus.SUBSANACION_DOCUMENTAL && isDocumentRequirementOverdue(req);
    const pendingLiftingVisit = isLiftingVerificationPendingVisit(req);
    const pendingSuspended = getPendingSuspendedVisit(req);
    const requiresSuspensionClosure = Boolean(
      pendingSuspended?.suspensionCause === 'AUSENCIA_ADMINISTRADO' &&
        pendingSuspended.suspensionRequiresClosure,
    );
    const liftingLateOrOverdue =
      req.status === RequestStatus.OBSERVADO &&
      (Boolean(req.observationLifting?.isLate) || isLiftingOverdue(req));
    const canAssign =
      req.status === RequestStatus.PENDIENTE ||
      (req.status === RequestStatus.OBSERVADO && !req.observationLifting);
    const canReschedule =
      req.status === RequestStatus.EN_REVISION &&
      !req.inspectionRespondedAt &&
      !pendingSuspended;
    const canReview =
      req.status === RequestStatus.PENDIENTE ||
      req.status === RequestStatus.EN_REVISION ||
      req.status === RequestStatus.OBSERVADO;
    const reportReady =
      req.status === RequestStatus.EN_REVISION &&
      Boolean(req.latestTechnicalReport) &&
      (!req.observationLifting?.resolvedAt ||
        req.latestTechnicalReport!.generatedAt >= req.observationLifting.resolvedAt);

    return (
      <div className="ds-table-actions">
        {canClassify && (
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-primary"
            onClick={() => onClassifyRisk(req)}
          >
            Clasificar riesgo
          </button>
        )}
        {canResolveDocs && (
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-primary"
            onClick={() => onResolveDocumentRequirement(req)}
          >
            Resolver subsanación
          </button>
        )}
        {docOverdue && (
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-danger"
            onClick={() => onResolveDocumentRequirement(req)}
          >
            Cerrar por vencimiento
          </button>
        )}
        {pendingLiftingVisit && !pendingSuspended && (
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-primary"
            onClick={() => onAssignInspector(req)}
          >
            Agendar verificación
          </button>
        )}
        {pendingSuspended && requiresSuspensionClosure && (
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-danger"
            onClick={() => onReview(req)}
          >
            Denegar por 2.ª ausencia
          </button>
        )}
        {pendingSuspended && !requiresSuspensionClosure && (
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-primary"
            onClick={() => onAssignInspector(req)}
          >
            Programar continuación
          </button>
        )}
        {req.status === RequestStatus.PENDIENTE && (
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-primary"
            onClick={() => onAssignInspector(req)}
          >
            Asignar inspector
          </button>
        )}
        {canObserveDocs && (
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-secondary"
            onClick={() => onIssueDocumentRequirement(req)}
          >
            Observar documentos
          </button>
        )}
        {reportReady && (
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-primary"
            onClick={() => onReview(req)}
          >
            Emitir dictamen
          </button>
        )}
        {liftingLateOrOverdue && (
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-danger"
            onClick={() => onReview(req)}
          >
            Evaluar vencimiento / Denegar
          </button>
        )}
        {canAssign && req.status !== RequestStatus.PENDIENTE && (
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-secondary"
            onClick={() => onAssignInspector(req)}
          >
            Reasignar
          </button>
        )}
        {canReschedule && (
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-secondary"
            onClick={() => onAssignInspector(req)}
          >
            Reprogramar
          </button>
        )}
        {canReview && !reportReady && !liftingLateOrOverdue && !requiresSuspensionClosure && (
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-secondary"
            onClick={() => onReview(req)}
          >
            Emitir dictamen
          </button>
        )}
        <button
          type="button"
          className="ds-btn ds-btn-sm ds-btn-secondary"
          onClick={() => onViewDetail(req.id)}
        >
          Ver detalle
        </button>
      </div>
    );
  };

  const toolbar = (
    <div className="ds-table-toolbar">
      <div className="ds-table-toolbar-row">
        <div className="ds-search-wrap">
          <span className="ds-search-icon" aria-hidden="true">
            <SearchIcon size={15} />
          </span>
          <input
            id="operator-search-input"
            type="search"
            className="ds-input ds-search-input"
            aria-label="Buscar expedientes"
            placeholder="Buscar por expediente, #ID, establecimiento, solicitante o RUC..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <span className="tnum" style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtlest)' }}>
          Mostrando {filtered.length} de {requests.length} expedientes
        </span>
      </div>

      <div className="ds-filter-tabs" role="tablist" aria-label="Filtros de bandeja">
        {FILTER_OPTIONS.map((option) => {
          const active = filter === option.key;
          return (
            <button
              key={option.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(option.key)}
              className={`ds-filter-tab ${active ? 'ds-filter-tab-active' : ''}`}
            >
              <span>{option.label}</span>
              <span className="ds-filter-tab-count">{counts[option.key]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="ds-table-container">
        {toolbar}
        <div className="ds-panel-body">
          <p style={{ color: 'var(--ds-text-subtlest)' }}>Cargando bandeja de expedientes...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="ds-banner ds-banner-danger"
        role="alert"
        style={{ justifyContent: 'space-between', alignItems: 'center' }}
      >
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
        <h3>No hay expedientes en cola</h3>
        <p>Los trámites enviados por los administrados aparecerán aquí para clasificación y revisión.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="ds-table-container">
        {toolbar}

        {filtered.length === 0 ? (
          <div style={{ padding: 'var(--ds-space-400) var(--ds-space-300)', textAlign: 'center' }}>
            <h3 style={{ fontSize: 'var(--ds-text-heading-sm)', fontWeight: 600, color: 'var(--ds-text)' }}>
              Sin resultados para el filtro actual
            </h3>
            <p style={{ margin: 'var(--ds-space-100) auto var(--ds-space-200)', color: 'var(--ds-text-subtle)' }}>
              Ajusta el texto de búsqueda o vuelve a mostrar todos los expedientes.
            </p>
            <button
              type="button"
              className="ds-btn ds-btn-secondary ds-btn-sm"
              onClick={() => {
                setFilter('ALL');
                setQuery('');
              }}
            >
              Limpiar filtros
            </button>
          </div>
        ) : (
          <div className="ds-table-scroll">
            <table className="ds-table">
              <thead>
                <tr>
                  <th>Expediente</th>
                  <th>Riesgo</th>
                  <th>Estado e inspección</th>
                  <th>Plazo</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((req) => {
                  const overdue = isRequestOverdue(req);
                  const showUnassigned =
                    !req.inspector &&
                    (req.status === RequestStatus.PENDIENTE ||
                      req.status === RequestStatus.EN_REVISION ||
                      req.status === RequestStatus.OBSERVADO);
                  const showVisit =
                    Boolean(req.activeVisit) &&
                    req.status !== RequestStatus.APROBADO &&
                    req.status !== RequestStatus.RECHAZADO;
                  const docOverdue =
                    req.status === RequestStatus.SUBSANACION_DOCUMENTAL &&
                    isDocumentRequirementOverdue(req);

                  return (
                    <tr key={req.id}>
                      <td>
                        <div className="ds-table-cell-stack">
                          <span className="mono ds-table-code">
                            {req.expedienteNumber ? `${req.expedienteNumber} · #${req.id}` : `#${req.id}`}
                          </span>
                          <strong className="ds-table-title">{req.title}</strong>
                          <span className="ds-table-meta" style={{ color: 'var(--ds-text-subtlest)' }}>
                            {req.establishmentBusinessName || req.applicantName || req.user?.name || 'Sin titular'}
                            {req.establishmentRuc ? ` · RUC ${req.establishmentRuc}` : ''}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="ds-table-cell-stack">
                          <RiskBadge riskLevel={req.riskLevel} />
                          {req.procedureCode && (
                            <span className="mono ds-table-meta" style={{ color: 'var(--ds-text-subtlest)' }}>
                              {PROCEDURE_SHORT_CODE[req.procedureCode]}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="ds-table-cell-stack">
                          <div style={{ display: 'grid', gap: '4px', justifyItems: 'end' }}>
                    <StatusBadge status={req.status} />
                    {(req.pendingSyncConflictsCount ?? 0) > 0 && (
                      <span className="ds-lozenge ds-lozenge-danger">
                        Conflicto de sincronización ({req.pendingSyncConflictsCount})
                      </span>
                    )}
                  </div>
                          {req.status === RequestStatus.SUBSANACION_DOCUMENTAL && req.documentRequirement && (
                            <span
                              className="ds-table-meta"
                              style={{
                                color: docOverdue ? 'var(--ds-text-danger)' : 'var(--ds-text-subtlest)',
                                fontWeight: docOverdue ? 600 : 400,
                              }}
                            >
                              {docOverdue
                                ? 'Plazo doc. vencido'
                                : `Vence ${formatShortDate(req.documentRequirement.dueAt)}`}
                            </span>
                          )}
                          {req.status === RequestStatus.DOCUMENTOS_SUBSANADOS &&
                            req.documentRequirement?.isLate && (
                              <span
                                className="ds-table-meta"
                                style={{ color: 'var(--ds-text-warning)', fontWeight: 600 }}
                              >
                                Respuesta tardía
                              </span>
                            )}
                          {req.status === RequestStatus.OBSERVADO && req.observationLifting && (
                            <span
                              className="ds-table-meta"
                              style={{
                                color:
                                  req.observationLifting.isLate || isLiftingOverdue(req)
                                    ? 'var(--ds-text-danger)'
                                    : 'var(--ds-text-subtlest)',
                                fontWeight:
                                  req.observationLifting.isLate || isLiftingOverdue(req) ? 600 : 400,
                              }}
                            >
                              {req.observationLifting.isLate
                                ? 'Levantamiento extemporáneo'
                                : isLiftingOverdue(req)
                                  ? 'Plazo de levantamiento vencido'
                                  : `Levantamiento (${req.observationLifting.grantedBusinessDays} d.h.): ${formatShortDate(req.observationLifting.dueAt)}`}
                            </span>
                          )}
                          {isLiftingVerificationPendingVisit(req) && !getPendingSuspendedVisit(req) && (
                            <span
                              className="ds-table-meta"
                              style={{ color: 'var(--ds-text-warning)', fontWeight: 600 }}
                            >
                              Visita presencial por agendar
                            </span>
                          )}
                          {(() => {
                            const suspended = getPendingSuspendedVisit(req);
                            if (!suspended) return null;
                            const causeLabel = suspended.suspensionCause
                              ? SUSPENSION_CAUSE_LABELS[suspended.suspensionCause]
                              : 'Suspensión Art. 12';
                            return (
                              <span
                                className="ds-table-meta"
                                style={{
                                  color: suspended.suspensionRequiresClosure
                                    ? 'var(--ds-text-danger)'
                                    : 'var(--ds-text-warning)',
                                  fontWeight: 600,
                                }}
                              >
                                {suspended.suspensionRequiresClosure
                                  ? `2.ª ausencia/impedimento · Requiere cierre`
                                  : `Visita suspendida · ${causeLabel}`}
                              </span>
                            );
                          })()}
                          {req.inspector ? (
                            <span className="ds-table-meta">Inspector: {req.inspector.name}</span>
                          ) : showUnassigned ? (
                            <span className="ds-table-meta" style={{ color: 'var(--ds-text-subtlest)' }}>
                              Sin inspector asignado
                            </span>
                          ) : null}
                          {showVisit && req.activeVisit && (
                            <span className="tnum ds-table-meta" style={{ color: 'var(--ds-text-subtlest)' }}>
                              Visita: {formatShortDate(req.activeVisit.scheduledDate)} · {req.activeVisit.startTime}–
                              {req.activeVisit.endTime}
                            </span>
                          )}
                          {req.latestTechnicalReport ? (
                            <span
                              className="ds-table-meta"
                              style={{
                                color:
                                  req.inspectionResult === 'CONFORME'
                                    ? 'var(--ds-text-success)'
                                    : 'var(--ds-text-warning)',
                                fontWeight: 600,
                              }}
                            >
                              Informe v{req.latestTechnicalReport.version} (
                              {req.inspectionResult === 'CONFORME' ? 'Conforme' : 'Con obs.'})
                            </span>
                          ) : req.inspectionRespondedAt ? (
                            <span
                              className="ds-table-meta"
                              style={{ color: 'var(--ds-text-warning)', fontWeight: 600 }}
                            >
                              Acta registrada · falta informe
                            </span>
                          ) : null}
                          {(req.pendingSyncConflictsCount ?? 0) > 0 && (
                            <span
                              className="ds-lozenge ds-lozenge-danger"
                              style={{ marginTop: '2px' }}
                            >
                              Conflicto de sincronización ({req.pendingSyncConflictsCount})
                            </span>
                          )}
                          {req.status === RequestStatus.APROBADO && req.certificate && (
                            <span
                              className="mono ds-table-meta"
                              style={{ color: 'var(--ds-text-success)', fontWeight: 600 }}
                            >
                              Certificado {req.certificate.certificateNumber}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="tnum" style={{ whiteSpace: 'nowrap' }}>
                        {req.dueAt ? (
                          <div className="ds-table-cell-stack">
                            <span>{formatShortDate(req.dueAt)}</span>
                            {overdue && <span className="ds-lozenge ds-lozenge-danger">Vencido</span>}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--ds-text-subtlest)' }}>Pendiente de pago</span>
                        )}
                      </td>
                      <td>{renderActions(req)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {filtered.length > 0 && (
        <div className="ds-table-mobile">
          {filtered.map((req) => {
            const overdue = isRequestOverdue(req);
            return (
              <article key={req.id} className="ds-table-mobile-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                  <div className="ds-table-cell-stack">
                    <span className="mono ds-table-code">
                      {req.expedienteNumber ? `${req.expedienteNumber} · #${req.id}` : `#${req.id}`}
                    </span>
                    <h4 className="ds-table-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                      {req.title}
                    </h4>
                    <p className="ds-table-meta" style={{ color: 'var(--ds-text-subtlest)' }}>
                      {req.establishmentBusinessName || req.applicantName || req.user?.name || 'Sin titular'}
                    </p>
                  </div>
                  <div style={{ display: 'grid', gap: '4px', justifyItems: 'end' }}>
                    <StatusBadge status={req.status} />
                    {(req.pendingSyncConflictsCount ?? 0) > 0 && (
                      <span className="ds-lozenge ds-lozenge-danger">
                        Conflicto de sincronización ({req.pendingSyncConflictsCount})
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', fontSize: 'var(--ds-text-label)' }}>
                  <RiskBadge riskLevel={req.riskLevel} />
                  {req.procedureCode && (
                    <span className="mono" style={{ color: 'var(--ds-text-subtle)' }}>
                      {PROCEDURE_SHORT_CODE[req.procedureCode]}
                    </span>
                  )}
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '8px',
                    flexWrap: 'wrap',
                    fontSize: 'var(--ds-text-body-sm)',
                    color: 'var(--ds-text-subtle)',
                  }}
                >
                  <span>
                    <strong style={{ color: 'var(--ds-text)' }}>Inspector:</strong> {req.inspector?.name ?? 'Sin asignar'}
                    {req.activeVisit
                      ? ` (${formatShortDate(req.activeVisit.scheduledDate)} ${req.activeVisit.startTime}–${req.activeVisit.endTime})`
                      : ''}
                    {req.latestTechnicalReport
                      ? ` (Informe v${req.latestTechnicalReport.version})`
                      : req.inspectionRespondedAt
                        ? ' (Falta informe técnico)'
                        : ''}
                    {req.status === RequestStatus.APROBADO && req.certificate
                      ? ` · Cert. ${req.certificate.certificateNumber}`
                      : ''}
                  </span>
                  <span className="tnum" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <strong style={{ color: 'var(--ds-text)' }}>Plazo:</strong>{' '}
                    {req.dueAt ? (
                      <>
                        {formatShortDate(req.dueAt)}
                        {overdue && <span className="ds-lozenge ds-lozenge-danger">Vencido</span>}
                      </>
                    ) : (
                      'Sin iniciar'
                    )}
                  </span>
                </div>

                {renderActions(req)}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
