import React, { useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import api from '../api/axios';
import type { ItseRequest } from '../types';
import { ACADEMIC_WATERMARK } from '../academic-notice';
import {
  applicationCaseOptions,
  establishmentFunctionOptions,
  itseProcedureLabel,
  procedureCodeOptions,
  SIMULATED_PAYMENT_NOTICE,
} from '../itse-options';
import { riskCriterionOptions } from '../risk-declaration-options';
import { inspectionCategoryLabel } from '../inspection-checklist-options';
import { AlertCircleIcon } from './ui/Icons';
import { Modal } from './ui/Modal';

interface Props {
  requestId: number | null;
  onClose: () => void;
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
  DECLARACION_JURADA_ADJUNTADA: 'Declaración jurada adjuntada',
  PAGO_ANULADO: 'Pago simulado anulado',
  RESULTADO_INSPECCION_REGISTRADO: 'Resultado de inspección registrado',
  SUBSANACION_ENVIADA: 'Subsanación enviada por el administrado',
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

export const RequestDetailModal: React.FC<Props> = ({ requestId, onClose }) => {
  const [request, setRequest] = useState<ItseRequest | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  useEffect(() => {
    if (requestId === null) return;
    let active = true;
    api
      .get<ItseRequest>(`/itse/${requestId}`)
      .then(({ data }) => {
        if (active) setRequest(data);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        const message = isAxiosError<{ message?: string | string[] }>(cause)
          ? cause.response?.data?.message
          : undefined;
        setError(
          Array.isArray(message)
            ? message.join('. ')
            : (message ?? 'No se pudo cargar el detalle del expediente.'),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [requestId]);

  if (requestId === null) return null;

  const downloadDocument = async (documentId: number, filename: string) => {
    setDownloadingId(documentId);
    setError('');
    try {
      const { data } = await api.get<Blob>(`/itse/${requestId}/documents/${documentId}/download`, {
        responseType: 'blob',
      });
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
      setError(
        Array.isArray(message)
          ? message.join('. ')
          : (message ?? 'No se pudo descargar el documento.'),
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const overdue =
    request !== null && request.dueAt !== null && limaToday() > request.dueAt.slice(0, 10);

  return (
    <Modal
      isOpen={requestId !== null}
      onClose={onClose}
      size="lg"
      title={request?.title ? `Expediente #${requestId} · ${request.title}` : `Expediente ITSE #${requestId}`}
      subtitle="Información integral, criterios Anexo 2/3, pagos, verificación y trazabilidad."
      footer={
        <>
          <span style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtlest)' }}>
            {ACADEMIC_WATERMARK}
          </span>
          <button type="button" className="ds-btn ds-btn-md ds-btn-secondary" onClick={onClose}>
            Cerrar
          </button>
        </>
      }
    >
      {error && (
        <div className="ds-banner ds-banner-danger" role="alert">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <p className="request-detail-message">Cargando expediente...</p>
      ) : request ? (
        <div>
          {overdue && (
            <div className="ds-banner ds-banner-danger" role="status">
              <AlertCircleIcon size={16} className="ds-banner-icon" />
              <span>El plazo venció. El expediente permanece abierto y requiere seguimiento.</span>
            </div>
          )}

          <section className="request-detail-section" style={{ paddingTop: 0 }}>
            <h3>Estado y plazo</h3>
            <dl className="request-detail-grid">
              <div>
                <dt>Tipo de ITSE</dt>
                <dd>{itseProcedureLabel}</dd>
              </div>
              <div>
                <dt>Procedimiento y tasa</dt>
                <dd>
                  {procedureCodeOptions.find((option) => option.value === request.procedureCode)?.label ??
                    'Sin seleccionar'}
                </dd>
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
                <dt>Estado actual</dt>
                <dd>{request.status}</dd>
              </div>
              <div>
                <dt>Fecha de inicio</dt>
                <dd>{request.startedAt ? formatDate(request.startedAt) : 'Aún no presentada'}</dd>
              </div>
              <div>
                <dt>Vencimiento</dt>
                <dd>{request.dueAt ? formatDate(request.dueAt) : 'Se calcula al presentar'}</dd>
              </div>
              <div>
                <dt>Cuenta propietaria</dt>
                <dd>{request.user?.name ?? 'No disponible'}</dd>
              </div>
              <div>
                <dt>Inspector</dt>
                <dd>{request.inspector?.name ?? 'Sin asignar'}</dd>
              </div>
              <div>
                <dt>Solicitante</dt>
                <dd>{request.applicantName ?? 'No registrado'}</dd>
              </div>
              <div>
                <dt>Condición del solicitante</dt>
                <dd>
                  {request.applicantCondition
                    ? {
                        PROPIETARIO: 'Propietario',
                        REPRESENTANTE_LEGAL: 'Representante legal',
                        CONDUCTOR_ADMINISTRADOR: 'Conductor / administrador',
                      }[request.applicantCondition]
                    : 'No registrada'}
                </dd>
              </div>
              <div>
                <dt>Domicilio del solicitante</dt>
                <dd>{request.applicantAddress || 'No registrado'}</dd>
              </div>
              <div>
                <dt>Documento</dt>
                <dd>
                  {request.applicantDocumentType && request.applicantDocumentNumber
                    ? `${request.applicantDocumentType} ${request.applicantDocumentNumber}`
                    : 'No registrado'}
                </dd>
              </div>
              <div>
                <dt>Correo del solicitante</dt>
                <dd>{request.applicantEmail ?? 'No registrado'}</dd>
              </div>
              <div>
                <dt>Teléfono</dt>
                <dd>{request.applicantPhone ?? 'No registrado'}</dd>
              </div>
              <div>
                <dt>Razón social o titular</dt>
                <dd>{request.establishmentBusinessName || 'No registrado'}</dd>
              </div>
              <div>
                <dt>RUC</dt>
                <dd>{request.establishmentRuc || 'No registrado'}</dd>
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
                <dd>{request.establishmentArea == null ? 'No registrada' : `${request.establishmentArea} m²`}</dd>
              </div>
              <div>
                <dt>Número de pisos de la edificación</dt>
                <dd>{request.establishmentFloorCount ?? 'No registrado'}</dd>
              </div>
              <div>
                <dt>Pisos o niveles donde funciona</dt>
                <dd>{request.establishmentOperatingFloors || 'No registrado'}</dd>
              </div>
              <div>
                <dt>Dirección del establecimiento</dt>
                <dd>{request.establishmentAddress ?? 'No registrada'}</dd>
              </div>
              <div>
                <dt>Referencia de dirección</dt>
                <dd>{request.establishmentReference || 'No registrada'}</dd>
              </div>
              <div>
                <dt>Localidad</dt>
                <dd>{request.establishmentLocality || 'No registrada'}</dd>
              </div>
              <div>
                <dt>Distrito</dt>
                <dd>{request.establishmentDistrict ?? 'No registrado'}</dd>
              </div>
              {request.description && (
                <div className="request-detail-description">
                  <dt>Descripción</dt>
                  <dd>{request.description}</dd>
                </div>
              )}
            </dl>
          </section>

          {request.establishmentRiskDeclaration && (
            <section className="request-detail-section">
              <h3>Declaración de características (Anexo 2)</h3>
              <p className="request-detail-message" style={{ marginBottom: '12px' }}>
                Declaración del administrado para la determinación municipal del nivel de riesgo.
              </p>
              {riskCriterionOptions.map(({ function: functionValue, label, criteria }) => {
                const answered = criteria.filter(([code]) => request.establishmentRiskDeclaration?.criteria[code]);
                if (answered.length === 0) return null;
                return (
                  <div key={functionValue} style={{ marginBottom: '12px' }}>
                    <h4 style={{ fontSize: 'var(--ds-text-heading-xs)', fontWeight: 600, marginBottom: '6px' }}>{label}</h4>
                    <dl className="request-detail-grid">
                      {answered.map(([code, text]) => (
                        <div key={code}>
                          <dt>
                            {code}. {text}
                          </dt>
                          <dd>
                            {request.establishmentRiskDeclaration?.criteria[code] === 'APLICA'
                              ? 'Aplica'
                              : 'No corresponde'}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                );
              })}
              <h4 style={{ fontSize: 'var(--ds-text-heading-xs)', fontWeight: 600, marginBottom: '6px' }}>
                Factores adicionales
              </h4>
              <dl className="request-detail-grid" style={{ marginBottom: '10px' }}>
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
              <p className="request-detail-message">
                {request.establishmentRiskDeclaration.declarationAccepted
                  ? `Declaración confirmada por ${request.applicantName ?? 'el solicitante'} (${request.applicantDocumentType ?? ''} ${request.applicantDocumentNumber ?? ''}) el ${request.startedAt ? formatDate(request.startedAt) : 'fecha no registrada'}.`
                  : 'Declaración pendiente de confirmación.'}
              </p>
            </section>
          )}

          {request.riskLevel && (
            <section className="request-detail-section">
              <h3>Clasificación del nivel de riesgo (Anexo 3)</h3>
              <dl className="request-detail-grid">
                <div>
                  <dt>Nivel de riesgo</dt>
                  <dd>{request.riskLevel}</dd>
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
                  <dt>Fecha</dt>
                  <dd>{request.riskClassifiedAt ? formatDate(request.riskClassifiedAt) : 'No registrada'}</dd>
                </div>
                <div className="request-detail-description">
                  <dt>Criterio / Sustento</dt>
                  <dd>{request.riskCriterion}</dd>
                </div>
              </dl>
            </section>
          )}

          <section className="request-detail-section">
            <h3>Pago por derecho de trámite (simulado)</h3>
            <p className="request-detail-message" style={{ marginBottom: '10px' }}>
              {SIMULATED_PAYMENT_NOTICE}
            </p>
            {request.payment ? (
              <dl className="request-detail-grid">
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
                  <dd>Registrado</dd>
                </div>
              </dl>
            ) : (
              <p className="request-detail-message">No hay pago vigente registrado.</p>
            )}
            {request.payments?.filter((item) => item.status === 'ANULADO').length ? (
              <div style={{ marginTop: '12px' }}>
                <h4 style={{ fontSize: 'var(--ds-text-heading-xs)', fontWeight: 600, marginBottom: '6px' }}>
                  Pagos anulados
                </h4>
                <ul className="request-document-list">
                  {request.payments
                    .filter((item) => item.status === 'ANULADO')
                    .map((item) => (
                      <li key={item.id}>
                        <div>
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
            ) : null}
          </section>

          {request.inspectionRespondedAt && (
            <section className="request-detail-section">
              <h3>Resultado de inspección</h3>
              <dl className="request-detail-grid">
                <div>
                  <dt>Resultado</dt>
                  <dd>{request.inspectionResult === 'CONFORME' ? 'Conforme' : 'Con observaciones'}</dd>
                </div>
                <div>
                  <dt>Registrado</dt>
                  <dd>{formatDate(request.inspectionRespondedAt)}</dd>
                </div>
                <div className="request-detail-description">
                  <dt>Comentario técnico</dt>
                  <dd>{request.inspectionObservation}</dd>
                </div>
              </dl>
              {request.inspectionChecklist && request.inspectionChecklist.length > 0 && (
                <div style={{ marginTop: '12px' }}>
                  <h4 style={{ fontSize: 'var(--ds-text-heading-xs)', fontWeight: 600, marginBottom: '6px' }}>
                    Verificación por categorías (Anexo 6a)
                  </h4>
                  <ul className="request-document-list">
                    {request.inspectionChecklist.map((item) => (
                      <li key={item.code}>
                        <div>
                          <strong>{inspectionCategoryLabel(item.code)}</strong>
                          <span>
                            {item.status === 'CUMPLE'
                              ? 'Cumple'
                              : item.status === 'NO_CUMPLE'
                                ? 'No cumple'
                                : 'No aplica'}
                            {item.detail ? ` — ${item.detail}` : ''}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {(request.reviewObservation || (request.reviewCategories && request.reviewCategories.length > 0)) && (
            <section className="request-detail-section">
              <h3>Observaciones del dictamen</h3>
              {request.reviewCategories && request.reviewCategories.length > 0 && (
                <ul className="request-document-list" style={{ marginBottom: '8px' }}>
                  {request.reviewCategories.map((code) => (
                    <li key={code}>
                      <div>
                        <strong>{inspectionCategoryLabel(code)}</strong>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {request.reviewObservation && (
                <p className="request-detail-message" style={{ color: 'var(--ds-text)', whiteSpace: 'pre-wrap' }}>
                  {request.reviewObservation}
                </p>
              )}
            </section>
          )}

          {request.subsanationSubmittedAt && request.subsanationNote && (
            <section className="request-detail-section">
              <h3>Subsanación del administrado</h3>
              <dl className="request-detail-grid">
                <div>
                  <dt>Enviada el</dt>
                  <dd>{formatDate(request.subsanationSubmittedAt)}</dd>
                </div>
                <div className="request-detail-description">
                  <dt>Acciones declaradas</dt>
                  <dd>{request.subsanationNote}</dd>
                </div>
              </dl>
            </section>
          )}

          <section className="request-detail-section">
            <h3>Documentos ({request.documents?.length ?? 0})</h3>
            {request.documents?.length ? (
              <ul className="request-document-list">
                {request.documents.map((item) => (
                  <li key={item.id}>
                    <div>
                      <strong>{item.originalName}</strong>
                      <span>
                        {item.documentType === 'DECLARACION_JURADA'
                          ? 'Declaración Jurada (Anexo 4)'
                          : 'Documento adjunto'}{' '}
                        · {formatDate(item.createdAt)} · {(item.size / 1024).toFixed(1)} KB
                      </span>
                    </div>
                    <button
                      type="button"
                      className="ds-btn ds-btn-sm ds-btn-secondary"
                      disabled={downloadingId !== null}
                      onClick={() => void downloadDocument(item.id, item.originalName)}
                    >
                      {downloadingId === item.id ? 'Descargando...' : 'Descargar'}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="request-detail-message">No hay documentos adjuntos.</p>
            )}
          </section>

          <section className="request-detail-section">
            <h3>Historial ({request.history?.length ?? 0})</h3>
            {request.history?.length ? (
              <ol className="request-history-list">
                {request.history.map((entry) => (
                  <li key={entry.id}>
                    <span className="request-history-dot" aria-hidden="true" />
                    <div>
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
              <p className="request-detail-message">No hay movimientos registrados.</p>
            )}
          </section>
        </div>
      ) : null}
    </Modal>
  );
};
