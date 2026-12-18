import React, { useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import api from '../api/axios';
import { useAuth } from '../context/auth-context';
import { Role, type ConclusionRoute, type ItseRequest } from '../types';
import {
  applicationCaseOptions,
  establishmentFunctionOptions,
  itseProcedureLabel,
  procedureCodeOptions,
  SIMULATED_PAYMENT_NOTICE,
} from '../itse-options';
import { riskCriterionOptions } from '../risk-declaration-options';
import { documentObservationTargetLabel } from '../document-review-options';
import { inspectionCategoryLabel } from '../inspection-checklist-options';
import {
  APPLICANT_CONFORMITY_LABELS,
  DELIVERY_RECEIPT_LABELS,
  INSPECTION_BLOCK_META,
  INSPECTION_CATALOG_VERSION,
  getCatalogItemMeta,
} from '../inspection-catalog-67';
import {
  formatShortDate,
  PROCEDURE_SHORT_CODE,
  RISK_LABELS,
  SUSPENSION_CAUSE_LABELS,
} from '../utils/request-workflow';
import { AlertCircleIcon, CheckIcon, ChevronLeftIcon } from './ui/Icons';
import { RiskBadge, StatusBadge } from './ui/StatusBadge';

type DetailTab = 'resumen' | 'tecnica' | 'pagos' | 'historial';

interface Props {
  requestId: number;
  onBack: () => void;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('es-PE', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(value.length === 10 ? `${value}T00:00:00.000Z` : value));
}

function limaToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value;
  return `${value('year')}-${value('month')}-${value('day')}`;
}

const ACTION_LABELS: Record<string, string> = {
  CLASIFICACION_SOLICITADA: 'Clasificación de riesgo solicitada',
  RIESGO_CLASIFICADO: 'Nivel de riesgo clasificado (Anexo 3)',
  SOLICITUD_PRESENTADA: 'Solicitud presentada formalmente',
  REQUERIMIENTO_DOCUMENTAL_EMITIDO: 'Requerimiento documental único emitido',
  DOCUMENTO_SUBSANACION_ADJUNTADO: 'Documento de subsanación adjuntado',
  SUBSANACION_DOCUMENTAL_ENVIADA: 'Respuesta documental enviada',
  SUBSANACION_DOCUMENTAL_ACEPTADA: 'Subsanación documental aceptada',
  CIERRE_DOCUMENTAL_MOTIVADO: 'Cierre documental desfavorable',
  DECLARACION_JURADA_ADJUNTADA: 'Declaración jurada adjuntada',
  PAGO_ANULADO: 'Pago simulado anulado',
  RESULTADO_INSPECCION_REGISTRADO: 'Resultado de inspección registrado',
  VISITA_PROGRAMADA: 'Visita de inspección programada',
  VISITA_REPROGRAMADA: 'Visita de inspección reprogramada',
  VISITA_INICIADA: 'Visita de inspección iniciada',
  VISITA_SUSPENDIDA: 'Visita de inspección suspendida (Art. 12)',
  VISITA_CONTINUACION_PROGRAMADA: 'Visita de continuación programada',
  EVIDENCIA_FOTOGRAFICA_ADJUNTADA: 'Evidencia fotográfica adjuntada',
  INFORME_TECNICO_EMITIDO: 'Informe técnico y panel fotográfico emitidos',
  CONCLUSION_EMITIDA: 'Documento de conclusión emitido',
  CERTIFICADO_EMITIDO: 'Certificado ITSE demostrativo emitido',
  SUBSANACION_ENVIADA: 'Subsanación enviada por el administrado',
  CONFLICTO_SINCRONIZACION_DETECTADO: 'Conflicto de sincronización offline detectado',
  CONFLICTO_SINCRONIZACION_RESUELTO: 'Conflicto de sincronización descartado',
};

function readableAction(action: string) {
  return (
    ACTION_LABELS[action] ??
    action
      .toLowerCase()
      .replaceAll('_', ' ')
      .replace(/^./, (letter) => letter.toUpperCase())
  );
}

const APPLICANT_CONDITION_LABELS: Record<string, string> = {
  PROPIETARIO: 'Propietario',
  REPRESENTANTE_LEGAL: 'Representante legal',
  CONDUCTOR_ADMINISTRADOR: 'Conductor / administrador',
};

const CHECKLIST_STATUS_STYLE: Record<'CUMPLE' | 'NO_CUMPLE' | 'NO_APLICA', { label: string; tone: string }> = {
  CUMPLE: { label: 'Cumple', tone: 'ds-lozenge-success' },
  NO_CUMPLE: { label: 'No cumple', tone: 'ds-lozenge-danger' },
  NO_APLICA: { label: 'No aplica', tone: 'ds-lozenge-neutral' },
};

const CONCLUSION_ROUTE_LABELS: Record<ConclusionRoute, string> = {
  ORDINARIO_FAVORABLE: 'Procedimiento ordinario favorable',
  ORDINARIO_DESFAVORABLE: 'Procedimiento ordinario desfavorable',
  CIERRE_DOCUMENTAL: 'Cierre documental desfavorable',
  CIERRE_RIESGO_FUERA_ALCANCE: 'Cierre por riesgo fuera del alcance ITSE posterior',
  CIERRE_ANTICIPADO_CAMPO: 'Cierre anticipado de campo (Art. 12)',
};

