import React, { useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import { inspectionChecklistOptions } from '../inspection-checklist-options';
import type { InspectionChecklistItem, InspectionChecklistStatus } from '../types';
import { AlertCircleIcon } from './ui/Icons';
import { Modal } from './ui/Modal';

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
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      busy={loading}
      title={`Acta de verificación (Anexo 6a) · Expediente #${requestId}`}
      subtitle="Evalúa cada condición de seguridad según el Manual ITSE. Si marcas «No cumple», detalla el hallazgo."
      footer={
        <>
          <button type="button" className="ds-btn ds-btn-md ds-btn-secondary" onClick={onClose} disabled={loading}>
            Cancelar
          </button>
          <button
            type="submit"
            form="inspection-result-form"
            className="ds-btn ds-btn-md ds-btn-primary"
            disabled={loading}
            aria-busy={loading}
          >
            {loading ? 'Guardando...' : 'Registrar resultado'}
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

      <form id="inspection-result-form" onSubmit={submit}>
        <div className="ds-table-container" style={{ marginBottom: 'var(--ds-space-200)' }}>
          <div style={{ overflowX: 'auto' }}>
            <table className="ds-table">
              <thead>
                <tr>
                  <th>Condición de seguridad</th>
                  <th style={{ width: '170px' }}>Evaluación</th>
                </tr>
              </thead>
              <tbody>
                {inspectionChecklistOptions.map((option) => {
                  const item = checklist.find((entry) => entry.code === option.code)!;
                  const statusId = `inspection-status-${option.code}`;
                  const detailId = `inspection-detail-${option.code}`;
                  return (
                    <tr key={option.code}>
                      <td>
                        <label
                          htmlFor={statusId}
                          style={{ display: 'block', fontWeight: 600, fontSize: 'var(--ds-text-body)', color: 'var(--ds-text)' }}
                        >
                          {option.label}{' '}
                          <span style={{ color: 'var(--ds-text-subtlest)', fontWeight: 400 }}>({option.reference})</span>
                        </label>
                        <p style={{ color: 'var(--ds-text-subtle)', fontSize: 'var(--ds-text-label)', marginTop: '2px' }}>
                          {option.criteriaHint}
                        </p>

                        {item.status === 'NO_CUMPLE' && (
                          <div className="ds-field" style={{ marginTop: 'var(--ds-space-100)', marginBottom: 0 }}>
                            <label htmlFor={detailId} className="ds-label" style={{ color: 'var(--ds-text-danger)' }}>
                              Detalle de incumplimiento <span className="ds-required" aria-hidden="true">*</span>
                            </label>
                            <input
                              id={detailId}
                              className="ds-input"
                              aria-invalid={!item.detail?.trim()}
                              required
                              value={item.detail ?? ''}
                              onChange={(event) => updateItemDetail(option.code, event.target.value)}
                              placeholder="Describe el incumplimiento observado y su ubicación..."
                            />
                          </div>
                        )}
                      </td>
                      <td>
                        <select
                          id={statusId}
                          className="ds-select"
                          style={{ height: '34px', fontSize: 'var(--ds-text-body-sm)' }}
                          value={item.status}
                          onChange={(event) => updateItemStatus(option.code, event.target.value as InspectionChecklistStatus)}
                        >
                          <option value="CUMPLE">Cumple</option>
                          <option value="NO_CUMPLE">No cumple</option>
                          <option value="NO_APLICA">No aplica</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="ds-field">
          <label htmlFor="inspection-overall-result" className="ds-label">
            Resultado global de la inspección <span className="ds-required" aria-hidden="true">*</span>
          </label>
          <select
            id="inspection-overall-result"
            className="ds-select"
            value={result}
            disabled={hasNonConforming}
            onChange={(event) => setResult(event.target.value as 'CONFORME' | 'CON_OBSERVACIONES')}
          >
            <option value="CONFORME">Conforme</option>
            <option value="CON_OBSERVACIONES">Con observaciones</option>
          </select>
          {hasNonConforming && (
            <span className="ds-helper" style={{ color: 'var(--ds-text-warning)' }}>
              Fijado en «Con observaciones» porque existen categorías marcadas como «No cumple».
            </span>
          )}
        </div>

        <div className="ds-field" style={{ marginBottom: 0 }}>
          <label htmlFor="inspection-overall-observation" className="ds-label">
            Comentario técnico final <span className="ds-required" aria-hidden="true">*</span>
          </label>
          <textarea
            id="inspection-overall-observation"
            className="ds-textarea"
            required
            rows={3}
            value={observation}
            onChange={(event) => setObservation(event.target.value)}
            placeholder="Resume la diligencia de inspección y recomendaciones técnicas..."
          />
        </div>
      </form>
    </Modal>
  );
};
