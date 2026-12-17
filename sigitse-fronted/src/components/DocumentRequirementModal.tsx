import React, { useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import { DOCUMENT_OBSERVATION_TARGETS } from '../document-review-options';
import type { ItseRequest } from '../types';
import { AlertCircleIcon, PlusIcon, XIcon } from './ui/Icons';
import { Modal } from './ui/Modal';

interface ObservationRow {
  rowId: string;
  targetField: string;
  defect: string;
  requestedCorrection: string;
}

interface Props {
  request: ItseRequest | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
}

const createEmptyRow = (): ObservationRow => ({
  rowId: crypto.randomUUID(),
  targetField: 'DECLARACION_JURADA',
  defect: '',
  requestedCorrection: '',
});

export const DocumentRequirementModal: React.FC<Props> = ({
  request,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [summary, setSummary] = useState('');
  const [rows, setRows] = useState<ObservationRow[]>(() => [createEmptyRow()]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen || !request) return null;

  const updateRow = (rowId: string, patch: Partial<ObservationRow>) => {
    setRows((current) =>
      current.map((row) => (row.rowId === rowId ? { ...row, ...patch } : row)),
    );
  };

  const addRow = () => {
    if (rows.length >= 20) return;
    setRows((current) => [...current, createEmptyRow()]);
  };

  const removeRow = (rowId: string) => {
    if (rows.length <= 1) return;
    setRows((current) => current.filter((row) => row.rowId !== rowId));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    const payloadRows = rows.map(({ targetField, defect, requestedCorrection }) => ({
      targetField,
      defect: defect.trim(),
      requestedCorrection: requestedCorrection.trim(),
    }));

    const missingIndex = payloadRows.findIndex(
      (item) => !item.defect || !item.requestedCorrection,
    );
    if (missingIndex >= 0) {
      setError(
        `Completa el defecto y la corrección solicitada en la observación ${missingIndex + 1}.`,
      );
      return;
    }

    setLoading(true);
    try {
      await api.post(`/itse/${request.id}/document-requirement`, {
        summary: summary.trim() || undefined,
        observations: payloadRows,
      });
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(
        errorMessage(err, 'No se pudo emitir el requerimiento documental.'),
      );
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
      title={`Requerimiento documental · ${request.expedienteNumber ?? `#${request.id}`}`}
      subtitle={`${request.title} · Todas las observaciones se comunican agrupadas en un único acto (plazo de 2 días hábiles).`}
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
            form="document-requirement-form"
            className="ds-btn ds-btn-md ds-btn-primary"
            disabled={loading}
            aria-busy={loading}
          >
            {loading ? 'Emitiendo requerimiento...' : 'Emitir requerimiento único'}
          </button>
        </>
      }
    >
      <div className="ds-banner ds-banner-info">
        <span>
          Solo se puede emitir <strong>un requerimiento único</strong> por expediente (LPAG). Registra aquí todas las
          observaciones documentales juntas; el plazo de 2 días hábiles iniciará al publicarlo.
        </span>
      </div>

      {error && (
        <div className="ds-banner ds-banner-danger" role="alert">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>{error}</span>
        </div>
      )}

      <form id="document-requirement-form" onSubmit={handleSubmit}>
        <div className="ds-field">
          <label htmlFor="doc-req-summary" className="ds-label">
            Nota general del requerimiento (opcional)
          </label>
          <textarea
            id="doc-req-summary"
            className="ds-textarea"
            rows={2}
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            placeholder="Indicación general para el administrado sobre la subsanación documental..."
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ds-space-150)' }}>
          {rows.map((row, index) => {
            const prefix = `doc-obs-${row.rowId}`;
            return (
              <fieldset
                key={row.rowId}
                style={{
                  margin: 0,
                  padding: 'var(--ds-space-200)',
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
                    marginBottom: 'var(--ds-space-150)',
                  }}
                >
                  <legend
                    style={{
                      fontSize: 'var(--ds-text-heading-xs)',
                      fontWeight: 600,
                      color: 'var(--ds-text)',
                      padding: 0,
                    }}
                  >
                    Observación {index + 1}
                  </legend>
                  {rows.length > 1 && (
                    <button
                      type="button"
                      className="ds-btn ds-btn-sm ds-btn-subtle"
                      onClick={() => removeRow(row.rowId)}
                      disabled={loading}
                    >
                      <XIcon size={14} /> Quitar
                    </button>
                  )}
                </div>

                <div className="ds-field">
                  <label htmlFor={`${prefix}-target`} className="ds-label">
                    Documento o campo observado
                  </label>
                  <select
                    id={`${prefix}-target`}
                    className="ds-select"
                    value={row.targetField}
                    onChange={(event) =>
                      updateRow(row.rowId, { targetField: event.target.value })
                    }
                  >
                    {DOCUMENT_OBSERVATION_TARGETS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="ds-field">
                  <label htmlFor={`${prefix}-defect`} className="ds-label">
                    Defecto detectado <span className="ds-required" aria-hidden="true">*</span>
                  </label>
                  <input
                    id={`${prefix}-defect`}
                    className="ds-input"
                    required
                    value={row.defect}
                    onChange={(event) =>
                      updateRow(row.rowId, { defect: event.target.value })
                    }
                    placeholder="Ej. El PDF de Declaración Jurada no incluye la firma del titular."
                  />
                </div>

                <div className="ds-field" style={{ marginBottom: 0 }}>
                  <label htmlFor={`${prefix}-correction`} className="ds-label">
                    Corrección solicitada <span className="ds-required" aria-hidden="true">*</span>
                  </label>
                  <input
                    id={`${prefix}-correction`}
                    className="ds-input"
                    required
                    value={row.requestedCorrection}
                    onChange={(event) =>
                      updateRow(row.rowId, {
                        requestedCorrection: event.target.value,
                      })
                    }
                    placeholder="Ej. Adjuntar nueva versión del Anexo 4 en PDF debidamente suscrito."
                  />
                </div>
              </fieldset>
            );
          })}
        </div>

        <div style={{ marginTop: 'var(--ds-space-150)' }}>
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-secondary"
            disabled={loading || rows.length >= 20}
            onClick={addRow}
          >
            <PlusIcon size={14} /> Agregar otra observación
          </button>
        </div>
      </form>
    </Modal>
  );
};
