import React, { useMemo, useState } from 'react';
import { RequestStatus, type ItseRequest } from '../types';
import {
  computeOperatorFilterCounts,
  filterOperatorRequests,
  formatShortDate,
  isDocumentRequirementOverdue,
  isRequestOverdue,
  PROCEDURE_SHORT_CODE,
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
    const canAssign = req.status === RequestStatus.PENDIENTE || req.status === RequestStatus.OBSERVADO;
    const canReschedule =
      req.status === RequestStatus.EN_REVISION && !req.inspectionRespondedAt;
    const canReview =
      req.status === RequestStatus.PENDIENTE ||
      req.status === RequestStatus.EN_REVISION ||
      req.status === RequestStatus.OBSERVADO;
    const reportReady = req.status === RequestStatus.EN_REVISION && Boolean(req.inspectionRespondedAt);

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
        {canReview && !reportReady && (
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
          className="ds-btn ds-btn-sm ds-btn-subtle"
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
                  <th>Exp.</th>
                  <th>Establecimiento / Solicitante</th>
                  <th>Riesgo / Tasa</th>
                  <th>Estado</th>
                  <th>Inspector</th>
                  <th>Vencimiento</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((req) => {
                  const overdue = isRequestOverdue(req);
                  return (
                    <tr key={req.id}>
                      <td className="mono" style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                        {req.expedienteNumber ? (
                          <div>
                            <div>{req.expedienteNumber}</div>
                            <span style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtlest)' }}>
                              #{req.id}
                            </span>
                          </div>
                        ) : (
                          `#${req.id}`
                        )}
                      </td>
                      <td>
                        <strong style={{ display: 'block', fontWeight: 600 }}>{req.title}</strong>
                        <span style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtlest)' }}>
                          {req.establishmentBusinessName || req.applicantName || req.user?.name || 'Sin titular'}
                          {req.establishmentRuc ? ` · RUC ${req.establishmentRuc}` : ''}
                        </span>
                      </td>
                      <td>
                        <RiskBadge riskLevel={req.riskLevel} />
                        {req.procedureCode && (
                          <div
                            className="mono"
                            style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtlest)', marginTop: '4px' }}
                          >
                            {PROCEDURE_SHORT_CODE[req.procedureCode]}
                          </div>
                        )}
                      </td>
                      <td>
                        <StatusBadge status={req.status} />
                        {req.status === RequestStatus.SUBSANACION_DOCUMENTAL &&
                          req.documentRequirement && (
                            <div
                              style={{
                                fontSize: 'var(--ds-text-label)',
                                color: isDocumentRequirementOverdue(req)
                                  ? 'var(--ds-text-danger)'
                                  : 'var(--ds-text-subtlest)',
                                marginTop: '4px',
                                fontWeight: isDocumentRequirementOverdue(req) ? 600 : 400,
                              }}
                            >
                              {isDocumentRequirementOverdue(req)
                                ? 'Plazo doc. vencido'
                                : `Vence ${formatShortDate(req.documentRequirement.dueAt)}`}
                            </div>
                          )}
                        {req.status === RequestStatus.DOCUMENTOS_SUBSANADOS &&
                          req.documentRequirement?.isLate && (
                            <div
                              style={{
                                fontSize: 'var(--ds-text-label)',
                                color: 'var(--ds-text-warning)',
                                marginTop: '4px',
                                fontWeight: 600,
                              }}
                            >
                              Respuesta tardía
                            </div>
                          )}
                      </td>
                      <td>
                        {req.inspector ? (
                          <div>
                            <span style={{ fontWeight: 500 }}>{req.inspector.name}</span>
                            {req.activeVisit && (
                              <div
                                className="tnum"
                                style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtle)', marginTop: '2px' }}
                              >
                                {formatShortDate(req.activeVisit.scheduledDate)} · {req.activeVisit.startTime}–{req.activeVisit.endTime}
                              </div>
                            )}
                            {req.latestTechnicalReport ? (
                              <div
                                style={{
                                  fontSize: 'var(--ds-text-label)',
                                  color:
                                    req.inspectionResult === 'CONFORME'
                                      ? 'var(--ds-text-success)'
                                      : 'var(--ds-text-warning)',
                                  fontWeight: 600,
                                }}
                              >
                                Informe v{req.latestTechnicalReport.version} (
                                {req.inspectionResult === 'CONFORME' ? 'Conforme' : 'Con obs.'})
                              </div>
                            ) : req.inspectionRespondedAt ? (
                              <div style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-warning)', fontWeight: 600 }}>
                                Acta registrada · falta informe
                              </div>
                            ) : null}
                            {req.status === RequestStatus.APROBADO && req.certificate && (
                              <div className="mono" style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-success)', fontWeight: 600 }}>
                                Certificado {req.certificate.certificateNumber}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--ds-text-subtlest)', fontSize: 'var(--ds-text-label)' }}>
                            Sin asignar
                          </span>
                        )}
                      </td>
                      <td className="tnum" style={{ whiteSpace: 'nowrap' }}>
                        {req.dueAt ? (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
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
                  <div>
                    <span className="mono" style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtlest)', fontWeight: 600 }}>
                      {req.expedienteNumber ? `${req.expedienteNumber} · #${req.id}` : `#${req.id}`}
                    </span>
                    <h4 style={{ fontSize: 'var(--ds-text-heading-sm)', fontWeight: 600, color: 'var(--ds-text)' }}>
                      {req.title}
                    </h4>
                    <p style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtlest)' }}>
                      {req.establishmentBusinessName || req.applicantName || req.user?.name || 'Sin titular'}
                    </p>
                  </div>
                  <StatusBadge status={req.status} />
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