export const RequestDetailView: React.FC<Props> = ({ requestId, onBack }) => {
  const { user } = useAuth();
  const [request, setRequest] = useState<ItseRequest | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>('resumen');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [downloadingTarget, setDownloadingTarget] = useState<string | null>(null);
  const [dismissingConflictId, setDismissingConflictId] = useState<number | null>(null);
  const [dismissNotes, setDismissNotes] = useState<Record<number, string>>({});

  useEffect(() => {
    let active = true;
    const loadDetail = async () => {
      setLoading(true);
      setError('');
      try {
        const { data } = await api.get<ItseRequest>(`/itse/${requestId}`);
        if (active) setRequest(data);
      } catch (cause: unknown) {
        if (!active) return;
        const message = isAxiosError<{ message?: string | string[] }>(cause)
          ? cause.response?.data?.message
          : undefined;
        setError(
          Array.isArray(message)
            ? message.join('. ')
            : (message ?? 'No se pudo cargar el detalle del expediente.'),
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadDetail();
    return () => {
      active = false;
    };
  }, [requestId]);

  const downloadAttachment = async (endpoint: string, filename: string, target: string, fallbackError: string) => {
    setDownloadingTarget(target);
    setError('');
    try {
      const { data } = await api.get<Blob>(endpoint, { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause: unknown) {
      const message = isAxiosError<{ message?: string | string[] }>(cause)
        ? cause.response?.data?.message
        : undefined;
      setError(Array.isArray(message) ? message.join('. ') : (message ?? fallbackError));
    } finally {
      setDownloadingTarget(null);
    }
  };

  const generateTechnicalReport = async () => {
    setGeneratingReport(true);
    setError('');
    setNotice('');
    try {
      const { data } = await api.post<ItseRequest>(`/itse/${requestId}/technical-report`);
      setRequest(data);
      setNotice(
        data.latestTechnicalReport
          ? `Informe técnico ${data.latestTechnicalReport.reportNumber} disponible para descarga y conclusión.`
          : 'Informe técnico generado correctamente.',
      );
    } catch (cause: unknown) {
      const message = isAxiosError<{ message?: string | string[] }>(cause)
        ? cause.response?.data?.message
        : undefined;
      setError(
        Array.isArray(message)
          ? message.join('. ')
          : (message ?? 'No se pudo generar el informe técnico y panel fotográfico.'),
      );
    } finally {
      setGeneratingReport(false);
    }
  };

  const handleDismissSyncConflict = async (operationId: number) => {
    const note = (dismissNotes[operationId] ?? '').trim();
    if (!note) {
      setError('Ingresa el motivo para descartar el conflicto y conservar la versión vigente.');
      return;
    }

    setDismissingConflictId(operationId);
    setError('');
    setNotice('');
    try {
      const { data } = await api.post<ItseRequest>(
        `/itse/${requestId}/sync-conflicts/${operationId}/dismiss`,
        { note },
      );
      setRequest(data);
      setDismissNotes((current) => {
        const next = { ...current };
        delete next[operationId];
        return next;
      });
      setNotice('Conflicto de sincronización descartado conservando la versión vigente.');
    } catch (cause: unknown) {
      const message = isAxiosError<{ message?: string | string[] }>(cause)
        ? cause.response?.data?.message
        : undefined;
      setError(
        Array.isArray(message)
          ? message.join('. ')
          : (message ?? 'No se pudo descartar el conflicto de sincronización.'),
      );
    } finally {
      setDismissingConflictId(null);
    }
  };

  const overdue = request !== null && request.dueAt !== null && limaToday() > request.dueAt.slice(0, 10);

  const selectedRiskGroups = request?.establishmentRiskDeclaration
    ? riskCriterionOptions.filter(({ criteria }) =>
        criteria.some(([code]) => request.establishmentRiskDeclaration?.criteria[code]),
      )
    : [];

  const appliedCriteria = selectedRiskGroups.flatMap(({ function: fn, label, criteria }) =>
    criteria
      .filter(([code]) => request?.establishmentRiskDeclaration?.criteria[code] === 'APLICA')
      .map(([code, text]) => ({ fn, groupLabel: label, code, text })),
  );

  const notApplicableCriteria = selectedRiskGroups.flatMap(({ label, criteria }) =>
    criteria
      .filter(([code]) => request?.establishmentRiskDeclaration?.criteria[code] === 'NO_CORRESPONDE')
      .map(([code, text]) => ({ groupLabel: label, code, text })),
  );

  const docsCount = request?.documents?.length ?? 0;
  const hasCargoDoc = Boolean(request?.hasCargo || request?.expedienteNumber);
  const baseDocsCount = docsCount + (hasCargoDoc ? 1 : 0);
  const closingDocsCount =
    (request?.latestTechnicalReport ? 1 : 0) +
    (request?.conclusionDocument ? 1 : 0) +
    (request?.certificate ? 1 : 0);
  const totalDocsCount = baseDocsCount + closingDocsCount;
  const historyCount = request?.history?.length ?? 0;
  const canGenerateReport =
    (user?.role === Role.INSPECTOR || user?.role === Role.FUNCIONARIO) &&
    Boolean(request?.inspectionRespondedAt) &&
    !request?.activeVisit;

  return (
    <div>
      <button type="button" className="ds-back-btn" onClick={onBack}>
        <ChevronLeftIcon size={15} />
        <span>Volver a la lista</span>
      </button>

      {error && (
        <div className="ds-banner ds-banner-danger" role="alert">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="ds-banner ds-banner-success" role="status">
          <CheckIcon size={16} className="ds-banner-icon" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="ds-panel">
          <div className="ds-panel-body">
            <p style={{ color: 'var(--ds-text-subtlest)' }}>Cargando expediente #{requestId}...</p>
          </div>
        </div>
      ) : request ? (
        <>
          <section className="ds-panel" aria-labelledby="detail-request-title">
            <div className="ds-panel-body" style={{ paddingBottom: 'var(--ds-space-250)' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 'var(--ds-space-150)',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <span
                    className="mono"
                    style={{
                      display: 'inline-block',
                      marginBottom: '4px',
                      fontSize: 'var(--ds-text-body-sm)',
                      fontWeight: 600,
                      color: 'var(--ds-text-subtlest)',
                    }}
                  >
                    {request.expedienteNumber
                      ? `Expediente ${request.expedienteNumber} · Solicitud #${request.id}`
                      : `Solicitud ITSE #${request.id}`}
                  </span>
                  <h1
                    id="detail-request-title"
                    style={{
                      fontSize: 'var(--ds-text-heading-lg)',
                      lineHeight: 'var(--ds-leading-heading-lg)',
                      fontWeight: 600,
                      color: 'var(--ds-text)',
                      letterSpacing: '-0.01em',
                    }}
                  >
                    {request.title || `Expediente #${request.id}`}
                  </h1>
                  <div className="ds-header-meta-row">
                    {request.riskLevel && <RiskBadge riskLevel={request.riskLevel} />}
                    <StatusBadge status={request.status} />
                    {overdue && <span className="ds-lozenge ds-lozenge-danger">Vencido</span>}
                  </div>
                </div>

                {(request.certificate && request.status === 'APROBADO') ||
                request.hasCargo ||
                request.expedienteNumber ? (
                  <div className="ds-header-actions">
                    {request.certificate && request.status === 'APROBADO' && (
                      <button
                        type="button"
                        className="ds-btn ds-btn-sm ds-btn-primary"
                        disabled={downloadingTarget !== null}
                        onClick={() =>
                          void downloadAttachment(
                            `/itse/${requestId}/certificate/download`,
                            `${request.certificate!.certificateNumber}.pdf`,
                            'certificate',
                            'No se pudo descargar el certificado ITSE.',
                          )
                        }
                      >
                        {downloadingTarget === 'certificate' ? 'Descargando...' : 'Descargar certificado (PDF)'}
                      </button>
                    )}
                    {(request.hasCargo || request.expedienteNumber) && (
                      <button
                        type="button"
                        className="ds-btn ds-btn-sm ds-btn-secondary"
                        disabled={downloadingTarget !== null}
                        onClick={() =>
                          void downloadAttachment(
                            `/itse/${requestId}/cargo/download`,
                            `cargo-${request.expedienteNumber ?? request.id}.pdf`,
                            'cargo',
                            'No se pudo descargar el cargo de recepción.',
                          )
                        }
                      >
                        {downloadingTarget === 'cargo' ? 'Descargando cargo...' : 'Descargar cargo (PDF)'}
                      </button>
                    )}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="ds-detail-kpi-strip">
              <div className="ds-detail-kpi">
                <span className="ds-detail-kpi-label">Procedimiento y tasa</span>
                <span className="ds-detail-kpi-value mono">
                  {request.procedureCode ? PROCEDURE_SHORT_CODE[request.procedureCode] : 'Sin clasificar'}
                </span>
              </div>
              <div className="ds-detail-kpi">
                <span className="ds-detail-kpi-label">Fecha de inicio</span>
                <span className="ds-detail-kpi-value">
                  {request.startedAt ? formatDate(request.startedAt) : 'Aún no presentada'}
                </span>
              </div>
              <div className="ds-detail-kpi">
                <span className="ds-detail-kpi-label">Vencimiento</span>
                <span className="ds-detail-kpi-value">
                  {request.dueAt ? formatDate(request.dueAt) : 'Se calcula al presentar'}
                </span>
              </div>
              <div className="ds-detail-kpi">
                <span className="ds-detail-kpi-label">Inspector asignado</span>
                <span className="ds-detail-kpi-value">
                  {request.inspector?.name ?? 'Sin asignar'}
                  {request.activeVisit
                    ? ` · ${formatDate(request.activeVisit.scheduledDate)} (${request.activeVisit.startTime}–${request.activeVisit.endTime})`
                    : ''}
                </span>
              </div>
            </div>
          </section>

          {overdue && (
            <div className="ds-banner ds-banner-danger" role="status" style={{ marginTop: 'var(--ds-space-200)', marginBottom: 0 }}>
              <AlertCircleIcon size={16} className="ds-banner-icon" />
              <span>El plazo legal de 9 días hábiles venció. El expediente permanece abierto y requiere seguimiento.</span>
            </div>
          )}

          <div className="ds-detail-tabs-wrap">
            <div className="ds-filter-tabs" role="tablist" aria-label="Secciones del expediente">
              <button
                id="detail-tab-resumen"
                type="button"
                role="tab"
                aria-selected={activeTab === 'resumen'}
                className={`ds-filter-tab ${activeTab === 'resumen' ? 'ds-filter-tab-active' : ''}`}
                onClick={() => setActiveTab('resumen')}
              >
                Resumen
              </button>
              <button
                id="detail-tab-tecnica"
                type="button"
                role="tab"
                aria-selected={activeTab === 'tecnica'}
                className={`ds-filter-tab ${activeTab === 'tecnica' ? 'ds-filter-tab-active' : ''}`}
                onClick={() => setActiveTab('tecnica')}
              >
                Evaluación técnica
              </button>
              <button
                id="detail-tab-pagos"
                type="button"
                role="tab"
                aria-selected={activeTab === 'pagos'}
                className={`ds-filter-tab ${activeTab === 'pagos' ? 'ds-filter-tab-active' : ''}`}
                onClick={() => setActiveTab('pagos')}
              >
                <span>Pago y documentos</span>
                <span className="ds-filter-tab-count">{totalDocsCount}</span>
              </button>
              <button
                id="detail-tab-historial"
                type="button"
                role="tab"
                aria-selected={activeTab === 'historial'}
                className={`ds-filter-tab ${activeTab === 'historial' ? 'ds-filter-tab-active' : ''}`}
                onClick={() => setActiveTab('historial')}
              >
                <span>Historial</span>
                <span className="ds-filter-tab-count">{historyCount}</span>
              </button>
            </div>
          </div>

          {activeTab === 'resumen' && (
            <div className="ds-detail-stack" role="tabpanel" aria-labelledby="detail-tab-resumen">
              {request.syncConflicts && request.syncConflicts.length > 0 && (
                <section className="ds-panel">
                  <div
                    className="ds-panel-header"
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}
                  >
                    <div>
                      <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                        Conflictos de sincronización offline
                      </h2>
                      <p className="ds-panel-subtitle">
                        Operaciones offline puestas en cuarentena para evitar sobrescrituras silenciosas.
                      </p>
                    </div>
                    <span className="ds-lozenge ds-lozenge-danger tnum">
                      {request.syncConflicts.length} en cuarentena
                    </span>
                  </div>
                  <div className="ds-panel-body" style={{ display: 'grid', gap: '12px' }}>
                    {request.syncConflicts.map((conflict) => {
                      const noteValue = dismissNotes[conflict.id] ?? '';
                      const isDismissing = dismissingConflictId === conflict.id;
                      const inputId = `dismiss-conflict-note-${conflict.id}`;
                      return (
                        <article
                          key={conflict.id}
                          style={{
                            padding: '12px',
                            border: '1px solid var(--ds-border)',
                            borderRadius: 'var(--ds-radius-md)',
                            backgroundColor: 'var(--ds-surface-sunken)',
                            display: 'grid',
                            gap: '8px',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '8px',
                              flexWrap: 'wrap',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: 'var(--ds-text-body)', color: 'var(--ds-text)' }}>
                                {conflict.operationType === 'SAVE_DRAFT'
                                  ? 'Borrador de catálogo'
                                  : 'Fotografía de inspección'}
                              </strong>
                              <span className="mono" style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtlest)' }}>
                                {conflict.clientOperationId}
                              </span>
                            </div>
                            <span className="ds-lozenge ds-lozenge-danger">En cuarentena</span>
                          </div>

                          <p style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text)' }}>
                            {conflict.conflictReason ?? 'La visita cambió en el servidor respecto al estado descargado.'}
                          </p>

                          <div
                            className="tnum"
                            style={{
                              display: 'flex',
                              gap: '16px',
                              flexWrap: 'wrap',
                              fontSize: 'var(--ds-text-body-sm)',
                              color: 'var(--ds-text-subtle)',
                            }}
                          >
                            <span>
                              <strong>Inspector:</strong> {conflict.actor.name}
                            </span>
                            <span>
                              <strong>Registrado en campo:</strong> {formatDate(conflict.clientRecordedAt)}
                            </span>
                            <span>
                              <strong>Recibido:</strong> {formatDate(conflict.receivedAt)}
                            </span>
                            {conflict.baseRevision !== null && (
                              <span>
                                <strong>Revisión base:</strong> {conflict.baseRevision}
                              </span>
                            )}
                          </div>

                          {user?.role === Role.FUNCIONARIO && conflict.status === 'CONFLICTO' && (
                            <form
                              onSubmit={(event) => {
                                event.preventDefault();
                                void handleDismissSyncConflict(conflict.id);
                              }}
                              style={{ display: 'grid', gap: '8px', marginTop: '4px' }}
                            >
                              <div className="ds-field" style={{ marginBottom: 0 }}>
                                <label className="ds-label" htmlFor={inputId}>
                                  Motivo para descartar y conservar la versión vigente
                                  <span className="ds-required"> *</span>
                                </label>
                                <input
                                  id={inputId}
                                  type="text"
                                  maxLength={1000}
                                  className="ds-input"
                                  placeholder="Ejemplo: Se conserva la visita vigente tras reasignación."
                                  value={noteValue}
                                  disabled={isDismissing}
                                  onChange={(event) =>
                                    setDismissNotes((current) => ({
                                      ...current,
                                      [conflict.id]: event.target.value,
                                    }))
                                  }
                                />
                              </div>
                              <div>
                                <button
                                  type="submit"
                                  className="ds-btn ds-btn-sm ds-btn-primary"
                                  disabled={isDismissing || !noteValue.trim()}
                                  aria-busy={isDismissing}
                                >
                                  {isDismissing
                                    ? 'Descartando...'
                                    : 'Descartar conflicto y conservar versión vigente'}
                                </button>
                              </div>
                            </form>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

              <section className="ds-panel">
                <div className="ds-panel-header">
                  <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                    Datos del trámite
                  </h2>
                </div>
                <div className="ds-panel-body">
                  <dl className="ds-kv-grid">
                    <div>
                      <dt>Tipo de ITSE</dt>
                      <dd>{itseProcedureLabel}</dd>
                    </div>
                    <div>
                      <dt>Supuesto de aplicación</dt>
                      <dd>
                        {applicationCaseOptions.find((option) => option.value === request.applicationCase)?.label ??
                          'No registrado'}
                      </dd>
                    </div>
                    <div>
                      <dt>Función del establecimiento</dt>
                      <dd>
                        {request.establishmentFunctions
                          ?.map(
                            (value) =>
                              establishmentFunctionOptions.find((option) => option.value === value)?.label ?? value,
                          )
                          .join(', ') || 'No registrada'}
                      </dd>
                    </div>
                    <div>
                      <dt>Procedimiento aplicable</dt>
                      <dd>
                        {procedureCodeOptions.find((option) => option.value === request.procedureCode)?.label ??
                          'Pendiente de clasificación'}
                      </dd>
                    </div>
                    {request.description && (
                      <div className="ds-kv-full">
                        <dt>Observaciones adicionales</dt>
                        <dd>{request.description}</dd>
                      </div>
                    )}
                  </dl>
                </div>
              </section>

              <section className="ds-panel">
                <div className="ds-panel-header">
                  <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                    Establecimiento
                  </h2>
                </div>
                <div className="ds-panel-body">
                  <dl className="ds-kv-grid">
                    <div>
                      <dt>Razón social o titular</dt>
                      <dd>{request.establishmentBusinessName || 'No registrado'}</dd>
                    </div>
                    <div>
                      <dt>RUC</dt>
                      <dd className="mono">{request.establishmentRuc || 'No registrado'}</dd>
                    </div>
                    <div>
                      <dt>Giro o actividades</dt>
                      <dd>{request.establishmentActivity || 'No registrado'}</dd>
                    </div>
                    <div>
                      <dt>Horario de atención</dt>
                      <dd>{request.establishmentOpeningHours || 'No registrado'}</dd>
                    </div>
                    <div>
                      <dt>Área ocupada total</dt>
                      <dd className="tnum">
                        {request.establishmentArea == null ? 'No registrada' : `${request.establishmentArea} m²`}
                      </dd>
                    </div>
                    <div>
                      <dt>Pisos de la edificación / donde funciona</dt>
                      <dd className="tnum">
                        {request.establishmentFloorCount ?? '—'} pisos · Nivel {request.establishmentOperatingFloors || '—'}
                      </dd>
                    </div>
                    <div className="ds-kv-full">
                      <dt>Dirección del establecimiento</dt>
                      <dd>
                        {[
                          request.establishmentAddress,
                          request.establishmentReference ? `Ref. ${request.establishmentReference}` : null,
                          request.establishmentLocality,
                          request.establishmentDistrict,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'No registrada'}
                      </dd>
                    </div>
                  </dl>
                </div>
              </section>

              <section className="ds-panel">
                <div className="ds-panel-header">
                  <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                    Solicitante
                  </h2>
                </div>
                <div className="ds-panel-body">
                  <dl className="ds-kv-grid">
                    <div>
                      <dt>Nombre del solicitante</dt>
                      <dd>{request.applicantName ?? 'No registrado'}</dd>
                    </div>
                    <div>
                      <dt>Condición</dt>
                      <dd>
                        {request.applicantCondition
                          ? APPLICANT_CONDITION_LABELS[request.applicantCondition] ?? request.applicantCondition
                          : 'No registrada'}
                      </dd>
                    </div>
                    <div>
                      <dt>Documento de identidad</dt>
                      <dd className="mono">
                        {request.applicantDocumentType && request.applicantDocumentNumber
                          ? `${request.applicantDocumentType} ${request.applicantDocumentNumber}`
                          : 'No registrado'}
                      </dd>
                    </div>
                    <div>
                      <dt>Teléfono</dt>
                      <dd className="mono">{request.applicantPhone ?? 'No registrado'}</dd>
                    </div>
                    <div>
                      <dt>Correo electrónico</dt>
                      <dd>{request.applicantEmail ?? 'No registrado'}</dd>
                    </div>
                    <div>
                      <dt>Cuenta propietaria</dt>
                      <dd>{request.user?.name ?? 'No disponible'}</dd>
                    </div>
                    <div className="ds-kv-full">
                      <dt>Domicilio del solicitante</dt>
                      <dd>{request.applicantAddress || 'No registrado'}</dd>
                    </div>
                  </dl>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'tecnica' && (
            <div className="ds-detail-stack" role="tabpanel" aria-labelledby="detail-tab-tecnica">
              {request.riskLevel && (
                <section className="ds-panel">
                  <div className="ds-panel-header">
                    <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                      Clasificación del nivel de riesgo (Anexo 3)
                    </h2>
                  </div>
                  <div className="ds-panel-body">
                    <dl className="ds-kv-grid">
                      <div>
                        <dt>Nivel de riesgo</dt>
                        <dd>{RISK_LABELS[request.riskLevel]}</dd>
                      </div>
                      <div>
                        <dt>Tasa aplicable</dt>
                        <dd>
                          {procedureCodeOptions.find((option) => option.value === request.procedureCode)?.label ??
                            'No aplica (ITSE previa)'}
                        </dd>
                      </div>
                      <div>
                        <dt>Clasificado por</dt>
                        <dd>{request.riskClassifiedBy?.name ?? 'Funcionario municipal'}</dd>
                      </div>
                      <div>
                        <dt>Fecha de clasificación</dt>
                        <dd>{request.riskClassifiedAt ? formatDate(request.riskClassifiedAt) : 'No registrada'}</dd>
                      </div>
                      <div className="ds-kv-full">
                        <dt>Criterio y sustento</dt>
                        <dd>{request.riskCriterion}</dd>
                      </div>
                    </dl>
                  </div>
                </section>
              )}

              {request.establishmentRiskDeclaration && (
                <section className="ds-panel">
                  <div className="ds-panel-header">
                    <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                      Declaración de características (Anexo 2)
                    </h2>
                    <p className="ds-panel-subtitle">
                      {request.establishmentRiskDeclaration.declarationAccepted
                        ? `Confirmada por ${request.applicantName ?? 'el solicitante'} (${request.applicantDocumentType ?? ''} ${request.applicantDocumentNumber ?? ''}) el ${request.startedAt ? formatDate(request.startedAt) : 'fecha no registrada'}.`
                        : 'Declaración pendiente de confirmación.'}
                    </p>
                  </div>
                  <div className="ds-panel-body">
                    <dl className="ds-kv-grid" style={{ marginBottom: 'var(--ds-space-200)' }}>
                      <div>
                        <dt>Tanque de GLP o combustible sobre los umbrales</dt>
                        <dd>
                          {request.establishmentRiskDeclaration.additionalFactors.glpOrFuel == null
                            ? 'Sin respuesta'
                            : request.establishmentRiskDeclaration.additionalFactors.glpOrFuel
                              ? 'Sí'
                              : 'No'}
                        </dd>
                      </div>
                      <div>
                        <dt>Uso de caldero</dt>
                        <dd>
                          {request.establishmentRiskDeclaration.additionalFactors.boiler == null
                            ? 'Sin respuesta'
                            : request.establishmentRiskDeclaration.additionalFactors.boiler
                              ? 'Sí'
                              : 'No'}
                        </dd>
                      </div>
                    </dl>

                    {appliedCriteria.length > 0 ? (
                      <div>
                        <strong style={{ display: 'block', marginBottom: '8px', fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text)' }}>
                          Criterios marcados como «Aplica» ({appliedCriteria.length})
                        </strong>
                        <ul className="ds-doc-list">
                          {appliedCriteria.map((item) => (
                            <li key={item.code} className="ds-doc-item">
                              <div className="ds-doc-meta">
                                <strong>
                                  <span className="mono">{item.code}</span> · {item.text}
                                </strong>
                                <span>{item.groupLabel}</span>
                              </div>
                              <span className="ds-lozenge ds-lozenge-info">Aplica</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <p style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtle)' }}>
                        Ningún criterio específico del Anexo 2 fue marcado como «Aplica».
                      </p>
                    )}

                    {notApplicableCriteria.length > 0 && (
                      <details className="ds-details-collapse">
                        <summary>Ver {notApplicableCriteria.length} criterios marcados como «No corresponde»</summary>
                        <div className="ds-details-collapse-body">
                          <ul className="ds-doc-list">
                            {notApplicableCriteria.map((item) => (
                              <li key={item.code} className="ds-doc-item">
                                <div className="ds-doc-meta">
                                  <span>
                                    <strong className="mono">{item.code}</strong> · {item.text}
                                  </span>
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </details>
                    )}
                  </div>
                </section>
              )}

              {(request.inspectionRespondedAt ||
                request.inspectionCatalog ||
                (request.inspectionPhotos && request.inspectionPhotos.length > 0)) && (
                <section className="ds-panel">
                  <div
                    className="ds-panel-header"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                        Acta de verificación (Anexo 6a · {INSPECTION_CATALOG_VERSION})
                      </h2>
                      <p className="ds-panel-subtitle">
                        {request.inspectionRespondedAt
                          ? `Registrada el ${formatDate(request.inspectionRespondedAt)}`
                          : 'Borrador de verificación en campo en curso'}
                      </p>
                    </div>
                    {request.inspectionResult && (
                      <span
                        className={`ds-lozenge ${
                          request.inspectionResult === 'CONFORME' ? 'ds-lozenge-success' : 'ds-lozenge-warning'
                        }`}
                      >
                        {request.inspectionResult === 'CONFORME' ? 'Conforme' : 'Con observaciones'}
                      </span>
                    )}
                  </div>
                  <div className="ds-panel-body" style={{ display: 'grid', gap: 'var(--ds-space-200)' }}>
                    {request.inspectionObservation && (
                      <p style={{ fontSize: 'var(--ds-text-body)', color: 'var(--ds-text)' }}>
                        <strong style={{ color: 'var(--ds-text-subtle)' }}>Comentario técnico:</strong>{' '}
                        {request.inspectionObservation}
                      </p>
                    )}

                    {request.inspectionCatalog ? (
                      <>
                        <dl className="ds-kv-grid">
                          <div>
                            <dt>¿Riesgo corresponde al local?</dt>
                            <dd>
                              {request.inspectionCatalog.preChecks.riskMatchesEstablishment === null
                                ? 'Pendiente'
                                : request.inspectionCatalog.preChecks.riskMatchesEstablishment
                                  ? 'Sí corresponde'
                                  : 'No corresponde'}
                            </dd>
                          </div>
                          <div>
                            <dt>¿Local implementado?</dt>
                            <dd>
                              {request.inspectionCatalog.preChecks.establishmentImplemented === null
                                ? 'Pendiente'
                                : request.inspectionCatalog.preChecks.establishmentImplemented
                                  ? 'Sí implementado'
                                  : 'No implementado'}
                            </dd>
                          </div>
                          {request.inspectionCatalog.outcome.applicantConformity && (
                            <div>
                              <dt>Conformidad del administrado</dt>
                              <dd>{APPLICANT_CONFORMITY_LABELS[request.inspectionCatalog.outcome.applicantConformity]}</dd>
                            </div>
                          )}
                          {request.inspectionCatalog.outcome.deliveryReceiptStatus && (
                            <div>
                              <dt>Constancia de entrega</dt>
                              <dd>
                                {DELIVERY_RECEIPT_LABELS[request.inspectionCatalog.outcome.deliveryReceiptStatus]}
                                {request.inspectionCatalog.outcome.deliveryReceiptNote
                                  ? ` (${request.inspectionCatalog.outcome.deliveryReceiptNote})`
                                  : ''}
                              </dd>
                            </div>
                          )}
                        </dl>

                        <div style={{ display: 'grid', gap: '8px', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
                          {INSPECTION_BLOCK_META.map((meta) => {
                            const answersInBlock = request.inspectionCatalog!.items.filter(
                              (item) => getCatalogItemMeta(item.code)?.block === meta.block,
                            );
                            const nonConformingCount = answersInBlock.filter(
                              (item) => item.status === 'NO_CUMPLE',
                            ).length;
                            return (
                              <div
                                key={meta.block}
                                style={{
                                  padding: '10px 12px',
                                  border: '1px solid var(--ds-border)',
                                  borderRadius: 'var(--ds-radius-md)',
                                  background: 'var(--ds-surface-subtle)',
                                }}
                              >
                                <div style={{ fontSize: 'var(--ds-text-label)', fontWeight: 600, color: 'var(--ds-text)' }}>
                                  {meta.shortTitle}
                                </div>
                                <div style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtle)', marginTop: '2px' }}>
                                  {answersInBlock.length} respondidos ·{' '}
                                  <strong style={{ color: nonConformingCount > 0 ? 'var(--ds-text-danger)' : 'var(--ds-text)' }}>
                                    {nonConformingCount} no cumple
                                  </strong>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {request.inspectionCatalog.items.some((item) => item.status === 'NO_CUMPLE') && (
                          <div>
                            <h3 style={{ fontSize: 'var(--ds-text-heading-xs)', fontWeight: 600, color: 'var(--ds-text-danger)', marginBottom: '8px' }}>
                              Incumplimientos detectados
                            </h3>
                            <ul className="ds-doc-list">
                              {request.inspectionCatalog.items
                                .filter((item) => item.status === 'NO_CUMPLE')
                                .map((item) => {
                                  const meta = getCatalogItemMeta(item.code);
                                  return (
                                    <li key={item.code} className="ds-doc-item">
                                      <div className="ds-doc-meta">
                                        <strong>
                                          {item.code} · {meta?.group ?? 'Verificación'}: {meta?.text ?? ''}
                                        </strong>
                                        {item.detail && (
                                          <span>
                                            <strong>Hallazgo:</strong> {item.detail}
                                          </span>
                                        )}
                                        {item.noPhotoReason && (
                                          <span>
                                            <strong>Imposibilidad fotográfica:</strong> {item.noPhotoReason}
                                          </span>
                                        )}
                                      </div>
                                      <span className="ds-lozenge ds-lozenge-danger">No cumple</span>
                                    </li>
                                  );
                                })}
                            </ul>
                          </div>
                        )}

                        {request.inspectionCatalog.items.length > 0 && (
                          <details className="ds-details-collapse">
                            <summary>
                              Ver catálogo completo ({request.inspectionCatalog.items.length} ítems respondidos)
                            </summary>
                            <div className="ds-details-collapse-body">
                              <ul className="ds-doc-list">
                                {request.inspectionCatalog.items.map((item) => {
                                  const style = CHECKLIST_STATUS_STYLE[item.status];
                                  const meta = getCatalogItemMeta(item.code);
                                  return (
                                    <li key={item.code} className="ds-doc-item">
                                      <div className="ds-doc-meta">
                                        <strong>
                                          {item.code} · {meta?.group ?? 'Verificación'}
                                        </strong>
                                        <span>{meta?.text ?? ''}</span>
                                        {item.detail && <span>Detalle: {item.detail}</span>}
                                        {item.noPhotoReason && <span>Sin foto: {item.noPhotoReason}</span>}
                                      </div>
                                      <span className={`ds-lozenge ${style.tone}`}>{style.label}</span>
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>
                          </details>
                        )}
                      </>
                    ) : (
                      request.inspectionChecklist &&
                      request.inspectionChecklist.length > 0 && (
                        <ul className="ds-doc-list">
                          {request.inspectionChecklist.map((item) => {
                            const meta = CHECKLIST_STATUS_STYLE[item.status];
                            return (
                              <li key={item.code} className="ds-doc-item">
                                <div className="ds-doc-meta">
                                  <strong>{inspectionCategoryLabel(item.code)}</strong>
                                  {item.detail && <span>{item.detail}</span>}
                                </div>
                                <span className={`ds-lozenge ${meta.tone}`}>{meta.label}</span>
                              </li>
                            );
                          })}
                        </ul>
                      )
                    )}
                  </div>
                </section>
              )}

              {((request.inspectionPhotos && request.inspectionPhotos.length > 0) ||
                request.inspectionCatalog?.outcome?.panelNoPhotoReason) && (
                <section className="ds-panel">
                  <div
                    className="ds-panel-header"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                        Panel fotográfico de inspección
                      </h2>
                      <p className="ds-panel-subtitle">
                        Evidencias gráficas registradas durante la diligencia en campo.
                      </p>
                    </div>
                    <span className="ds-lozenge ds-lozenge-info tnum">
                      {request.inspectionPhotos?.length ?? 0} foto(s)
                    </span>
                  </div>
                  <div className="ds-panel-body">
                    {request.inspectionPhotos && request.inspectionPhotos.length > 0 ? (
                      <ul className="ds-doc-list">
                        {request.inspectionPhotos.map((photo) => (
                          <li key={photo.id} className="ds-doc-item">
                            <div className="ds-doc-meta">
                              <strong>
                                {photo.itemCode ? `[${photo.itemCode}] ` : '[Panel general] '}
                                {photo.caption}
                              </strong>
                              <span>
                                {photo.originalName} · {(photo.size / 1024).toFixed(1)} KB
                              </span>
                            </div>
                            <button
                              type="button"
                              className="ds-btn ds-btn-sm ds-btn-secondary"
                              disabled={downloadingTarget !== null}
                              onClick={() =>
                                void downloadAttachment(
                                  `/itse/${requestId}/inspection-photos/${photo.id}/download`,
                                  photo.originalName,
                                  `photo-${photo.id}`,
                                  'No se pudo descargar la fotografía de inspección.',
                                )
                              }
                            >
                              {downloadingTarget === `photo-${photo.id}` ? 'Descargando...' : 'Descargar foto'}
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p style={{ fontSize: 'var(--ds-text-body)', color: 'var(--ds-text-subtle)' }}>
                        <strong>Imposibilidad fotográfica registrada:</strong>{' '}
                        {request.inspectionCatalog?.outcome?.panelNoPhotoReason}
                      </p>
                    )}
                  </div>
                </section>
              )}

              {(request.latestTechnicalReport || canGenerateReport) && (
                <section className="ds-panel">
                  <div
                    className="ds-panel-header"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                        Informe técnico y panel fotográfico consolidado
                      </h2>
                      <p className="ds-panel-subtitle">
                        Versión inmutable con evaluación completa, SHA-256 y evidencias fotográficas.
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {canGenerateReport && (
                        <button
                          type="button"
                          className="ds-btn ds-btn-sm ds-btn-secondary"
                          disabled={
                            generatingReport ||
                            downloadingTarget !== null ||
                            (request.pendingSyncConflictsCount ?? 0) > 0
                          }
                          aria-busy={generatingReport}
                          onClick={() => void generateTechnicalReport()}
                        >
                          {generatingReport
                            ? 'Generando informe...'
                            : request.latestTechnicalReport
                              ? 'Actualizar versión del informe'
                              : 'Generar informe técnico y panel'}
                        </button>
                      )}
                      {request.latestTechnicalReport && (
                        <button
                          type="button"
                          className="ds-btn ds-btn-sm ds-btn-primary"
                          disabled={downloadingTarget !== null}
                          onClick={() =>
                            void downloadAttachment(
                              `/itse/${requestId}/technical-report/download`,
                              `${request.latestTechnicalReport!.reportNumber}.pdf`,
                              'technical-report',
                              'No se pudo descargar el informe técnico.',
                            )
                          }
                        >
                          {downloadingTarget === 'technical-report'
                            ? 'Descargando...'
                            : 'Descargar informe (PDF)'}
                        </button>
                      )}
                    </div>
                  </div>
                  {(request.pendingSyncConflictsCount ?? 0) > 0 && (
                    <div className="ds-panel-body" style={{ paddingBottom: request.latestTechnicalReport ? 0 : undefined }}>
                      <div className="ds-banner ds-banner-warning" role="alert" style={{ marginBottom: 0 }}>
                        <AlertCircleIcon size={16} className="ds-banner-icon" />
                        <span>
                          La emisión del informe técnico está bloqueada mientras existan conflictos de sincronización en cuarentena.
                        </span>
                      </div>
                    </div>
                  )}
                  {request.latestTechnicalReport && (
                    <div className="ds-panel-body">
                      <dl className="ds-kv-grid">
                        <div>
                          <dt>Número de informe</dt>
                          <dd className="mono">{request.latestTechnicalReport.reportNumber}</dd>
                        </div>
                        <div>
                          <dt>Versión e integridad</dt>
                          <dd className="mono">
                            v{request.latestTechnicalReport.version} · {request.latestTechnicalReport.sha256.slice(0, 16)}
                          </dd>
                        </div>
                        <div>
                          <dt>Fotografías incluidas</dt>
                          <dd className="tnum">{request.latestTechnicalReport.photoCount} foto(s)</dd>
                        </div>
                        <div>
                          <dt>Fecha de emisión</dt>
                          <dd>{formatDate(request.latestTechnicalReport.generatedAt)}</dd>
                        </div>
                      </dl>
                    </div>
                  )}
                </section>
              )}

              {request.observationLifting && (
                <section className="ds-panel">
                  <div
                    className="ds-panel-header"
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}
                  >
                    <div>
                      <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                        Levantamiento de observaciones (Art. 23 · D.S. N.° 002-2018-PCM)
                      </h2>
                      <p className="ds-panel-subtitle">
                        Plazo otorgado: {request.observationLifting.grantedBusinessDays} día(s) hábil(es) · Publicado:{' '}
                        {formatDate(request.observationLifting.publishedAt)} · Vence:{' '}
                        {formatDate(request.observationLifting.dueAt)}
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <span
                        className={`ds-lozenge ${
                          request.observationLifting.status === 'RESUELTO_CONFORME'
                            ? 'ds-lozenge-success'
                            : request.observationLifting.status === 'RESUELTO_CON_OBSERVACIONES' ||
                                request.observationLifting.status === 'VENCIDO_CERRADO'
                              ? 'ds-lozenge-danger'
                              : request.observationLifting.status === 'EN_VERIFICACION' ||
                                  request.observationLifting.status === 'PRESENTADO'
                                ? 'ds-lozenge-info'
                                : 'ds-lozenge-warning'
                        }`}
                      >
                        {request.observationLifting.status.replaceAll('_', ' ')}
                      </span>
                      {request.observationLifting.verificationMode && (
                        <span className="ds-lozenge ds-lozenge-neutral">
                          Modalidad: {request.observationLifting.verificationMode}
                        </span>
                      )}
                      {request.observationLifting.isLate && (
                        <span className="ds-lozenge ds-lozenge-danger">Extemporáneo</span>
                      )}
                    </div>
                  </div>
                  <div className="ds-panel-body" style={{ display: 'grid', gap: 'var(--ds-space-200)' }}>
                    {request.observationLifting.responseNote && (
                      <div>
                        <strong style={{ display: 'block', fontSize: 'var(--ds-text-body-sm)', marginBottom: '4px' }}>
                          Descargo general del administrado
                          {request.observationLifting.respondedAt &&
                            ` (${formatDate(request.observationLifting.respondedAt)})`}
                        </strong>
                        <p style={{ fontSize: 'var(--ds-text-body)', whiteSpace: 'pre-wrap' }}>
                          {request.observationLifting.responseNote}
                        </p>
                      </div>
                    )}

                    {(() => {
                      const liftingDocs =
                        request.observationLifting.documents &&
                        request.observationLifting.documents.length > 0
                          ? request.observationLifting.documents
                          : (request.documents?.filter(
                              (doc) => doc.documentType === 'LEVANTAMIENTO_OBSERVACIONES',
                            ) ?? []);
                      if (liftingDocs.length === 0) return null;
                      return (
                        <div>
                          <strong style={{ display: 'block', fontSize: 'var(--ds-text-body-sm)', marginBottom: '6px' }}>
                            Evidencia adjunta del administrado ({liftingDocs.length})
                          </strong>
                          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                            {liftingDocs.map((doc) => {
                              const key = `lifting-doc-${doc.id}`;
                              return (
                                <button
                                  key={doc.id}
                                  type="button"
                                  className="ds-btn ds-btn-sm ds-btn-secondary"
                                  disabled={downloadingTarget === key}
                                  onClick={() =>
                                    void downloadAttachment(
                                      `/itse/${request.id}/documents/${doc.id}/download`,
                                      doc.originalName,
                                      key,
                                      'No se pudo descargar el documento del levantamiento.',
                                    )
                                  }
                                >
                                  {downloadingTarget === key ? 'Descargando...' : doc.originalName}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}

                    {request.observationLifting.resolutionSummary && (
                      <div>
                        <strong style={{ display: 'block', fontSize: 'var(--ds-text-body-sm)', marginBottom: '4px' }}>
                          Resultado de verificación del inspector
                          {request.observationLifting.resolvedAt &&
                            ` (${formatDate(request.observationLifting.resolvedAt)})`}
                        </strong>
                        <p style={{ fontSize: 'var(--ds-text-body)', whiteSpace: 'pre-wrap' }}>
                          {request.observationLifting.resolutionSummary}
                        </p>
                      </div>
                    )}

                    {request.observationLifting.items.length > 0 && (
                      <div className="ds-table-scroll">
                        <table className="ds-table">
                          <thead>
                            <tr>
                              <th>Ítem</th>
                              <th>Observación original</th>
                              <th>Descargo administrado</th>
                              <th>Verificación</th>
                            </tr>
                          </thead>
                          <tbody>
                            {request.observationLifting.items.map((item) => (
                              <tr key={item.id}>
                                <td>
                                  <span className="mono">[{item.itemCode}]</span> {item.itemLabel}
                                </td>
                                <td style={{ color: 'var(--ds-text-danger)' }}>{item.originalDetail}</td>
                                <td>{item.applicantResponse || '—'}</td>
                                <td>
                                  <span
                                    className={`ds-lozenge ${
                                      item.outcome === 'CUMPLE'
                                        ? 'ds-lozenge-success'
                                        : item.outcome === 'NO_CUMPLE'
                                          ? 'ds-lozenge-danger'
                                          : 'ds-lozenge-neutral'
                                    }`}
                                  >
                                    {item.outcome.replaceAll('_', ' ')}
                                  </span>
                                  {item.verificationNote && (
                                    <p style={{ fontSize: 'var(--ds-text-label)', marginTop: '4px' }}>
                                      {item.verificationNote}
                                    </p>
                                  )}
                                  {item.evidenceSummary && (
                                    <p style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtle)', marginTop: '2px' }}>
                                      Evidencia: {item.evidenceSummary}
                                    </p>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {(request.reviewObservation || (request.reviewCategories && request.reviewCategories.length > 0)) && (
                <section className="ds-panel">
                  <div className="ds-panel-header">
                    <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                      Observaciones del dictamen
                    </h2>
                  </div>
                  <div className="ds-panel-body">
                    {request.reviewCategories && request.reviewCategories.length > 0 && (
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: 'var(--ds-space-150)' }}>
                        {request.reviewCategories.map((code) => (
                          <span key={code} className="ds-lozenge ds-lozenge-warning">
                            {inspectionCategoryLabel(code)}
                          </span>
                        ))}
                      </div>
                    )}
                    {request.reviewObservation && (
                      <p style={{ fontSize: 'var(--ds-text-body)', color: 'var(--ds-text)', whiteSpace: 'pre-wrap' }}>
                        {request.reviewObservation}
                      </p>
                    )}
                  </div>
                </section>
              )}

              {request.documentRequirement && (
                <section className="ds-panel">
                  <div
                    className="ds-panel-header"
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}
                  >
                    <div>
                      <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                        Revisión documental (requerimiento único · 2 días hábiles)
                      </h2>
                      <p className="ds-panel-subtitle">
                        Publicado el {formatDate(request.documentRequirement.publishedAt)} · Vencimiento:{' '}
                        {formatDate(request.documentRequirement.dueAt)}
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      <span
                        className={`ds-lozenge ${
                          request.documentRequirement.status === 'ACEPTADO'
                            ? 'ds-lozenge-success'
                            : request.documentRequirement.status === 'RECHAZADO' ||
                                request.documentRequirement.status === 'VENCIDO_CERRADO'
                              ? 'ds-lozenge-danger'
                              : request.documentRequirement.status === 'RESPONDIDO'
                                ? 'ds-lozenge-info'
                                : 'ds-lozenge-warning'
                        }`}
                      >
                        {request.documentRequirement.status === 'ACEPTADO'
                          ? 'Subsanación aceptada'
                          : request.documentRequirement.status === 'RECHAZADO'
                            ? 'Cerrado desfavorable'
                            : request.documentRequirement.status === 'VENCIDO_CERRADO'
                              ? 'Cerrado por vencimiento'
                              : request.documentRequirement.status === 'RESPONDIDO'
                                ? 'Respondido'
                                : 'Pendiente de respuesta'}
                      </span>
                      {request.documentRequirement.isLate && (
                        <span className="ds-lozenge ds-lozenge-warning">Respuesta tardía</span>
                      )}
                    </div>
                  </div>
                  <div className="ds-panel-body">
                    {request.documentRequirement.summary && (
                      <p style={{ fontSize: 'var(--ds-text-body)', marginBottom: 'var(--ds-space-150)' }}>
                        <strong>Nota general:</strong> {request.documentRequirement.summary}
                      </p>
                    )}

                    <ul className="ds-doc-list">
                      {request.documentRequirement.observations.map((obs, idx) => (
                        <li key={obs.id} className="ds-doc-item" style={{ alignItems: 'flex-start' }}>
                          <div className="ds-doc-meta">
                            <strong>
                              {idx + 1}. {documentObservationTargetLabel(obs.targetField)}
                            </strong>
                            <span>
                              <strong>Defecto:</strong> {obs.defect}
                            </span>
                            <span>
                              <strong>Corrección solicitada:</strong> {obs.requestedCorrection}
                            </span>
                            {obs.resolutionNote && (
                              <span>
                                <strong>Decisión:</strong> {obs.resolutionNote}
                              </span>
                            )}
                          </div>
                          <span
                            className={`ds-lozenge ${
                              obs.resolutionStatus === 'ACEPTADA'
                                ? 'ds-lozenge-success'
                                : obs.resolutionStatus === 'MANTENIDA'
                                  ? 'ds-lozenge-danger'
                                  : 'ds-lozenge-neutral'
                            }`}
                          >
                            {obs.resolutionStatus === 'ACEPTADA'
                              ? 'Aceptada'
                              : obs.resolutionStatus === 'MANTENIDA'
                                ? 'Mantenida'
                                : 'Pendiente'}
                          </span>
                        </li>
                      ))}
                    </ul>

                    {request.documentRequirement.responseText && (
                      <div style={{ marginTop: 'var(--ds-space-200)' }}>
                        <h3 style={{ fontSize: 'var(--ds-text-heading-xs)', fontWeight: 600, marginBottom: '4px' }}>
                          Respuesta del administrado
                          {request.documentRequirement.respondedAt
                            ? ` (${formatDate(request.documentRequirement.respondedAt)})`
                            : ''}
                        </h3>
                        <p style={{ fontSize: 'var(--ds-text-body)', whiteSpace: 'pre-wrap' }}>
                          {request.documentRequirement.responseText}
                        </p>
                      </div>
                    )}

                    {request.documentRequirement.resolutionSummary && (
                      <div style={{ marginTop: 'var(--ds-space-150)' }}>
                        <h3 style={{ fontSize: 'var(--ds-text-heading-xs)', fontWeight: 600, marginBottom: '4px' }}>
                          Resolución municipal
                        </h3>
                        <p style={{ fontSize: 'var(--ds-text-body)', whiteSpace: 'pre-wrap' }}>
                          {request.documentRequirement.resolutionSummary}
                        </p>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {request.visits && request.visits.length > 0 && (
                <section className="ds-panel">
                  <div className="ds-panel-header">
                    <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                      Agenda e historial de visitas ({request.visits.length})
                    </h2>
                  </div>
                  <div className="ds-panel-body">
                    <ul className="ds-doc-list">
                      {request.visits.map((visit) => (
                        <li key={visit.id} className="ds-doc-item" style={{ alignItems: 'flex-start' }}>
                          <div className="ds-doc-meta">
                            <strong>
                              {formatDate(visit.scheduledDate)} ·{' '}
                              <span className="mono">
                                {visit.startTime}–{visit.endTime}
                              </span>{' '}
                              · {visit.inspector.name}
                            </strong>
                            <span>
                              {visit.visitType === 'VERIFICACION_LEVANTAMIENTO'
                                ? 'Verificación de levantamiento'
                                : visit.visitType === 'CONTINUACION'
                                  ? 'Continuación de diligencia'
                                  : 'Visita inicial'}
                              {visit.notes ? ` · ${visit.notes}` : ''}
                            </span>
                            {visit.cancelReason && (
                              <span style={{ color: 'var(--ds-text-danger)' }}>
                                Motivo de reprogramación/cancelación: {visit.cancelReason}
                              </span>
                            )}
                            {visit.resumptionCommunication && (
                              <span style={{ color: 'var(--ds-text-subtle)' }}>
                                Comunicación de reanudación: {visit.resumptionCommunication}
                              </span>
                            )}
                            {visit.status === 'SUSPENDIDA' && (
                              <div style={{ display: 'grid', gap: '4px', marginTop: '4px' }}>
                                <span style={{ color: 'var(--ds-text-warning)', fontWeight: 600 }}>
                                  {visit.suspensionActaNumber ?? `ACTA-SUSP-#${visit.id}`} ·{' '}
                                  {visit.suspensionCause
                                    ? SUSPENSION_CAUSE_LABELS[visit.suspensionCause]
                                    : 'Suspensión Art. 12'}
                                  {visit.suspensionRequiresClosure
                                    ? ' (Reincidencia · Exige cierre)'
                                    : visit.suggestedResumeDate
                                      ? ` · Sugerida hasta ${formatShortDate(visit.suggestedResumeDate)}`
                                      : ''}
                                </span>
                                {visit.suspensionDetail && (
                                  <span style={{ color: 'var(--ds-text)' }}>
                                    Sustento: {visit.suspensionDetail}
                                  </span>
                                )}
                                <div>
                                  <button
                                    type="button"
                                    className="ds-btn ds-btn-sm ds-btn-secondary"
                                    disabled={downloadingTarget === `suspension-acta-${visit.id}`}
                                    onClick={() =>
                                      void downloadAttachment(
                                        `/itse/${request.id}/visits/${visit.id}/suspension-acta/download`,
                                        `${visit.suspensionActaNumber ?? `ACTA-SUSP-${request.id}-V${visit.id}`}.pdf`,
                                        `suspension-acta-${visit.id}`,
                                        'No se pudo descargar el acta de suspensión.',
                                      )
                                    }
                                  >
                                    {downloadingTarget === `suspension-acta-${visit.id}`
                                      ? 'Descargando...'
                                      : 'Descargar acta de suspensión (PDF)'}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                          <span
                            className={`ds-lozenge ${
                              visit.status === 'FINALIZADA'
                                ? 'ds-lozenge-success'
                                : visit.status === 'CANCELADA'
                                  ? 'ds-lozenge-neutral'
                                  : visit.status === 'SUSPENDIDA'
                                    ? 'ds-lozenge-warning'
                                    : 'ds-lozenge-info'
                            }`}
                          >
                            {visit.status === 'PROGRAMADA'
                              ? 'Programada'
                              : visit.status === 'INICIADA'
                                ? 'Iniciada'
                                : visit.status === 'FINALIZADA'
                                  ? 'Finalizada'
                                  : visit.status === 'SUSPENDIDA'
                                    ? 'Suspendida'
                                    : 'Cancelada'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>
              )}

              {request.subsanationSubmittedAt && request.subsanationNote && (
                <section className="ds-panel">
                  <div className="ds-panel-header">
                    <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                      Subsanación del administrado
                    </h2>
                    <p className="ds-panel-subtitle">Enviada el {formatDate(request.subsanationSubmittedAt)}</p>
                  </div>
                  <div className="ds-panel-body">
                    <p style={{ fontSize: 'var(--ds-text-body)', color: 'var(--ds-text)', whiteSpace: 'pre-wrap' }}>
                      {request.subsanationNote}
                    </p>
                  </div>
                </section>
              )}

              {!request.riskLevel &&
                !request.establishmentRiskDeclaration &&
                !request.documentRequirement &&
                !(request.visits && request.visits.length > 0) &&
                !request.inspectionRespondedAt &&
                !request.inspectionCatalog &&
                !(request.inspectionPhotos && request.inspectionPhotos.length > 0) &&
                !request.reviewObservation && (
                  <div className="ds-panel">
                    <div className="ds-panel-body">
                      <p style={{ color: 'var(--ds-text-subtle)' }}>
                        Aún no hay evaluaciones técnicas registradas para este expediente.
                      </p>
                    </div>
                  </div>
                )}
            </div>
          )}

          {activeTab === 'pagos' && (
            <div className="ds-detail-stack" role="tabpanel" aria-labelledby="detail-tab-pagos">
              <section className="ds-panel">
                <div className="ds-panel-header">
                  <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                    Pago por derecho de trámite (simulado)
                  </h2>
                  <p className="ds-panel-subtitle">{SIMULATED_PAYMENT_NOTICE}</p>
                </div>
                <div className="ds-panel-body">
                  {request.payment ? (
                    <dl className="ds-kv-grid">
                      <div>
                        <dt>Comprobante</dt>
                        <dd className="mono">{request.payment.receiptNumber}</dd>
                      </div>
                      <div>
                        <dt>Tasa aplicada</dt>
                        <dd className="tnum">S/ {request.payment.amount.toFixed(2)}</dd>
                      </div>
                      <div>
                        <dt>Fecha de pago</dt>
                        <dd>{formatDate(request.payment.paymentDate)}</dd>
                      </div>
                      <div>
                        <dt>Estado</dt>
                        <dd>
                          <span className="ds-lozenge ds-lozenge-success">Registrado</span>
                        </dd>
                      </div>
                    </dl>
                  ) : (
                    <p style={{ color: 'var(--ds-text-subtle)', fontSize: 'var(--ds-text-body)' }}>
                      No hay pago vigente registrado.
                    </p>
                  )}

                  {request.payments?.filter((item) => item.status === 'ANULADO').length ? (
                    <details className="ds-details-collapse">
                      <summary>
                        Ver pagos anulados ({request.payments.filter((item) => item.status === 'ANULADO').length})
                      </summary>
                      <div className="ds-details-collapse-body">
                        <ul className="ds-doc-list">
                          {request.payments
                            .filter((item) => item.status === 'ANULADO')
                            .map((item) => (
                              <li key={item.id} className="ds-doc-item">
                                <div className="ds-doc-meta">
                                  <strong className="mono">
                                    {item.receiptNumber} · S/ {item.amount.toFixed(2)}
                                  </strong>
                                  <span>
                                    Anulado {item.annulledAt ? formatDate(item.annulledAt) : ''} · Motivo:{' '}
                                    {item.annulmentReason}
                                  </span>
                                </div>
                              </li>
                            ))}
                        </ul>
                      </div>
                    </details>
                  ) : null}
                </div>
              </section>

              {(request.latestTechnicalReport || request.conclusionDocument || request.certificate) && (
                <section className="ds-panel">
                  <div className="ds-panel-header">
                    <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                      Documentos de cierre y certificado ({closingDocsCount})
                    </h2>
                    <p className="ds-panel-subtitle">
                      Documentos demostrativos emitidos por el sistema tras el cierre técnico o documental.
                    </p>
                  </div>
                  <div className="ds-panel-body">
                    <ul className="ds-doc-list">
                      {request.latestTechnicalReport && (
                        <li className="ds-doc-item">
                          <div className="ds-doc-meta">
                            <strong>
                              Informe técnico y panel fotográfico (
                              <span className="mono">{request.latestTechnicalReport.reportNumber}</span>)
                            </strong>
                            <span>
                              v{request.latestTechnicalReport.version} · {request.latestTechnicalReport.photoCount} foto(s) ·{' '}
                              {formatDate(request.latestTechnicalReport.generatedAt)}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="ds-btn ds-btn-sm ds-btn-secondary"
                            disabled={downloadingTarget !== null}
                            onClick={() =>
                              void downloadAttachment(
                                `/itse/${requestId}/technical-report/download`,
                                `${request.latestTechnicalReport!.reportNumber}.pdf`,
                                'technical-report',
                                'No se pudo descargar el informe técnico.',
                              )
                            }
                          >
                            {downloadingTarget === 'technical-report' ? 'Descargando...' : 'Descargar informe (PDF)'}
                          </button>
                        </li>
                      )}
                      {request.conclusionDocument && (
                        <li className="ds-doc-item">
                          <div className="ds-doc-meta">
                            <strong>
                              Documento de conclusión (
                              <span className="mono">{request.conclusionDocument.documentNumber}</span>)
                            </strong>
                            <span>
                              {CONCLUSION_ROUTE_LABELS[request.conclusionDocument.route]} ·{' '}
                              {formatDate(request.conclusionDocument.issuedAt)}
                            </span>
                            <span>{request.conclusionDocument.motivation}</span>
                          </div>
                          <button
                            type="button"
                            className="ds-btn ds-btn-sm ds-btn-secondary"
                            disabled={downloadingTarget !== null}
                            onClick={() =>
                              void downloadAttachment(
                                `/itse/${requestId}/conclusion/download`,
                                `${request.conclusionDocument!.documentNumber}.pdf`,
                                'conclusion',
                                'No se pudo descargar el documento de conclusión.',
                              )
                            }
                          >
                            {downloadingTarget === 'conclusion' ? 'Descargando...' : 'Descargar conclusión (PDF)'}
                          </button>
                        </li>
                      )}
                      {request.certificate && request.status === 'APROBADO' && (
                        <li className="ds-doc-item">
                          <div className="ds-doc-meta">
                            <strong>
                              Certificado ITSE demostrativo (
                              <span className="mono">{request.certificate.certificateNumber}</span>)
                            </strong>
                            <span className="mono">
                              Código de verificación: {request.certificate.verificationCode}
                            </span>
                            <span>
                              Expedición: {formatDate(request.certificate.issuedDate)} · Caducidad:{' '}
                              {formatDate(request.certificate.expiresAt)} · Renovación ref.:{' '}
                              {formatDate(request.certificate.renewalReferenceDate)}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="ds-btn ds-btn-sm ds-btn-primary"
                            disabled={downloadingTarget !== null}
                            onClick={() =>
                              void downloadAttachment(
                                `/itse/${requestId}/certificate/download`,
                                `${request.certificate!.certificateNumber}.pdf`,
                                'certificate',
                                'No se pudo descargar el certificado ITSE.',
                              )
                            }
                          >
                            {downloadingTarget === 'certificate' ? 'Descargando...' : 'Descargar certificado (PDF)'}
                          </button>
                        </li>
                      )}
                    </ul>
                  </div>
                </section>
              )}

              <section className="ds-panel">
                <div className="ds-panel-header">
                  <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                    Cargo y documentos del administrado ({baseDocsCount})
                  </h2>
                </div>
                <div className="ds-panel-body">
                  {(request.hasCargo || request.expedienteNumber || request.documents?.length) ? (
                    <ul className="ds-doc-list">
                      {(request.hasCargo || request.expedienteNumber) && (
                        <li className="ds-doc-item">
                          <div className="ds-doc-meta">
                            <strong>
                              Cargo de recepción de solicitud ITSE (
                              <span className="mono">{request.expedienteNumber ?? `#${request.id}`}</span>)
                            </strong>
                            <span>
                              Constancia oficial generada por el sistema ·{' '}
                              {request.submittedAt || request.startedAt
                                ? formatDate((request.submittedAt ?? request.startedAt) as string)
                                : 'Presentación confirmada'}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="ds-btn ds-btn-sm ds-btn-primary"
                            disabled={downloadingTarget !== null}
                            onClick={() =>
                              void downloadAttachment(
                                `/itse/${requestId}/cargo/download`,
                                `cargo-${request.expedienteNumber ?? request.id}.pdf`,
                                'cargo',
                                'No se pudo descargar el cargo de recepción.',
                              )
                            }
                          >
                            {downloadingTarget === 'cargo' ? 'Descargando...' : 'Descargar PDF'}
                          </button>
                        </li>
                      )}
                      {request.documents?.map((item) => (
                        <li key={item.id} className="ds-doc-item">
                          <div className="ds-doc-meta">
                            <strong>
                              {item.originalName}{' '}
                              {(item.version ?? 1) > 1 && (
                                <span className="ds-lozenge ds-lozenge-info" style={{ marginLeft: '4px' }}>
                                  v{item.version}
                                </span>
                              )}
                            </strong>
                            <span>
                              {item.documentType === 'DECLARACION_JURADA'
                                ? 'Declaración Jurada (Anexo 4)'
                                : item.documentType === 'SUBSANACION_DOCUMENTAL'
                                  ? 'Subsanación documental'
                                  : 'Documento adjunto'}{' '}
                              · v{item.version ?? 1} · {formatDate(item.createdAt)} · {(item.size / 1024).toFixed(1)} KB
                            </span>
                          </div>
                          <button
                            type="button"
                            className="ds-btn ds-btn-sm ds-btn-secondary"
                            disabled={downloadingTarget !== null}
                            onClick={() =>
                              void downloadAttachment(
                                `/itse/${requestId}/documents/${item.id}/download`,
                                item.originalName,
                                `doc-${item.id}`,
                                'No se pudo descargar el documento.',
                              )
                            }
                          >
                            {downloadingTarget === `doc-${item.id}` ? 'Descargando...' : 'Descargar'}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p style={{ color: 'var(--ds-text-subtle)', fontSize: 'var(--ds-text-body)' }}>
                      No hay documentos adjuntos.
                    </p>
                  )}
                </div>
              </section>
            </div>
          )}

          {activeTab === 'historial' && (
            <section className="ds-panel" role="tabpanel" aria-labelledby="detail-tab-historial">
              <div className="ds-panel-header">
                <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                  Historial del expediente ({historyCount})
                </h2>
              </div>
              <div className="ds-panel-body">
                {request.history?.length ? (
                  <ol className="ds-history-list">
                    {request.history.map((entry) => (
                      <li key={entry.id} className="ds-history-item">
                        <span className="ds-history-dot" aria-hidden="true" />
                        <div className="ds-history-body">
                          <strong>{readableAction(entry.action)}</strong>
                          <p>{entry.description}</p>
                          <span>
                            {new Intl.DateTimeFormat('es-PE', {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                              timeZone: 'America/Lima',
                            }).format(new Date(entry.createdAt))}
                            {entry.actor?.name ? ` · ${entry.actor.name}` : ''}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p style={{ color: 'var(--ds-text-subtle)', fontSize: 'var(--ds-text-body)' }}>
                    No hay movimientos registrados.
                  </p>
                )}
              </div>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
};
