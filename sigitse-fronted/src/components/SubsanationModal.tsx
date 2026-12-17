import React, { useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import { inspectionCategoryLabel } from '../inspection-checklist-options';
import { getCatalogItemMeta } from '../inspection-catalog-67';
import type { ItseDocument, ItseRequest } from '../types';
import { formatShortDate, isLiftingOverdue } from '../utils/request-workflow';
import { AlertCircleIcon } from './ui/Icons';
import { Modal } from './ui/Modal';

interface Props {
  request: ItseRequest | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
}

const ALLOWED_EXTENSIONS = ['.pdf', '.png', '.jpg', '.jpeg'];

function buildInitialItemResponses(request: ItseRequest | null): Record<string, string> {
  const initial: Record<string, string> = {};
  for (const item of request?.observationLifting?.items ?? []) {
    initial[item.itemCode] = item.applicantResponse ?? '';
  }
  return initial;
}

function buildInitialUploadedDocs(request: ItseRequest | null): ItseDocument[] {
  if (!request) return [];
  if (request.observationLifting) {
    return (
      request.observationLifting.documents ??
      request.documents?.filter((doc) => doc.documentType === 'LEVANTAMIENTO_OBSERVACIONES') ??
      []
    );
  }
  return request.documents?.filter((doc) => doc.documentType !== 'DECLARACION_JURADA') ?? [];
}

export const SubsanationModal: React.FC<Props> = ({ request, isOpen, onClose, onSuccess }) => {
  const lifting = request?.observationLifting ?? null;
  const alreadyResponded = Boolean(lifting?.respondedAt);

  const [note, setNote] = useState(() => request?.observationLifting?.responseNote ?? '');
  const [itemResponses, setItemResponses] = useState<Record<string, string>>(() =>
    buildInitialItemResponses(request),
  );
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [uploadedDocs, setUploadedDocs] = useState<ItseDocument[]>(() =>
    buildInitialUploadedDocs(request),
  );
  const [uploadingFile, setUploadingFile] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen || !request) return null;

  const liftingOverdue = isLiftingOverdue(request);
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
    const isPdf = lowerName.endsWith('.pdf');
    const maxBytes = isPdf ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      setError(
        isPdf
          ? 'El archivo PDF no debe superar los 10 MB.'
          : 'Las imágenes PNG/JPG no deben superar los 5 MB.',
      );
      return false;
    }
    const formData = new FormData();
    formData.append('file', file);
    const endpoint = lifting
      ? `/itse/${request.id}/lifting/documents`
      : `/itse/${request.id}/upload`;
    const response = await api.post<ItseDocument>(endpoint, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    setUploadedDocs((current) => [response.data, ...current]);
    setEvidenceFile(null);
    return true;
  };

  const handleUploadOnly = async () => {
    if (!evidenceFile || alreadyResponded) return;
    setError('');
    setUploadingFile(true);
    try {
      await uploadEvidence(evidenceFile);
    } catch (err: unknown) {
      setError(errorMessage(err, 'No se pudo adjuntar el archivo de evidencia.'));
    } finally {
      setUploadingFile(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (alreadyResponded) return;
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
      if (lifting) {
        const itemPayload = lifting.items
          .map((item) => ({
            itemCode: item.itemCode,
            response: (itemResponses[item.itemCode] ?? '').trim(),
          }))
          .filter((entry) => entry.response.length > 0);
        await api.post(`/itse/${request.id}/lifting/respond`, {
          responseNote: trimmedNote,
          ...(itemPayload.length > 0 ? { itemResponses: itemPayload } : {}),
        });
      } else {
        await api.post(`/itse/${request.id}/subsanar`, { note: trimmedNote });
      }
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(errorMessage(err, 'No se pudo enviar la subsanación.'));
    } finally {
      setLoading(false);
    }
  };

  const subtitleText = lifting
    ? `${request.title} · Oportunidad única de levantamiento (${lifting.grantedBusinessDays} días hábiles · vence ${formatShortDate(lifting.dueAt)}).`
    : `${request.title} · Al enviar la subsanación el expediente volverá a revisión municipal.`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      busy={loading || uploadingFile}
      title={`Subsanar observaciones · ${request.expedienteNumber ?? `Expediente #${request.id}`}`}
      subtitle={subtitleText}
      footer={
        <>
          <button
            type="button"
            className="ds-btn ds-btn-md ds-btn-secondary"
            onClick={onClose}
            disabled={loading || uploadingFile}
          >
            {alreadyResponded ? 'Cerrar' : 'Cancelar'}
          </button>
          {!alreadyResponded && (
            <button
              type="submit"
              form="subsanation-modal-form"
              className="ds-btn ds-btn-md ds-btn-primary"
              disabled={loading || uploadingFile}
              aria-busy={loading}
            >
              {loading ? 'Enviando...' : 'Enviar levantamiento'}
            </button>
          )}
        </>
      }
    >
      {lifting && alreadyResponded && (
        <div className="ds-banner ds-banner-danger" role="status">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>
            Ya registraste tu descargo de oportunidad única{' '}
            {lifting.isLate ? 'fuera de plazo' : 'el ' + formatShortDate(lifting.respondedAt!)}.
            El expediente queda sujeto a evaluación municipal.
          </span>
        </div>
      )}

      {lifting && !alreadyResponded && liftingOverdue && (
        <div className="ds-banner ds-banner-danger" role="alert">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>
            El plazo otorgado venció el {formatShortDate(lifting.dueAt)}. Si envías este descargo ahora,
            quedará registrado como extemporáneo y pendiente de decisión municipal (denegatoria motivada).
          </span>
        </div>
      )}

      <div className="ds-banner ds-banner-warning">
        <div style={{ width: '100%' }}>
          <strong style={{ display: 'block', marginBottom: '4px' }}>
            Observaciones formuladas ({lifting ? 'oportunidad única' : 'revisión'})
          </strong>
          {request.reviewCategories && request.reviewCategories.length > 0 && (
            <ul style={{ margin: '0 0 6px', paddingLeft: '1.15rem' }}>
              {request.reviewCategories.map((code) => (
                <li key={code}>{inspectionCategoryLabel(code)}</li>
              ))}
            </ul>
          )}
          <p style={{ whiteSpace: 'pre-wrap' }}>
            {request.reviewObservation ||
              request.inspectionObservation ||
              'Revisa el historial y el acta de inspección para ver los motivos observados.'}
          </p>
          {!lifting && (catalogNonConforming.length > 0 || nonConformingItems.length > 0) && (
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
        {lifting && lifting.items.length > 0 && (
          <div style={{ marginBottom: 'var(--ds-space-200)' }}>
            <h4
              style={{
                fontSize: 'var(--ds-text-body-sm)',
                fontWeight: 600,
                color: 'var(--ds-text)',
                marginBottom: 'var(--ds-space-100)',
              }}
            >
              Detalle por observación detectada ({lifting.items.length})
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ds-space-150)' }}>
              {lifting.items.map((item) => {
                const inputId = `lifting-item-${item.itemCode}`;
                return (
                  <div
                    key={item.id}
                    style={{
                      padding: 'var(--ds-space-150)',
                      border: '1px solid var(--ds-border)',
                      borderRadius: 'var(--ds-radius-md)',
                      background: 'var(--ds-surface)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: '8px',
                        flexWrap: 'wrap',
                        marginBottom: '6px',
                      }}
                    >
                      <strong style={{ fontSize: 'var(--ds-text-body-sm)' }}>
                        <span className="mono">[{item.itemCode}]</span> {item.itemLabel}
                      </strong>
                    </div>
                    <p
                      style={{
                        fontSize: 'var(--ds-text-label)',
                        color: 'var(--ds-text-danger)',
                        marginBottom: '8px',
                      }}
                    >
                      <strong>Observación original:</strong> {item.originalDetail}
                    </p>
                    <div className="ds-field" style={{ marginBottom: 0 }}>
                      <label htmlFor={inputId} className="ds-label">
                        Acción correctiva ejecutada para {item.itemCode}
                      </label>
                      <textarea
                        id={inputId}
                        className="ds-textarea"
                        rows={2}
                        disabled={alreadyResponded || loading}
                        value={itemResponses[item.itemCode] ?? ''}
                        onChange={(event) =>
                          setItemResponses((prev) => ({
                            ...prev,
                            [item.itemCode]: event.target.value,
                          }))
                        }
                        placeholder="Indica qué implementaste o corregiste en el establecimiento para este punto..."
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="ds-field">
          <label htmlFor="subsanation-note" className="ds-label">
            Resumen general del levantamiento <span className="ds-required" aria-hidden="true">*</span>
          </label>
          <textarea
            id="subsanation-note"
            className="ds-textarea"
            required
            disabled={alreadyResponded || loading}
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
              Evidencia documental o fotográfica (PDF hasta 10 MB; PNG/JPG hasta 5 MB)
            </label>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                id="subsanation-evidence-file"
                className="ds-input"
                style={{ flex: '1 1 240px' }}
                type="file"
                disabled={alreadyResponded || loading || uploadingFile}
                accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                onChange={(event) => {
                  setEvidenceFile(event.target.files?.[0] ?? null);
                  setError('');
                }}
              />
              {evidenceFile && !alreadyResponded && (
                <button
                  type="button"
                  className="ds-btn ds-btn-md ds-btn-secondary"
                  disabled={uploadingFile || loading}
                  onClick={handleUploadOnly}
                >
                  {uploadingFile ? 'Subiendo...' : 'Adjuntar archivo'}
                </button>
              )}
            </div>
          </div>
          {uploadedDocs.length > 0 && (
            <ul
              style={{
                margin: '10px 0 0',
                paddingLeft: '1.15rem',
                fontSize: 'var(--ds-text-label)',
                color: 'var(--ds-text-subtle)',
              }}
            >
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
