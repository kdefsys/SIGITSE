import React, { useMemo, useState } from 'react';
import { RequestStatus, type ItseRequest } from '../types';
import {
  computeOperatorFilterCounts,
  filterOperatorRequests,
  formatShortDate,
  isRequestOverdue,
  PROCEDURE_SHORT_CODE,
  type OperatorFilterKey,
} from '../utils/request-workflow';
import { SearchIcon } from './ui/Icons';
import { RiskBadge, StatusBadge } from './ui/StatusBadge';

interface FuncionarioInboxViewProps {
  requests: ItseRequest[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  onViewDetail: (requestId: number) => void;
  onClassifyRisk: (request: ItseRequest) => void;
  onAssignInspector: (requestId: number) => void;
  onReview: (request: ItseRequest) => void;
}

const FILTER_OPTIONS: ReadonlyArray<{ key: OperatorFilterKey; label: string }> = [
  { key: 'ALL', label: 'Todos' },
  { key: 'POR_CLASIFICAR', label: 'Por clasificar' },
  { key: 'POR_ASIGNAR', label: 'Por asignar' },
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
    const canAssign = req.status === RequestStatus.PENDIENTE || req.status === RequestStatus.OBSERVADO;
    const canReview =
      req.status === RequestStatus.PENDIENTE ||
      req.status === RequestStatus.EN_REVISION ||
      req.status === RequestStatus.OBSERVADO;
    const reportReady = req.status === RequestStatus.EN_REVISION && Boolean(req.inspectionRespondedAt);

    return (
      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
        {canClassify && (
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={() => onClassifyRisk(req)}
          >
            Clasificar riesgo
          </button>
        )}
        {req.status === RequestStatus.PENDIENTE && (
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={() => onAssignInspector(req.id)}
          >
            Asignar inspector
          </button>
        )}
        {reportReady && (
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={() => onReview(req)}
          >
            Emitir dictamen
          </button>
        )}
        {canAssign && req.status !== RequestStatus.PENDIENTE && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onAssignInspector(req.id)}
          >
            Reasignar
          </button>
        )}
        {canReview && !reportReady && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onReview(req)}
          >
            Emitir dictamen
          </button>
        )}
        <button
          type="button"
          className="btn btn-subtle btn-sm"
          onClick={() => onViewDetail(req.id)}
        >
          Ver detalle
        </button>
      </div>
    );
  };

  return (
    <div>
      <div className="toolbar">
        <div className="toolbar-top">
          <div className="search-input-wrap">
            <span className="search-input-icon">
              <SearchIcon />
            </span>
            <input
              id="operator-search-input"
              type="search"
              className="field-control"
              aria-label="Buscar expedientes"
              placeholder="Buscar por #ID, establecimiento, solicitante o RUC..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <span className="tnum" style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
            Mostrando {filtered.length} de {requests.length} expedientes
          </span>
        </div>

        <div className="filter-chips" role="group" aria-label="Filtros de bandeja">
          {FILTER_OPTIONS.map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => setFilter(option.key)}
              className={`filter-chip ${filter === option.key ? 'filter-chip-active' : ''}`}
            >
              <span>{option.label}</span>
              <span className="filter-chip-count">{counts[option.key]}</span>
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="card">
          <p style={{ color: 'var(--ink-muted)' }}>Cargando bandeja de expedientes...</p>
        </div>
      ) : error ? (
        <div className="alert alert-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
            Reintentar
          </button>
        </div>
      ) : requests.length === 0 ? (
        <div className="empty-state">
          <h3>No hay expedientes en cola</h3>
          <p>Los trámites enviados por los administrados aparecerán aquí para clasificación y revisión.</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <h3>Sin resultados para el filtro actual</h3>
          <p>Ajusta el texto de búsqueda o vuelve a mostrar todos los expedientes.</p>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setFilter('ALL');
              setQuery('');
            }}
          >
            Limpiar filtros
          </button>
        </div>
      ) : (
        <>
          {/* Tabla densa de escritorio */}
          <div className="op-table-wrap">
            <table className="op-table">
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
                      <td className="mono" style={{ fontWeight: 600, color: 'var(--ink-strong)', whiteSpace: 'nowrap' }}>
                        #{req.id}
                      </td>
                      <td>
                        <strong style={{ display: 'block', color: 'var(--ink-strong)' }}>{req.title}</strong>
                        <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                          {req.establishmentBusinessName || req.applicantName || req.user?.name || 'Sin titular'}
                          {req.establishmentRuc ? ` · RUC ${req.establishmentRuc}` : ''}
                        </span>
                      </td>
                      <td>
                        <RiskBadge riskLevel={req.riskLevel} />
                        {req.procedureCode && (
                          <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--ink-muted)', marginTop: '0.25rem' }}>
                            {PROCEDURE_SHORT_CODE[req.procedureCode]}
                          </div>
                        )}
                      </td>
                      <td>
                        <StatusBadge status={req.status} />
                      </td>
                      <td>
                        {req.inspector ? (
                          <div>
                            <span style={{ color: 'var(--ink-strong)', fontWeight: 500 }}>
                              {req.inspector.name}
                            </span>
                            {req.inspectionRespondedAt && (
                              <div style={{ fontSize: '0.74rem', color: 'var(--success-ink)', fontWeight: 600 }}>
                                Informe listo
                              </div>
                            )}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--ink-muted)', fontSize: '0.8rem' }}>Sin asignar</span>
                        )}
                      </td>
                      <td className="tnum" style={{ whiteSpace: 'nowrap' }}>
                        {req.dueAt ? (
                          <>
                            <span>{formatShortDate(req.dueAt)}</span>
                            {overdue && <span className="deadline-list-alert">Vencido</span>}
                          </>
                        ) : (
                          <span style={{ color: 'var(--ink-muted)' }}>Pendiente de pago</span>
                        )}
                      </td>
                      <td>{renderActions(req)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Vista compacta móvil */}
          <div className="op-mobile-cards">
            {filtered.map((req) => {
              const overdue = isRequestOverdue(req);
              return (
                <article key={req.id} className="op-mobile-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                    <div>
                      <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
                        #{req.id}
                      </span>
                      <h4 style={{ fontSize: '0.96rem', color: 'var(--ink-strong)' }}>{req.title}</h4>
                      <p style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                        {req.establishmentBusinessName || req.applicantName || req.user?.name || 'Sin titular'}
                      </p>
                    </div>
                    <StatusBadge status={req.status} />
                  </div>

                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', fontSize: '0.78rem' }}>
                    <RiskBadge riskLevel={req.riskLevel} />
                    {req.procedureCode && (
                      <span className="mono" style={{ color: 'var(--ink-body)' }}>
                        {PROCEDURE_SHORT_CODE[req.procedureCode]}
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.8rem', color: 'var(--ink-body)' }}>
                    <span>
                      <strong>Inspector:</strong> {req.inspector?.name ?? 'Sin asignar'}
                      {req.inspectionRespondedAt ? ' (Informe listo)' : ''}
                    </span>
                    <span className="tnum">
                      <strong>Plazo:</strong>{' '}
                      {req.dueAt ? (
                        <>
                          {formatShortDate(req.dueAt)}
                          {overdue && <span className="deadline-list-alert">Vencido</span>}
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
        </>
      )}
    </div>
  );
};
