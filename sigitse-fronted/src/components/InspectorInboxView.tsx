import React, { useMemo, useState } from 'react';
import type { ItseRequest } from '../types';
import {
  computeInspectorFilterCounts,
  filterAndSortInspectorRequests,
  formatShortDate,
  getInspectorStage,
  getPendingSuspendedVisit,
  isLiftingVerificationPendingVisit,
  isRequestOverdue,
  type InspectorFilterKey,
  type InspectorStageInfo,
} from '../utils/request-workflow';
import { AlertCircleIcon, SearchIcon } from './ui/Icons';
import { StatusBadge } from './ui/StatusBadge';
import type {
  DownloadedInspectionRecord,
  PendingSyncOperation,
} from '../utils/offline-inspection-store';

interface InspectorInboxViewProps {
  requests: ItseRequest[];
  loading: boolean;
  error: string;
  generatingReportId: number | null;
  isOnline?: boolean;
  offlineRecords?: Record<number, DownloadedInspectionRecord>;
  offlineOpsByRequest?: Record<number, PendingSyncOperation[]>;
  downloadingOfflineId?: number | null;
  syncingRequestId?: number | null;
  onDownloadOffline?: (requestId: number) => void;
  onSyncRequest?: (requestId: number) => void;
  onRetry: () => void;
  onInspect: (requestId: number) => void;
  onVerifyLifting: (requestId: number) => void;
  onGenerateReport: (request: ItseRequest) => void;
  onViewDetail: (requestId: number) => void;
}

const FILTER_OPTIONS: ReadonlyArray<{ key: InspectorFilterKey; label: string }> = [
  { key: 'ALL', label: 'Todos' },
  { key: 'VERIFICAR_LEVANTAMIENTO', label: 'Verificar levantamiento' },
  { key: 'POR_INSPECCIONAR', label: 'Por inspeccionar' },
  { key: 'INFORME_PENDIENTE', label: 'Informe pendiente' },
  { key: 'CON_INFORME', label: 'Con informe' },
];

const LOZENGE_CLASS: Record<InspectorStageInfo['badgeTone'], string> = {
  info: 'ds-lozenge-info',
  warning: 'ds-lozenge-warning',
  success: 'ds-lozenge-success',
  neutral: 'ds-lozenge-neutral',
  danger: 'ds-lozenge-danger',
};

