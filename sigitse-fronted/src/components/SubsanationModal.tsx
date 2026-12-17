import React, { useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import { inspectionCategoryLabel } from '../inspection-checklist-options';
import type { ItseDocument, ItseRequest } from '../types';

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
    <div style={overlayStyle}>
      <div
        className="card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="subsanation-modal-title"
        style={{ width: '560px', maxWidth: 'calc(100vw - 2rem)', maxHeight: '90vh', overflowY: 'auto', background: '#fff' }}
      >
        <h3 id="subsanation-modal-title" style={{ marginBottom: '0.35rem' }}>
          Subsanar observaciones · Expediente #{request.id}
        </h3>
        <p style={{ color: '#475569', fontSize: '0.85rem', marginBottom: '0.9rem' }}>
          {request.title} · Al enviar la subsanación el expediente volverá a revisión para verificación municipal.
        </p>

        <section style={obsBoxStyle}>
          <h4 style={{ fontSize: '0.88rem', marginBottom: '0.4rem', color: '#9a3412' }}>
            Observaciones formuladas en el dictamen
          </h4>
          {request.reviewCategories && request.reviewCategories.length > 0 && (
            <ul style={{ margin: '0 0 0.45rem', paddingLeft: '1.1rem', fontSize: '0.82rem', color: '#334155' }}>
              {request.reviewCategories.map((code) => (
                <li key={code}>{inspectionCategoryLabel(code)}</li>
              ))}
            </ul>
          )}
          <p style={{ fontSize: '0.83rem', color: '#1e293b', whiteSpace: 'pre-wrap' }}>
            {request.reviewObservation || 'Revisa el historial y el acta de inspección para ver los motivos observados.'}
          </p>
          {nonConformingItems.length > 0 && (
            <div style={{ marginTop: '0.55rem', borderTop: '1px solid #fed7aa', paddingTop: '0.5rem' }}>
              <strong style={{ fontSize: '0.8rem', color: '#991b1b' }}>Hallazgos en inspección (Anexo 6a):</strong>
              <ul style={{ margin: '0.3rem 0 0', paddingLeft: '1.1rem', fontSize: '0.8rem', color: '#7f1d1d' }}>
                {nonConformingItems.map((item) => (
                  <li key={item.code}>
                    <strong>{inspectionCategoryLabel(item.code)}:</strong> {item.detail ?? 'No cumple'}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {error && <p role="alert" style={{ color: '#b91c1c', fontSize: '0.85rem', marginBottom: '0.75rem' }}>{error}</p>}

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '0.9rem' }}>
            <label htmlFor="subsanation-note" style={labelStyle}>
              Detalle de la subsanación realizada
            </label>
            <textarea
              id="subsanation-note"
              required
              rows={4}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Explica las correcciones realizadas por cada observación (ej. recarga de extintor, señalización fotoluminiscente, tablero eléctrico)..."
              style={{ ...inputStyle, fontFamily: 'inherit' }}
            />
          </div>

          <div style={{ marginBottom: '1rem', padding: '0.75rem', border: '1px solid #e2e8f0', borderRadius: '6px', background: '#f8fafc' }}>
            <label htmlFor="subsanation-evidence-file" style={labelStyle}>
              Evidencia de levantamiento (opcional · PDF, PNG o JPG hasta 10 MB)
            </label>
            <input
              id="subsanation-evidence-file"
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              onChange={(event) => {
                setEvidenceFile(event.target.files?.[0] ?? null);
                setError('');
              }}
              style={inputStyle}
            />
            {uploadedDocs.length > 0 && (
              <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.1rem', fontSize: '0.79rem', color: '#334155' }}>
                {uploadedDocs.map((doc) => (
                  <li key={doc.id}>{doc.originalName} ({(doc.size / 1024).toFixed(1)} KB)</li>
                ))}
              </ul>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
            <button type="button" onClick={onClose} style={secondaryStyle}>Cancelar</button>
            <button type="submit" disabled={loading} className="btn-primary">
              {loading ? 'Enviando...' : 'Enviar subsanación'}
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
const obsBoxStyle: React.CSSProperties = {
  marginBottom: '0.9rem', padding: '0.75rem', border: '1px solid #fdba74', borderRadius: '6px', background: '#fff7ed',
};
const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem' };
const inputStyle: React.CSSProperties = { width: '100%', padding: '0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff' };
const secondaryStyle: React.CSSProperties = { padding: '0.6rem 1rem', background: '#e2e8f0', border: 'none', borderRadius: '6px', cursor: 'pointer' };
