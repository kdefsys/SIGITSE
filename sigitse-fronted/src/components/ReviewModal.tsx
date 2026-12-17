import React, { useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import {
  inspectionCategoryLabel,
  inspectionChecklistOptions,
} from '../inspection-checklist-options';
import { RequestStatus, type ItseRequest } from '../types';

interface Props {
  request: ItseRequest | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
}

const statusTag: Record<'CUMPLE' | 'NO_CUMPLE' | 'NO_APLICA', string> = {
  CUMPLE: 'Cumple',
  NO_CUMPLE: 'No cumple',
  NO_APLICA: 'No aplica',
};

function buildInitialObservation(request: ItseRequest | null): string {
  if (!request) return '';
  const failedLines =
    request.inspectionChecklist
      ?.filter((item) => item.status === 'NO_CUMPLE')
      .map((item) => `- ${inspectionCategoryLabel(item.code)}: ${item.detail || 'Incumplimiento observado'}`) ?? [];
  if (failedLines.length > 0) {
    return `${failedLines.join('\n')}${request.inspectionObservation ? `\n\nDetalle adicional: ${request.inspectionObservation}` : ''}`;
  }
  return request.inspectionObservation ?? '';
}

export const ReviewModal: React.FC<Props> = ({ request, isOpen, onClose, onSuccess }) => {
  const canApprove = Boolean(request?.inspectorId && request?.inspectionRespondedAt);
  const [action, setAction] = useState<string>(
    canApprove ? RequestStatus.APROBADO : RequestStatus.OBSERVADO,
  );
  const [observationCategories, setObservationCategories] = useState<string[]>(() =>
    request?.inspectionChecklist
      ?.filter((item) => item.status === 'NO_CUMPLE')
      .map((item) => item.code) ?? [],
  );
  const [observation, setObservation] = useState(() => buildInitialObservation(request));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen || !request) return null;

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
    <div style={overlayStyle}>
      <div
        className="card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-modal-title"
        style={{ width: '580px', maxWidth: 'calc(100vw - 2rem)', maxHeight: '90vh', overflowY: 'auto', background: '#fff' }}
      >
        <h3 id="review-modal-title" style={{ marginBottom: '0.35rem' }}>
          Evaluar expediente #{request.id}
        </h3>
        <p style={{ color: '#475569', fontSize: '0.85rem', marginBottom: '0.9rem' }}>
          {request.title} · Estado actual: <strong>{request.status}</strong>
        </p>

        {request.inspectionRespondedAt ? (
          <section style={inspectorBoxStyle}>
            <h4 style={{ fontSize: '0.88rem', marginBottom: '0.35rem', color: '#0f172a' }}>
              Informe del inspector ({request.inspector?.name ?? 'Inspector asignado'})
            </h4>
            <p style={{ fontSize: '0.83rem', color: '#1e293b', marginBottom: '0.4rem' }}>
              Resultado:{' '}
              <strong>
                {request.inspectionResult === 'CONFORME' ? 'Conforme' : 'Con observaciones'}
              </strong>{' '}
              · {new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(request.inspectionRespondedAt))}
            </p>
            {request.inspectionChecklist && request.inspectionChecklist.length > 0 && (
              <ul style={{ margin: '0.4rem 0', paddingLeft: '1.1rem', fontSize: '0.8rem', color: '#334155' }}>
                {request.inspectionChecklist.map((item) => (
                  <li
                    key={item.code}
                    style={{
                      marginBottom: '0.2rem',
                      color: item.status === 'NO_CUMPLE' ? '#991b1b' : '#334155',
                    }}
                  >
                    <strong>{inspectionCategoryLabel(item.code)}:</strong> {statusTag[item.status]}
                    {item.detail ? ` — ${item.detail}` : ''}
                  </li>
                ))}
              </ul>
            )}
            {request.inspectionObservation && (
              <p style={{ fontSize: '0.82rem', color: '#334155', marginTop: '0.35rem' }}>
                <strong>Comentario técnico:</strong> {request.inspectionObservation}
              </p>
            )}
          </section>
        ) : (
          <section style={noticeBoxStyle}>
            <p style={{ fontSize: '0.82rem', color: '#92400e' }}>
              Aún no se registra informe de inspección. Para aprobar este expediente primero debes asignar un inspector y esperar su resultado.
            </p>
          </section>
        )}

        {request.subsanationSubmittedAt && request.subsanationNote && (
          <section style={subsanationBoxStyle}>
            <h4 style={{ fontSize: '0.86rem', marginBottom: '0.3rem', color: '#0f766e' }}>
              Subsanación enviada por el administrado (
              {new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(request.subsanationSubmittedAt))}
              )
            </h4>
            <p style={{ fontSize: '0.82rem', color: '#1e293b' }}>{request.subsanationNote}</p>
          </section>
        )}

        {error && <p role="alert" style={{ color: '#b91c1c', fontSize: '0.85rem', marginBottom: '0.75rem' }}>{error}</p>}

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '1rem' }}>
            <label htmlFor="review-action-select" style={labelStyle}>Dictamen de la revisión</label>
            <select
              id="review-action-select"
              value={action}
              onChange={(e) => setAction(e.target.value)}
              style={inputStyle}
            >
              {canApprove && <option value={RequestStatus.APROBADO}>APROBAR</option>}
              <option value={RequestStatus.OBSERVADO}>OBSERVAR</option>
              <option value={RequestStatus.RECHAZADO}>RECHAZAR</option>
            </select>
          </div>

          {action !== RequestStatus.APROBADO && (
            <>
              <fieldset style={{ border: '1px solid #cbd5e1', borderRadius: '6px', padding: '0.7rem', marginBottom: '0.9rem' }}>
                <legend style={{ ...labelStyle, padding: '0 0.35rem', marginBottom: 0 }}>
                  Categorías observadas (Anexo 6a)
                </legend>
                <div style={{ display: 'grid', gap: '0.35rem', marginTop: '0.35rem' }}>
                  {inspectionChecklistOptions.map((option) => (
                    <label
                      key={option.code}
                      htmlFor={`review-category-${option.code}`}
                      style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', color: '#1e293b' }}
                    >
                      <input
                        id={`review-category-${option.code}`}
                        type="checkbox"
                        checked={observationCategories.includes(option.code)}
                        onChange={() => toggleCategory(option.code)}
                      />
                      {option.label} ({option.reference})
                    </label>
                  ))}
                </div>
              </fieldset>

              <div style={{ marginBottom: '1.25rem' }}>
                <label htmlFor="review-observation-text" style={labelStyle}>Observaciones técnicas / Sustento</label>
                <textarea
                  id="review-observation-text"
                  required
                  rows={4}
                  value={observation}
                  onChange={(e) => setObservation(e.target.value)}
                  placeholder="Detalla qué debe subsanar el administrado o el sustento del rechazo..."
                  style={{ ...inputStyle, fontFamily: 'inherit' }}
                />
              </div>
            </>
          )}

          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
            <button type="button" onClick={onClose} style={btnSecondaryStyle}>
              Cancelar
            </button>
            <button type="submit" disabled={loading} className="btn-primary">
              {loading ? 'Guardando...' : 'Emitir Dictamen'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const overlayStyle: React.CSSProperties = {
  position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
  backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
};
const inspectorBoxStyle: React.CSSProperties = {
  marginBottom: '0.9rem', padding: '0.75rem', border: '1px solid #cbd5e1', borderRadius: '6px', background: '#f8fafc',
};
const noticeBoxStyle: React.CSSProperties = {
  marginBottom: '0.9rem', padding: '0.7rem', border: '1px solid #fde68a', borderRadius: '6px', background: '#fffbeb',
};
const subsanationBoxStyle: React.CSSProperties = {
  marginBottom: '0.9rem', padding: '0.75rem', border: '1px solid #99f6e4', borderRadius: '6px', background: '#f0fdfa',
};
const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem' };
const inputStyle: React.CSSProperties = { width: '100%', padding: '0.6rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff' };
const btnSecondaryStyle: React.CSSProperties = { padding: '0.6rem 1rem', background: '#e2e8f0', border: 'none', borderRadius: '6px', cursor: 'pointer' };
