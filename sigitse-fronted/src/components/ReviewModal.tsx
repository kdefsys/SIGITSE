import React, { useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import {
  inspectionCategoryLabel,
  inspectionChecklistOptions,
} from '../inspection-checklist-options';
import {
  APPLICANT_CONFORMITY_LABELS,
  DELIVERY_RECEIPT_LABELS,
  INSPECTION_CATALOG_VERSION,
  getCatalogItemMeta,
  mapCatalogItemsToReviewCategories,
} from '../inspection-catalog-67';
import { RequestStatus, type ItseRequest, type TechnicalReportSummary } from '../types';
import {
  formatShortDate,
  getPendingSuspendedVisit,
  isLiftingOverdue,
  STATUS_LABELS,
  SUSPENSION_CAUSE_LABELS,
} from '../utils/request-workflow';
import { AlertCircleIcon, CheckIcon } from './ui/Icons';
import { Modal } from './ui/Modal';

interface Props {
  request: ItseRequest | null;
  isOpen: boolean;
  onClose: () => void;
  onReportGenerated?: () => void | Promise<void>;
  onSuccess: () => void | Promise<void>;
}

const statusTag: Record<'CUMPLE' | 'NO_CUMPLE' | 'NO_APLICA', string> = {
  CUMPLE: 'Cumple',
  NO_CUMPLE: 'No cumple',
  NO_APLICA: 'No aplica',
};

function buildInitialObservation(request: ItseRequest | null): string {
  if (!request) return '';
  const catalogFailedLines =
    request.inspectionCatalog?.items
      ?.filter((item) => item.status === 'NO_CUMPLE')
      .map((item) => {
        const meta = getCatalogItemMeta(item.code);
        return `- [${item.code}] ${meta?.group ?? 'Verificación'}: ${item.detail || 'Incumplimiento observado'}`;
      }) ?? [];
  if (catalogFailedLines.length > 0) {
    return `${catalogFailedLines.join('\n')}${request.inspectionObservation ? `\n\nDetalle adicional: ${request.inspectionObservation}` : ''}`;
  }
  const failedLines =
    request.inspectionChecklist
      ?.filter((item) => item.status === 'NO_CUMPLE')
      .map((item) => `- ${inspectionCategoryLabel(item.code)}: ${item.detail || 'Incumplimiento observado'}`) ?? [];
  if (failedLines.length > 0) {
    return `${failedLines.join('\n')}${request.inspectionObservation ? `\n\nDetalle adicional: ${request.inspectionObservation}` : ''}`;
  }
  return request.inspectionObservation ?? '';
}

export const ReviewModal: React.FC<Props> = ({
  request,
  isOpen,
  onClose,
  onReportGenerated,
  onSuccess,
}) => {
  const [localReport, setLocalReport] = useState<TechnicalReportSummary | null>(
    () => request?.latestTechnicalReport ?? null,
  );
  const lifting = request?.observationLifting ?? null;
  const pendingSuspended = request ? getPendingSuspendedVisit(request) : null;
  const requiresSuspensionClosure = Boolean(pendingSuspended?.suspensionRequiresClosure);
  const hasRelevantSafetyFailures = Boolean(
    request?.inspectionCatalog?.items.some((item) => {
      if (item.status !== 'NO_CUMPLE') return false;
      const meta = getCatalogItemMeta(item.code);
      return meta && meta.block !== 'OBSERVACIONES_MENORES';
    }),
  );
  const canObserve =
    request?.status === RequestStatus.EN_REVISION &&
    !lifting &&
    !pendingSuspended &&
    !hasRelevantSafetyFailures;
  const reportIsFresh = Boolean(
    localReport &&
      (!lifting?.resolvedAt || localReport.generatedAt >= lifting.resolvedAt),
  );
  const canApprove = Boolean(
    request?.inspectorId &&
      request?.inspectionRespondedAt &&
      request?.inspectionResult === 'CONFORME' &&
      reportIsFresh,
  );
  const [action, setAction] = useState<string>(
    canApprove
      ? RequestStatus.APROBADO
      : canObserve
        ? RequestStatus.OBSERVADO
        : RequestStatus.RECHAZADO,
  );
  const [liftingBusinessDays, setLiftingBusinessDays] = useState<number>(2);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [observationCategories, setObservationCategories] = useState<string[]>(() => {
    const legacy =
      request?.inspectionChecklist
        ?.filter((item) => item.status === 'NO_CUMPLE')
        .map((item) => item.code) ?? [];
    if (legacy.length > 0) return legacy;
    const catalogCats = request?.inspectionCatalog?.items
      ? mapCatalogItemsToReviewCategories(request.inspectionCatalog.items)
      : [];
    if (catalogCats.length > 0) return catalogCats;
    if (request && getPendingSuspendedVisit(request)?.suspensionRequiresClosure) {
      return ['DOCUMENTACION_CONDICIONES'];
    }
    return [];
  });
  const [observation, setObservation] = useState(() => {
    const initial = buildInitialObservation(request);
    if (initial) return initial;
    const suspended = request ? getPendingSuspendedVisit(request) : null;
    if (suspended?.suspensionRequiresClosure) {
      const causeLabel = suspended.suspensionCause
        ? SUSPENSION_CAUSE_LABELS[suspended.suspensionCause]
        : 'Causal Art. 12';
      return `Cierre anticipado de campo (Art. 12 · D.S. N.° 002-2018-PCM) por reincidencia en ${causeLabel}. Acta ${suspended.suspensionActaNumber ?? `#${suspended.id}`}: ${suspended.suspensionDetail ?? 'Imposibilidad reiterada de verificar el establecimiento.'}`;
    }
    return '';
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen || !request) return null;

  const nonConforming = request.inspectionChecklist?.filter((item) => item.status === 'NO_CUMPLE') ?? [];
  const catalogNonConforming =
    request.inspectionCatalog?.items.filter((item) => item.status === 'NO_CUMPLE') ?? [];

  const handleGenerateReport = async () => {
    setError('');
    setGeneratingReport(true);
    try {
      const { data } = await api.post<ItseRequest>(`/itse/${request.id}/technical-report`);
      const nextReport = data.latestTechnicalReport ?? null;
      setLocalReport(nextReport);
      if (nextReport && data.inspectionResult === 'CONFORME') {
        setAction(RequestStatus.APROBADO);
      }
      if (onReportGenerated) {
        await onReportGenerated();
      }
    } catch (err: unknown) {
      setError(errorMessage(err, 'No se pudo generar el informe técnico y panel fotográfico.'));
    } finally {
      setGeneratingReport(false);
    }
  };

  const toggleCategory = (code: string) => {
    setObservationCategories((current) =>
      current.includes(code) ? current.filter((item) => item !== code) : [...current, code],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (action !== RequestStatus.APROBADO) {
      if (observationCategories.length === 0) {
        setError('Selecciona al menos una categoría observada.');
        return;
      }
      if (!observation.trim()) {
        setError('Indica los motivos técnicos de la observación o rechazo.');
        return;
      }
    }

    setLoading(true);
    try {
      await api.patch(`/itse/${request.id}/review`, {
        action,
        observation: action !== RequestStatus.APROBADO ? observation : undefined,
        observationCategories: action !== RequestStatus.APROBADO ? observationCategories : undefined,
        ...(action === RequestStatus.OBSERVADO ? { liftingBusinessDays } : {}),
      });

      await onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(errorMessage(err, 'Error al emitir dictamen'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      busy={loading}
      title={`Emitir dictamen · Expediente #${request.id}`}
      subtitle={`${request.title} · Estado actual: ${STATUS_LABELS[request.status] ?? request.status}`}
      footer={
        <>
          <button type="button" className="ds-btn ds-btn-md ds-btn-secondary" onClick={onClose} disabled={loading}>
            Cancelar
          </button>
          <button
            type="submit"
            form="review-modal-form"
            className="ds-btn ds-btn-md ds-btn-primary"
            disabled={loading}
            aria-busy={loading}
          >
            {loading ? 'Guardando...' : 'Emitir dictamen'}
          </button>
        </>
      }
    >
      {request.inspectionRespondedAt ? (
        <section
          style={{
            marginBottom: 'var(--ds-space-200)',
            padding: 'var(--ds-space-150)',
            border: '1px solid var(--ds-border)',
            borderRadius: 'var(--ds-radius-md)',
            background: 'var(--ds-surface-subtle)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap',
              marginBottom: '6px',
            }}
          >
            <h4 style={{ fontSize: 'var(--ds-text-heading-xs)', fontWeight: 600, color: 'var(--ds-text)' }}>
              Informe del inspector ({request.inspector?.name ?? 'Inspector asignado'})
            </h4>
            <span
              className={`ds-lozenge ${
                request.inspectionResult === 'CONFORME' ? 'ds-lozenge-success' : 'ds-lozenge-warning'
              }`}
            >
              {request.inspectionResult === 'CONFORME' ? 'Conforme' : 'Con observaciones'}
            </span>
          </div>

          <p style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtlest)', marginBottom: '6px' }}>
            Registrado el{' '}
            {new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'UTC' }).format(
              new Date(request.inspectionRespondedAt),
            )}
          </p>

          {request.inspectionCatalog && (
            <div style={{ margin: '8px 0', display: 'grid', gap: '6px' }}>
              <p style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtle)' }}>
                <strong style={{ color: 'var(--ds-text)' }}>Catálogo {INSPECTION_CATALOG_VERSION}:</strong>{' '}
                {request.inspectionCatalog.items.length} ítems respondidos ·{' '}
                {catalogNonConforming.length} incumplimiento(s) ·{' '}
                {request.inspectionPhotos?.length ?? 0} foto(s) en panel
              </p>
              <p style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtlest)' }}>
                Riesgo corresponde:{' '}
                {request.inspectionCatalog.preChecks.riskMatchesEstablishment === null
                  ? 'Pendiente'
                  : request.inspectionCatalog.preChecks.riskMatchesEstablishment
                    ? 'Sí'
                    : 'No'}{' '}
                · Local implementado:{' '}
                {request.inspectionCatalog.preChecks.establishmentImplemented === null
                  ? 'Pendiente'
                  : request.inspectionCatalog.preChecks.establishmentImplemented
                    ? 'Sí'
                    : 'No'}{' '}
                · Conformidad:{' '}
                {request.inspectionCatalog.outcome.applicantConformity
                  ? APPLICANT_CONFORMITY_LABELS[request.inspectionCatalog.outcome.applicantConformity]
                  : 'Pendiente'}{' '}
                · Entrega:{' '}
                {request.inspectionCatalog.outcome.deliveryReceiptStatus
                  ? DELIVERY_RECEIPT_LABELS[request.inspectionCatalog.outcome.deliveryReceiptStatus]
                  : 'Pendiente'}
              </p>
              {catalogNonConforming.length > 0 && (
                <ul
                  style={{
                    margin: '4px 0 0',
                    paddingLeft: '1.15rem',
                    fontSize: 'var(--ds-text-body-sm)',
                    color: 'var(--ds-text-danger)',
                  }}
                >
                  {catalogNonConforming.map((item) => {
                    const meta = getCatalogItemMeta(item.code);
                    return (
                      <li key={item.code} style={{ marginBottom: '3px' }}>
                        <strong>
                          [{item.code}] {meta?.group ?? 'Verificación'}:
                        </strong>{' '}
                        {item.detail || 'Incumplimiento observado'}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {nonConforming.length > 0 && (
            <ul
              style={{
                margin: '6px 0',
                paddingLeft: '1.15rem',
                fontSize: 'var(--ds-text-body-sm)',
                color: 'var(--ds-text-danger)',
              }}
            >
              {nonConforming.map((item) => (
                <li key={item.code} style={{ marginBottom: '3px' }}>
                  <strong>{inspectionCategoryLabel(item.code)}:</strong> {item.detail || 'Incumplimiento observado'}
                </li>
              ))}
            </ul>
          )}

          {request.inspectionObservation && (
            <p style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtle)', marginTop: '6px' }}>
              <strong style={{ color: 'var(--ds-text)' }}>Comentario técnico:</strong> {request.inspectionObservation}
            </p>
          )}

          {request.inspectionChecklist && request.inspectionChecklist.length > 0 && (
            <details className="ds-details-collapse">
              <summary>Ver las {request.inspectionChecklist.length} categorías verificadas (Anexo 6a)</summary>
              <div className="ds-details-collapse-body">
                <ul className="ds-doc-list">
                  {request.inspectionChecklist.map((item) => (
                    <li key={item.code} className="ds-doc-item">
                      <div className="ds-doc-meta">
                        <strong style={{ color: item.status === 'NO_CUMPLE' ? 'var(--ds-text-danger)' : 'var(--ds-text)' }}>
                          {inspectionCategoryLabel(item.code)}
                        </strong>
                        {item.detail && <span>{item.detail}</span>}
                      </div>
                      <span
                        className={`ds-lozenge ${
                          item.status === 'CUMPLE'
                            ? 'ds-lozenge-success'
                            : item.status === 'NO_CUMPLE'
                              ? 'ds-lozenge-danger'
                              : 'ds-lozenge-neutral'
                        }`}
                      >
                        {statusTag[item.status]}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </details>
          )}

          <div
            style={{
              marginTop: '10px',
              paddingTop: '10px',
              borderTop: '1px solid var(--ds-border)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap',
            }}
          >
            {reportIsFresh && localReport ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', fontSize: 'var(--ds-text-body-sm)' }}>
                <CheckIcon size={15} />
                <span>
                  Informe consolidado: <strong className="mono">{localReport.reportNumber}</strong> (v
                  {localReport.version} · {localReport.photoCount} foto(s))
                </span>
              </div>
            ) : (
              <>
                <span style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-warning)' }}>
                  {localReport
                    ? 'El levantamiento fue resuelto: genera el informe técnico actualizado (v2) antes de aprobar.'
                    : 'Genera el informe técnico y panel fotográfico antes de aprobar el expediente.'}
                </span>
                <button
                  type="button"
                  className="ds-btn ds-btn-sm ds-btn-secondary"
                  disabled={generatingReport || loading}
                  onClick={() => void handleGenerateReport()}
                >
                  {generatingReport ? 'Generando...' : 'Generar informe técnico'}
                </button>
              </>
            )}
          </div>
        </section>
      ) : (
        <div className="ds-banner ds-banner-warning">
          <span>
            Aún no se registra informe de inspección. Para aprobar este expediente primero debes asignar un inspector y
            esperar su resultado.
          </span>
        </div>
      )}

      {request.subsanationSubmittedAt && request.subsanationNote && (
        <div className="ds-banner ds-banner-info">
          <div>
            <strong style={{ display: 'block', marginBottom: '2px' }}>
              Subsanación enviada por el administrado (
              {new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'UTC' }).format(
                new Date(request.subsanationSubmittedAt),
              )}
              )
            </strong>
            <span>{request.subsanationNote}</span>
          </div>
        </div>
      )}

      {lifting &&
        request.status === RequestStatus.OBSERVADO &&
        (lifting.isLate || isLiftingOverdue(request)) && (
          <div className="ds-banner ds-banner-danger" role="status">
            <AlertCircleIcon size={16} className="ds-banner-icon" />
            <span>
              {lifting.isLate
                ? `El administrado presentó el levantamiento fuera de plazo (vencía ${formatShortDate(lifting.dueAt)}). Corresponde emitir denegatoria motivada (Rechazar).`
                : `El plazo único de levantamiento (${lifting.grantedBusinessDays} d.h.) venció el ${formatShortDate(lifting.dueAt)} sin descargo oportuno. Corresponde evaluar denegatoria motivada (Rechazar).`}
            </span>
          </div>
        )}

      {requiresSuspensionClosure && pendingSuspended && (
        <div className="ds-banner ds-banner-danger" role="status">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>
            Se registró reincidencia en suspensión ({pendingSuspended.suspensionActaNumber ?? `#${pendingSuspended.id}`}).
            Conforme al Art. 12 del D.S. N.° 002-2018-PCM corresponde finalizar mediante cierre anticipado de campo y denegatoria motivada (sin certificado).
          </span>
        </div>
      )}

      {error && (
        <div className="ds-banner ds-banner-danger" role="alert">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>{error}</span>
        </div>
      )}

      <form id="review-modal-form" onSubmit={handleSubmit}>
        <div className="ds-field">
          <label htmlFor="review-action-select" className="ds-label">
            Dictamen de la revisión <span className="ds-required" aria-hidden="true">*</span>
          </label>
          <select
            id="review-action-select"
            className="ds-select"
            value={action}
            onChange={(e) => setAction(e.target.value)}
          >
            {canApprove && <option value={RequestStatus.APROBADO}>Aprobar y emitir certificado ITSE</option>}
            {canObserve && <option value={RequestStatus.OBSERVADO}>Observar (oportunidad única de levantamiento)</option>}
            <option value={RequestStatus.RECHAZADO}>Rechazar solicitud (conclusión desfavorable)</option>
          </select>
          {!canObserve && (
            <span className="ds-helper">
              {hasRelevantSafetyFailures
                ? 'No corresponde observar: existen incumplimientos relevantes en riesgo (K01–K51) sin posibilidad de levantamiento.'
                : lifting
                  ? 'No corresponde abrir otra observación: este expediente ya agotó la oportunidad única de levantamiento (Art. 23).'
                  : 'La apertura de levantamiento requiere haber concluido la etapa de inspección.'}
            </span>
          )}
          {request.inspectionRespondedAt && request.inspectionResult === 'CON_OBSERVACIONES' && (
            <span className="ds-helper">
              El acta registra observaciones: no es posible aprobar sin levantamiento previo conforme.
            </span>
          )}
          {action === RequestStatus.APROBADO && canApprove && (
            <span className="ds-helper">
              Al aprobar se emitirán el documento de conclusión favorable y el certificado ITSE demostrativo (Anexo 13).
            </span>
          )}
        </div>

        {action === RequestStatus.OBSERVADO && canObserve && (
          <div className="ds-field">
            <label htmlFor="review-lifting-days" className="ds-label">
              Plazo de levantamiento de observaciones (Art. 23)
            </label>
            <select
              id="review-lifting-days"
              className="ds-select"
              value={liftingBusinessDays}
              onChange={(e) => setLiftingBusinessDays(Number(e.target.value))}
            >
              <option value={1}>1 día hábil</option>
              <option value={2}>2 días hábiles (recomendado)</option>
              <option value={3}>3 días hábiles (máximo legal)</option>
            </select>
            <span className="ds-helper">
              El administrado tendrá una única oportunidad para subsanar observaciones menores (K52–K67).
            </span>
          </div>
        )}

        {action !== RequestStatus.APROBADO && (
          <>
            <fieldset className="fieldset-box">
              <legend className="ds-label" style={{ padding: '0 4px', marginBottom: 0 }}>
                Categorías observadas (Anexo 6a) <span className="ds-required" aria-hidden="true">*</span>
              </legend>
              <div style={{ display: 'grid', gap: '6px', marginTop: '8px' }}>
                {inspectionChecklistOptions.map((option) => (
                  <label
                    key={option.code}
                    htmlFor={`review-category-${option.code}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: 'var(--ds-text-body-sm)',
                      color: 'var(--ds-text)',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      id={`review-category-${option.code}`}
                      type="checkbox"
                      checked={observationCategories.includes(option.code)}
                      onChange={() => toggleCategory(option.code)}
                    />
                    <span>
                      {option.label} <span style={{ color: 'var(--ds-text-subtlest)' }}>({option.reference})</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="ds-field" style={{ marginBottom: 0 }}>
              <label htmlFor="review-observation-text" className="ds-label">
                Observaciones técnicas y sustento <span className="ds-required" aria-hidden="true">*</span>
              </label>
              <textarea
                id="review-observation-text"
                className="ds-textarea"
                required
                rows={4}
                value={observation}
                onChange={(e) => setObservation(e.target.value)}
                placeholder="Detalla qué debe subsanar el administrado o el sustento del rechazo..."
              />
            </div>
          </>
        )}
      </form>
    </Modal>
  );
};
