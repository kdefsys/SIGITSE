import React, { useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import { documentObservationTargetLabel } from '../document-review-options';
import type { DocumentObservationStatus, ItseRequest } from '../types';
import { formatShortDate } from '../utils/request-workflow';
import { AlertCircleIcon } from './ui/Icons';
import { Modal } from './ui/Modal';

interface ObservationDecisionDraft {
  status: Extract<DocumentObservationStatus, 'ACEPTADA' | 'MANTENIDA'>;
  resolutionNote: string;
}

interface Props {
  request: ItseRequest | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
}

export const ResolveDocumentRequirementModal: React.FC<Props> = ({
  request,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const requirement = request?.documentRequirement ?? null;
  const closeWithoutResponse = requirement?.status === 'ABIERTO';

  const [decisions, setDecisions] = useState<Record<number, ObservationDecisionDraft>>(() => {
    const map: Record<number, ObservationDecisionDraft> = {};
    for (const obs of requirement?.observations ?? []) {
      map[obs.id] = { status: 'ACEPTADA', resolutionNote: '' };
    }
    return map;
  });
  const [resolutionSummary, setResolutionSummary] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen || !request || !requirement) return null;

  const subsanationDocs =
    request.documents?.filter(
      (doc) => doc.documentRequirementId === requirement.id,
    ) ?? [];
  const hasKeptObservation = Object.values(decisions).some(
    (item) => item.status === 'MANTENIDA',
  );

  const updateDecision = (
    obsId: number,
    patch: Partial<ObservationDecisionDraft>,
  ) => {
    setDecisions((current) => ({
      ...current,
      [obsId]: {
        ...(current[obsId] ?? { status: 'ACEPTADA', resolutionNote: '' }),
        ...patch,
      },
    }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    if (closeWithoutResponse) {
      const summary = resolutionSummary.trim();
      if (!summary) {
        setError('Indica la motivación del cierre documental tras el vencimiento.');
        return;
      }
      setLoading(true);
      try {
        await api.post(`/itse/${request.id}/document-requirement/resolve`, {
          closeWithoutResponse: true,
          resolutionSummary: summary,
        });
        await onSuccess();
        onClose();
      } catch (err: unknown) {
        setError(errorMessage(err, 'No se pudo cerrar el expediente documentalmente.'));
      } finally {
        setLoading(false);
      }
      return;
    }

    for (const obs of requirement.observations) {
      const decision = decisions[obs.id];
      if (!decision || !decision.resolutionNote.trim()) {
        setError('Indica la motivación en todas las observaciones originales.');
        return;
      }
    }

    const summary = resolutionSummary.trim();
    if (hasKeptObservation && !summary) {
      setError('Indica la motivación del cierre documental desfavorable al mantener observaciones.');
      return;
    }

    setLoading(true);
    try {
      await api.post(`/itse/${request.id}/document-requirement/resolve`, {
        resolutionSummary: summary || undefined,
        decisions: requirement.observations.map((obs) => ({
          observationId: obs.id,
          status: decisions[obs.id].status,
          resolutionNote: decisions[obs.id].resolutionNote.trim(),
        })),
      });
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(errorMessage(err, 'No se pudo resolver el requerimiento documental.'));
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
      title={
        closeWithoutResponse
          ? `Cierre por vencimiento documental · ${request.expedienteNumber ?? `#${request.id}`}`
          : `Resolver subsanación documental · ${request.expedienteNumber ?? `#${request.id}`}`
      }
      subtitle={`${request.title} · Vencimiento del requerimiento: ${formatShortDate(requirement.dueAt)}`}
      footer={
        <>
          <button
            type="button"
            className="ds-btn ds-btn-md ds-btn-secondary"
            onClick={onClose}
            disabled={loading}
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="resolve-doc-req-form"
            className={`ds-btn ds-btn-md ${closeWithoutResponse || hasKeptObservation ? 'ds-btn-danger' : 'ds-btn-primary'}`}
            disabled={loading}
            aria-busy={loading}
          >
            {loading
              ? 'Guardando resolución...'
              : closeWithoutResponse || hasKeptObservation
                ? 'Concluir desfavorablemente'
                : 'Aceptar subsanación y continuar'}
          </button>
        </>
      }
    >
      {requirement.isLate && (
        <div className="ds-banner ds-banner-warning" role="status">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>
            <strong>Respuesta tardía:</strong> el administrado envió la subsanación fuera del plazo de 2 días hábiles
            ({formatShortDate(requirement.dueAt)}).
          </span>
        </div>
      )}

      {error && (
        <div className="ds-banner ds-banner-danger" role="alert">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>{error}</span>
        </div>
      )}

      {closeWithoutResponse ? (
        <div className="ds-banner ds-banner-danger">
          <span>
            El plazo de 2 días hábiles venció el {formatShortDate(requirement.dueAt)} sin respuesta del administrado. El
            cierre concluirá el expediente motivadamente por la ruta documental (sin generar certificado).
          </span>
        </div>
      ) : (
        <div
          style={{
            marginBottom: 'var(--ds-space-200)',
            padding: 'var(--ds-space-200)',
            border: '1px solid var(--ds-border)',
            borderRadius: 'var(--ds-radius-md)',
            background: 'var(--ds-surface-subtle)',
          }}
        >
          <h4 style={{ fontSize: 'var(--ds-text-heading-xs)', fontWeight: 600, marginBottom: '6px' }}>
            Respuesta recibida del administrado
          </h4>
          <p style={{ fontSize: 'var(--ds-text-body-sm)', whiteSpace: 'pre-wrap', marginBottom: '10px' }}>
            {requirement.responseText}
          </p>
          {subsanationDocs.length > 0 && (
            <ul className="ds-doc-list">
              {subsanationDocs.map((doc) => (
                <li key={doc.id} className="ds-doc-item">
                  <div className="ds-doc-meta">
                    <strong>
                      {doc.originalName}{' '}
                      <span className="ds-lozenge ds-lozenge-info" style={{ marginLeft: '4px' }}>
                        v{doc.version ?? 1}
                      </span>
                    </strong>
                    <span>
                      {doc.documentType === 'DECLARACION_JURADA'
                        ? 'Declaración Jurada (Anexo 4)'
                        : 'Subsanación documental'}{' '}
                      · {(doc.size / 1024).toFixed(1)} KB
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <form id="resolve-doc-req-form" onSubmit={handleSubmit}>
        {!closeWithoutResponse && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ds-space-150)', marginBottom: 'var(--ds-space-200)' }}>
            {requirement.observations.map((obs, index) => {
              const current = decisions[obs.id] ?? { status: 'ACEPTADA', resolutionNote: '' };
              const prefix = `resolve-obs-${obs.id}`;
              return (
                <fieldset
                  key={obs.id}
                  style={{
                    margin: 0,
                    padding: 'var(--ds-space-200)',
                    border: '1px solid var(--ds-border)',
                    borderRadius: 'var(--ds-radius-md)',
                  }}
                >
                  <legend style={{ fontSize: 'var(--ds-text-heading-xs)', fontWeight: 600, padding: 0 }}>
                    {index + 1}. {documentObservationTargetLabel(obs.targetField)}
                  </legend>
                  <p style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtle)', margin: '4px 0 10px' }}>
                    <strong>Defecto:</strong> {obs.defect} · <strong>Solicitado:</strong> {obs.requestedCorrection}
                  </p>

                  <div className="ds-field-grid">
                    <div className="ds-field" style={{ marginBottom: 0 }}>
                      <label htmlFor={`${prefix}-status`} className="ds-label">
                        Decisión
                      </label>
                      <select
                        id={`${prefix}-status`}
                        className="ds-select"
                        value={current.status}
                        onChange={(event) =>
                          updateDecision(obs.id, {
                            status: event.target.value as 'ACEPTADA' | 'MANTENIDA',
                          })
                        }
                      >
                        <option value="ACEPTADA">Aceptar subsanación</option>
                        <option value="MANTENIDA">Mantener observación (no subsanada)</option>
                      </select>
                    </div>

                    <div className="ds-field" style={{ marginBottom: 0 }}>
                      <label htmlFor={`${prefix}-note`} className="ds-label">
                        Motivación <span className="ds-required" aria-hidden="true">*</span>
                      </label>
                      <input
                        id={`${prefix}-note`}
                        className="ds-input"
                        required
                        value={current.resolutionNote}
                        onChange={(event) =>
                          updateDecision(obs.id, { resolutionNote: event.target.value })
                        }
                        placeholder="Sustenta por qué se acepta o se mantiene la observación..."
                      />
                    </div>
                  </div>
                </fieldset>
              );
            })}
          </div>
        )}

        <div className="ds-field" style={{ marginBottom: 0 }}>
          <label htmlFor="resolve-doc-summary" className="ds-label">
            {closeWithoutResponse || hasKeptObservation ? (
              <>
                Motivación del cierre documental desfavorable <span className="ds-required" aria-hidden="true">*</span>
              </>
            ) : (
              'Conclusión de verificación documental (opcional)'
            )}
          </label>
          <textarea
            id="resolve-doc-summary"
            className="ds-textarea"
            rows={3}
            required={closeWithoutResponse || hasKeptObservation}
            value={resolutionSummary}
            onChange={(event) => setResolutionSummary(event.target.value)}
            placeholder={
              closeWithoutResponse || hasKeptObservation
                ? 'Fundamenta la conclusión desfavorable del expediente por incumplimiento documental...'
                : 'Observación general de aceptación para habilitar el pase a inspección...'
            }
          />
        </div>
      </form>
    </Modal>
  );
};
