import React, { useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import { inspectionChecklistOptions } from '../inspection-checklist-options';
import type { InspectionChecklistItem, InspectionChecklistStatus } from '../types';

interface Props {
  requestId: number | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
}

const buildInitialChecklist = (): InspectionChecklistItem[] =>
  inspectionChecklistOptions.map((item) => ({
    code: item.code,
    status: 'CUMPLE',
    detail: '',
  }));

export const InspectionResultModal: React.FC<Props> = ({ requestId, isOpen, onClose, onSuccess }) => {
  const [checklist, setChecklist] = useState<InspectionChecklistItem[]>(buildInitialChecklist);
  const [result, setResult] = useState<'CONFORME' | 'CON_OBSERVACIONES'>('CONFORME');
  const [observation, setObservation] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen || !requestId) return null;

  const hasNonConforming = checklist.some((item) => item.status === 'NO_CUMPLE');

  const updateItemStatus = (code: string, status: InspectionChecklistStatus) => {
    const next = checklist.map((item) => (item.code === code ? { ...item, status } : item));
    setChecklist(next);
    const nextHasNonConforming = next.some((item) => item.status === 'NO_CUMPLE');
    setResult(nextHasNonConforming ? 'CON_OBSERVACIONES' : 'CONFORME');
  };

  const updateItemDetail = (code: string, detail: string) => {
    setChecklist((current) =>
      current.map((item) => (item.code === code ? { ...item, detail } : item)),
    );
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    const missingDetail = checklist.find(
      (item) => item.status === 'NO_CUMPLE' && !item.detail?.trim(),
    );
    if (missingDetail) {
      const label =
        inspectionChecklistOptions.find((option) => option.code === missingDetail.code)?.label ??
        missingDetail.code;
      setError(`Describe el hallazgo detectado en «${label}».`);
      return;
    }

    if (!observation.trim()) {
      setError('Ingresa el comentario técnico final de la diligencia.');
      return;
    }

    setLoading(true);
    try {
      await api.patch(`/itse/${requestId}/inspection-result`, {
        result,
        observation,
        checklist: checklist.map((item) => ({
          code: item.code,
          status: item.status,
          detail: item.detail?.trim() || undefined,
        })),
      });
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(errorMessage(err, 'No se pudo registrar el resultado.'));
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
        aria-labelledby="inspection-result-title"
        style={{ width: '640px', maxWidth: 'calc(100vw - 2rem)', maxHeight: '90vh', overflowY: 'auto', background: '#fff' }}
      >
        <h3 id="inspection-result-title" style={{ marginBottom: '0.35rem' }}>
          Acta de verificación (Anexo 6a) · Expediente #{requestId}
        </h3>
        <p style={{ color: '#475569', fontSize: '0.84rem', marginBottom: '1rem' }}>
          Evalúa cada condición de seguridad en edificación según el Manual ITSE. Si marcas «No cumple», describe el hallazgo específico.
        </p>
        {error && <p role="alert" style={{ color: '#b91c1c', fontSize: '0.85rem', marginBottom: '0.75rem' }}>{error}</p>}
        <form onSubmit={submit}>
          <div style={{ display: 'grid', gap: '0.65rem', marginBottom: '1rem' }}>
            {inspectionChecklistOptions.map((option) => {
              const item = checklist.find((entry) => entry.code === option.code)!;
              const statusId = `inspection-status-${option.code}`;
              const detailId = `inspection-detail-${option.code}`;
              return (
                <div key={option.code} style={itemCardStyle}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 280px' }}>
                      <label htmlFor={statusId} style={{ display: 'block', fontWeight: 600, fontSize: '0.86rem', color: '#0f172a' }}>
                        {option.label} <span style={{ color: '#64748b', fontWeight: 500 }}>({option.reference})</span>
                      </label>
                      <p style={{ color: '#64748b', fontSize: '0.78rem', marginTop: '0.2rem' }}>{option.criteriaHint}</p>
                    </div>
                    <select
                      id={statusId}
                      value={item.status}
                      onChange={(event) => updateItemStatus(option.code, event.target.value as InspectionChecklistStatus)}
                      style={{ ...inputStyle, width: '150px', flex: '0 0 auto' }}
                    >
                      <option value="CUMPLE">Cumple</option>
                      <option value="NO_CUMPLE">No cumple</option>
                      <option value="NO_APLICA">No aplica</option>
                    </select>
                  </div>
                  {item.status === 'NO_CUMPLE' && (
                    <div style={{ marginTop: '0.55rem' }}>
                      <label htmlFor={detailId} style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#991b1b', marginBottom: '0.25rem' }}>
                        Detalle de incumplimiento
                      </label>
                      <input
                        id={detailId}
                        required
                        value={item.detail ?? ''}
                        onChange={(event) => updateItemDetail(option.code, event.target.value)}
                        placeholder="Describe el incumplimiento observado y su ubicación..."
                        style={{ ...inputStyle, borderColor: '#fca5a5' }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div style={{ marginBottom: '0.9rem' }}>
            <label htmlFor="inspection-overall-result" style={labelStyle}>Resultado global de la inspección</label>
            <select
              id="inspection-overall-result"
              value={result}
              disabled={hasNonConforming}
              onChange={(event) => setResult(event.target.value as 'CONFORME' | 'CON_OBSERVACIONES')}
              style={inputStyle}
            >
              <option value="CONFORME">Conforme</option>
              <option value="CON_OBSERVACIONES">Con observaciones</option>
            </select>
            {hasNonConforming && (
              <p style={{ color: '#9a3412', fontSize: '0.8rem', marginTop: '0.3rem' }}>
                Fijado en «Con observaciones» porque existen categorías marcadas como «No cumple».
              </p>
            )}
          </div>

          <div style={{ marginBottom: '1rem' }}>
            <label htmlFor="inspection-overall-observation" style={labelStyle}>Comentario técnico final</label>
            <textarea
              id="inspection-overall-observation"
              required
              rows={3}
              value={observation}
              onChange={(event) => setObservation(event.target.value)}
              placeholder="Resume la diligencia de inspección y recomendaciones técnicas..."
              style={{ ...inputStyle, fontFamily: 'inherit' }}
            />
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
            <button type="button" onClick={onClose} style={secondaryStyle}>Cancelar</button>
            <button type="submit" disabled={loading} className="btn-primary">
              {loading ? 'Guardando...' : 'Registrar resultado'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const overlayStyle: React.CSSProperties = {
  position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
};
const itemCardStyle: React.CSSProperties = {
  padding: '0.7rem 0.85rem', border: '1px solid #e2e8f0', borderRadius: '6px', background: '#f8fafc',
};
const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem' };
const inputStyle: React.CSSProperties = { width: '100%', padding: '0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff' };
const secondaryStyle: React.CSSProperties = { padding: '0.6rem 1rem', background: '#e2e8f0', border: 'none', borderRadius: '6px', cursor: 'pointer' };