function formatRequestMetaLine(req: ItseRequest): string | null {
  const parts: string[] = [];
  if (req.activeVisit) {
    const prefix =
      req.activeVisit.visitType === 'VERIFICACION_LEVANTAMIENTO'
        ? 'Visita verificación'
        : 'Visita';
    parts.push(
      `${prefix}: ${formatShortDate(req.activeVisit.scheduledDate)} · ${req.activeVisit.startTime}–${req.activeVisit.endTime}`,
    );
  }
  const photosCount = req.inspectionPhotos?.length ?? 0;
  if (photosCount > 0) {
    parts.push(`${photosCount} ${photosCount === 1 ? 'foto' : 'fotos'}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

export const InspectorInboxView: React.FC<InspectorInboxViewProps> = ({
  requests,
  loading,
  error,
  generatingReportId,
  isOnline = true,
  offlineRecords = {},
  offlineOpsByRequest = {},
  downloadingOfflineId = null,
  syncingRequestId = null,
  onDownloadOffline,
  onSyncRequest,
  onRetry,
  onInspect,
  onVerifyLifting,
  onGenerateReport,
  onViewDetail,
}) => {
  const [filter, setFilter] = useState<InspectorFilterKey>('ALL');
  const [query, setQuery] = useState('');

  const counts = useMemo(() => computeInspectorFilterCounts(requests), [requests]);
  const filtered = useMemo(
    () => filterAndSortInspectorRequests(requests, filter, query),
    [requests, filter, query],
  );

  const renderOfflineStatus = (req: ItseRequest) => {
    const cached = offlineRecords[req.id];
    const localOps = offlineOpsByRequest[req.id] ?? [];
    const hasConflict =
      (req.pendingSyncConflictsCount ?? 0) > 0 ||
      localOps.some((op) => op.status === 'CONFLICTO');
    const hasError = localOps.some((op) => op.status === 'ERROR');
    const pendingCount = localOps.filter(
      (op) => op.status === 'PENDIENTE' || op.status === 'SINCRONIZANDO',
    ).length;

    if (!cached && !hasConflict && !hasError && pendingCount === 0) {
      return null;
    }

    return (
      <>
        {(hasConflict || hasError || pendingCount > 0) && (
          <div className="ds-card-badges">
            {hasConflict && (
              <span className="ds-lozenge ds-lozenge-danger">
                Conflicto de sincronización
              </span>
            )}
            {hasError && !hasConflict && (
              <span className="ds-lozenge ds-lozenge-danger">Error de sync</span>
            )}
            {pendingCount > 0 && (
              <span className="ds-lozenge ds-lozenge-warning tnum">
                Pendiente de sync ({pendingCount})
              </span>
            )}
          </div>
        )}
        {cached && (
          <span className="ds-status-meta">
            <span className="ds-status-dot ds-status-dot-info" aria-hidden="true" />
            <span>Disponible offline</span>
          </span>
        )}
      </>
    );
  };

  const renderStageBadge = (req: ItseRequest, stageInfo: InspectorStageInfo) => {
    if (stageInfo.stage === 'OTRO' && !getPendingSuspendedVisit(req)) {
      return <StatusBadge status={req.status} />;
    }
    return (
      <span className={`ds-lozenge ${LOZENGE_CLASS[stageInfo.badgeTone]}`}>
        {stageInfo.badgeLabel}
      </span>
    );
  };

  const renderActions = (req: ItseRequest, stageInfo: InspectorStageInfo) => {
    const canVerifyLifting = stageInfo.stage === 'VERIFICAR_LEVANTAMIENTO';
    const awaitingLiftingVisit = isLiftingVerificationPendingVisit(req);
    const pendingSuspended = Boolean(getPendingSuspendedVisit(req));
    const canInspect = stageInfo.stage === 'POR_INSPECCIONAR' && !pendingSuspended;
    const canGenerateReport = stageInfo.stage === 'INFORME_PENDIENTE';
    const isGenerating = generatingReportId === req.id;
    const cachedRecord = offlineRecords[req.id];
    const localOps = offlineOpsByRequest[req.id] ?? [];
    const syncableOpsCount = localOps.filter(
      (op) => op.status === 'PENDIENTE' || op.status === 'ERROR',
    ).length;
    const isDownloading = downloadingOfflineId === req.id;
    const isSyncing = syncingRequestId === req.id;
    const isInProgress =
      req.activeVisit?.status === 'INICIADA' ||
      (req.inspectionCatalog?.items?.length ?? 0) > 0 ||
      Boolean(cachedRecord?.lastLocalSavedAt);

    return (
      <div className="ds-table-actions">
        {canVerifyLifting && (
          <button
            type="button"
            className={`ds-btn ds-btn-sm ${awaitingLiftingVisit ? 'ds-btn-secondary' : 'ds-btn-primary'}`}
            disabled={!isOnline}
            onClick={() => onVerifyLifting(req.id)}
          >
            {awaitingLiftingVisit ? 'Ver verificación' : 'Verificar levantamiento'}
          </button>
        )}
        {canInspect && (
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-primary"
            disabled={!isOnline && !cachedRecord}
            title={
              !isOnline && !cachedRecord
                ? 'Descarga la inspección mientras tengas internet para trabajarla offline.'
                : undefined
            }
            onClick={() => onInspect(req.id)}
          >
            {isInProgress ? 'Continuar inspección' : 'Completar inspección'}
          </button>
        )}
        {canInspect && isOnline && onDownloadOffline && (
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-secondary"
            disabled={isDownloading}
            aria-busy={isDownloading}
            onClick={() => onDownloadOffline(req.id)}
          >
            {isDownloading
              ? 'Descargando...'
              : cachedRecord
                ? 'Actualizar copia offline'
                : 'Descargar offline'}
          </button>
        )}
        {syncableOpsCount > 0 && isOnline && onSyncRequest && (
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-secondary"
            disabled={isSyncing}
            aria-busy={isSyncing}
            onClick={() => onSyncRequest(req.id)}
          >
            {isSyncing ? 'Sincronizando...' : `Sincronizar (${syncableOpsCount})`}
          </button>
        )}
        {canGenerateReport && (
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-primary"
            disabled={isGenerating || !isOnline || (req.pendingSyncConflictsCount ?? 0) > 0}
            aria-busy={isGenerating}
            onClick={() => onGenerateReport(req)}
          >
            {isGenerating ? 'Generando...' : 'Generar informe'}
          </button>
        )}
        <button
          type="button"
          className="ds-btn ds-btn-sm ds-btn-secondary"
          disabled={!isOnline}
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
            id="inspector-search-input"
            type="search"
            className="ds-input ds-search-input"
            aria-label="Buscar inspecciones asignadas"
            placeholder="Buscar por expediente, #ID, establecimiento o RUC..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <span className="ds-status-meta">
            <span
              className={`ds-status-dot ${isOnline ? 'ds-status-dot-success' : 'ds-status-dot-warning'}`}
              aria-hidden="true"
            />
            <span>{isOnline ? 'En línea' : 'Sin conexión · modo offline'}</span>
          </span>
          <span
            className="tnum"
            style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtlest)' }}
          >
            Mostrando {filtered.length} de {requests.length} inspecciones
          </span>
        </div>
      </div>

      <div className="ds-filter-tabs" role="tablist" aria-label="Filtros de inspecciones asignadas">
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
      <div className="ds-panel" role="status" aria-live="polite">
        <div className="ds-panel-body">
          <p style={{ color: 'var(--ds-text-subtlest)' }}>Cargando inspecciones asignadas...</p>
        </div>
      </div>
    );
  }

  if (error && requests.length === 0) {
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
        <h3>No hay inspecciones asignadas</h3>
        <p>Los expedientes que el funcionario te asigne aparecerán aquí para verificar condiciones y emitir informe técnico.</p>
      </div>
    );
  }

  return (
    <div>
      {!isOnline && (
        <div className="ds-banner ds-banner-warning" role="status" style={{ marginBottom: 'var(--ds-space-200)' }}>
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>
            Sin conexión a internet. Se muestran tus visitas descargadas para trabajo en campo; los avances y fotografías se sincronizarán automáticamente al reconectar.
          </span>
        </div>
      )}

      {error && (
        <div className="ds-banner ds-banner-danger" role="alert">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>{error}</span>
        </div>
      )}

      <div className="ds-table-container">
        {toolbar}

        {filtered.length === 0 ? (
          <div style={{ padding: 'var(--ds-space-400) var(--ds-space-300)', textAlign: 'center' }}>
            <h3 style={{ fontSize: 'var(--ds-text-heading-sm)', fontWeight: 600, color: 'var(--ds-text)' }}>
              Sin resultados para el filtro actual
            </h3>
            <p style={{ margin: 'var(--ds-space-100) auto var(--ds-space-200)', color: 'var(--ds-text-subtle)' }}>
              Ajusta el texto de búsqueda o vuelve a mostrar todas tus inspecciones asignadas.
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
                  <th>Avance técnico</th>
                  <th>Plazo</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((req) => {
                  const stageInfo = getInspectorStage(req);
                  const overdue = isRequestOverdue(req);
                  const metaLine = formatRequestMetaLine(req);
                  return (
                    <tr key={req.id}>
                      <td>
                        <div className="ds-table-cell-stack">
                          <span className="mono ds-table-code">
                            {req.expedienteNumber ? `${req.expedienteNumber} · #${req.id}` : `#${req.id}`}
                          </span>
                          <strong className="ds-table-title">{req.title}</strong>
                          {metaLine && <span className="tnum ds-table-meta">{metaLine}</span>}
                        </div>
                      </td>
                      <td>
                        <div className="ds-table-cell-stack">
                          {renderStageBadge(req, stageInfo)}
                          {stageInfo.detailText && (
                            <span className="ds-table-meta">{stageInfo.detailText}</span>
                          )}
                          {renderOfflineStatus(req)}
                        </div>
                      </td>
                      <td className="tnum" style={{ whiteSpace: 'nowrap' }}>
                        {req.dueAt ? (
                          <div className="ds-table-cell-stack">
                            <span>{formatShortDate(req.dueAt)}</span>
                            {overdue && <span className="ds-lozenge ds-lozenge-danger">Vencido</span>}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--ds-text-subtlest)' }}>Sin fecha</span>
                        )}
                      </td>
                      <td>{renderActions(req, stageInfo)}</td>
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
            const stageInfo = getInspectorStage(req);
            const overdue = isRequestOverdue(req);
            const metaLine = formatRequestMetaLine(req);
            return (
              <article key={req.id} className="ds-table-mobile-card">
                <div className="ds-mobile-card-head">
                  <span className="mono ds-table-code">
                    {req.expedienteNumber ? `${req.expedienteNumber} · #${req.id}` : `#${req.id}`}
                  </span>
                  <h4 className="ds-table-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                    {req.title}
                  </h4>
                  {metaLine && <p className="tnum ds-table-meta">{metaLine}</p>}
                </div>

                <div style={{ display: 'grid', gap: '6px' }}>
                  <div className="ds-card-badges">
                    {renderStageBadge(req, stageInfo)}
                  </div>
                  {stageInfo.detailText && (
                    <span className="ds-table-meta">{stageInfo.detailText}</span>
                  )}
                  {renderOfflineStatus(req)}
                </div>

                <div
                  className="tnum"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    flexWrap: 'wrap',
                    fontSize: 'var(--ds-text-body-sm)',
                    color: 'var(--ds-text-subtle)',
                  }}
                >
                  <strong style={{ color: 'var(--ds-text)' }}>Plazo:</strong>{' '}
                  {req.dueAt ? formatShortDate(req.dueAt) : 'Sin fecha'}
                  {overdue && <span className="ds-lozenge ds-lozenge-danger">Vencido</span>}
                </div>

                {renderActions(req, stageInfo)}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
