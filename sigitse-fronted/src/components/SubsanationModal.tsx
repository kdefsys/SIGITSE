import React, { useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import { inspectionCategoryLabel } from '../inspection-checklist-options';
import { getCatalogItemMeta } from '../inspection-catalog-67';
import type { ItseDocument, ItseRequest } from '../types';
import { AlertCircleIcon } from './ui/Icons';
import { Modal } from './ui/Modal';

interface Props {
  request: ItseRequest | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
}

const ALLOWED_EXTENSIONS = ['.pdf', '.png', '.jpg', '.jpeg'];

export const SubsanationModal: React.FC<Props> = ({ request, isOpen, onClose, onSuccess }) => {
  const [note, setNote] = useState('');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [uploadedDocs, setUploadedDocs] = useState<ItseDocument[]>(
    () => request?.documents?.filter((doc) => doc.documentType !== 'DECLARACION_JURADA') ?? [],
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen || !request) return null;

  const nonConformingItems =
    request.inspectionChecklist?.filter((item) => item.status === 'NO_CUMPLE') ?? [];
  const catalogNonConforming =
    request.inspectionCatalog?.items.filter((item) => item.status === 'NO_CUMPLE') ?? [];

  const uploadEvidence = async (file: File) => {
    const lowerName = file.name.toLowerCase();
    if (!ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
      setError('La evidencia debe estar en formato PDF, PNG, JPG o JPEG.');
      return false;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('El archivo de evidencia no debe superar los 10 MB.');
      return false;
    }
    const formData = new FormData();
    formData.append('file', file);
    const response = await api.post<ItseDocument>(`/itse/${request.id}/upload`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    setUploadedDocs((current) => [response.data, ...current]);
    setEvidenceFile(null);
    return true;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    const trimmedNote = note.trim();
    if (!trimmedNote) {
      setError('Describe las acciones ejecutadas para levantar las observaciones.');
      return;
    }

    setLoading(true);
    try {
      if (evidenceFile) {
        const uploaded = await uploadEvidence(evidenceFile);
        if (!uploaded) {
          setLoading(false);
          return;
        }
      }
      await api.post(`/itse/${request.id}/subsanar`, { note: trimmedNote });
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(errorMessage(err, 'No se pudo enviar la subsanación.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      busy={loading}
      title={`Subsanar observaciones · Expediente #${request.id}`}
      subtitle={`${request.title} · Al enviar la subsanación el expediente volverá a revisión municipal.`}
      footer={
        <>
          <button type="button" className="ds-btn ds-btn-md ds-btn-secondary" onClick={onClose} disabled={loading}>
            Cancelar
          </button>
          <button
            type="submit"
            form="subsanation-modal-form"
            className="ds-btn ds-btn-md ds-btn-primary"
            disabled={loading}
            aria-busy={loading}
          >
            {loading ? 'Enviando...' : 'Enviar subsanación'}
          </button>
        </>
      }
    >
      <div className="ds-banner ds-banner-warning">
        <div style={{ width: '100%' }}>
          <strong style={{ display: 'block', marginBottom: '4px' }}>Observaciones formuladas en el dictamen</strong>
          {request.reviewCategories && request.reviewCategories.length > 0 && (
            <ul style={{ margin: '0 0 6px', paddingLeft: '1.15rem' }}>
              {request.reviewCategories.map((code) => (
                <li key={code}>{inspectionCategoryLabel(code)}</li>
              ))}
            </ul>
          )}
          <p style={{ whiteSpace: 'pre-wrap' }}>
            {request.reviewObservation || 'Revisa el historial y el acta de inspección para ver los motivos observados.'}
          </p>
          {(catalogNonConforming.length > 0 || nonConformingItems.length > 0) && (
            <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid #f5cd47' }}>
              <strong style={{ display: 'block', color: 'var(--ds-text-danger)', marginBottom: '4px' }}>
                Hallazgos en inspección (Anexo 6a):
              </strong>
              <ul style={{ margin: 0, paddingLeft: '1.15rem', color: 'var(--ds-text-danger)' }}>
                {catalogNonConforming.length > 0
                  ? catalogNonConforming.map((item) => {
                      const meta = getCatalogItemMeta(item.code);
                      return (
                        <li key={item.code}>
                          <strong>
                            [{item.code}] {meta?.group ?? 'Verificación'}:
                          </strong>{' '}
                          {item.detail ?? 'No cumple'}
                        </li>
                      );
                    })
                  : nonConformingItems.map((item) => (
                      <li key={item.code}>
                        <strong>{inspectionCategoryLabel(item.code)}:</strong> {item.detail ?? 'No cumple'}
                      </li>
                    ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="ds-banner ds-banner-danger" role="alert">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>{error}</span>
        </div>
      )}

      <form id="subsanation-modal-form" onSubmit={handleSubmit}>
        <div className="ds-field">
          <label htmlFor="subsanation-note" className="ds-label">
            Detalle de la subsanación realizada <span className="ds-required" aria-hidden="true">*</span>
          </label>
          <textarea
            id="subsanation-note"
            className="ds-textarea"
            required
            rows={4}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Explica las correcciones realizadas por cada observación (ej. recarga de extintor, señalización fotoluminiscente, tablero eléctrico)..."
          />
        </div>

        <div
          style={{
            padding: 'var(--ds-space-150)',
            border: '1px solid var(--ds-border)',
            borderRadius: 'var(--ds-radius-md)',
            background: 'var(--ds-surface-subtle)',
          }}
        >
          <div className="ds-field" style={{ marginBottom: 0 }}>
            <label htmlFor="subsanation-evidence-file" className="ds-label">
              Evidencia de levantamiento (opcional · PDF, PNG o JPG hasta 10 MB)
            </label>
            <input
              id="subsanation-evidence-file"
              className="ds-input"
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              onChange={(event) => {
                setEvidenceFile(event.target.files?.[0] ?? null);
                setError('');
              }}
            />
          </div>
          {uploadedDocs.length > 0 && (
            <ul style={{ margin: '10px 0 0', paddingLeft: '1.15rem', fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtle)' }}>
              {uploadedDocs.map((doc) => (
                <li key={doc.id}>
                  {doc.originalName} ({(doc.size / 1024).toFixed(1)} KB)
                </li>
              ))}
            </ul>
          )}
        </div>
      </form>
    </Modal>
  );
};
