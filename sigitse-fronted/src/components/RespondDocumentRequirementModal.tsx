import React, { useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import { documentObservationTargetLabel } from '../document-review-options';
import type { ItseDocument, ItseRequest } from '../types';
import { formatShortDate, isDocumentRequirementOverdue } from '../utils/request-workflow';
import { AlertCircleIcon } from './ui/Icons';
import { Modal } from './ui/Modal';

interface Props {
  request: ItseRequest | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
}

export const RespondDocumentRequirementModal: React.FC<Props> = ({
  request,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [responseText, setResponseText] = useState('');
  const [docType, setDocType] = useState<'SUBSANACION_DOCUMENTAL' | 'DECLARACION_JURADA'>('SUBSANACION_DOCUMENTAL');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [uploadedDocs, setUploadedDocs] = useState<ItseDocument[]>(
    () =>
      request?.documents?.filter(
        (doc) => doc.documentRequirementId === request.documentRequirement?.id,
      ) ?? [],
  );
  const [busy, setBusy] = useState<'upload' | 'submit' | null>(null);
  const [error, setError] = useState('');

  if (!isOpen || !request || !request.documentRequirement) return null;

  const requirement = request.documentRequirement;
  const overdue = isDocumentRequirementOverdue(request);

  const uploadPdf = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.pdf') || (file.type && file.type !== 'application/pdf')) {
      setError('El archivo de subsanación documental debe ser un PDF.');
      return false;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('El archivo PDF no debe superar los 10 MB.');
      return false;
    }
    const formData = new FormData();
    formData.append('file', file);
    formData.append('documentType', docType);
    const response = await api.post<ItseDocument>(
      `/itse/${request.id}/document-requirement/documents`,
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } },
    );
    setUploadedDocs((current) => [response.data, ...current]);
    setPendingFile(null);
    return true;
  };

  const handleUploadOnly = async () => {
    if (!pendingFile) return;
    setError('');
    setBusy('upload');
    try {
      await uploadPdf(pendingFile);
    } catch (err: unknown) {
      setError(errorMessage(err, 'No se pudo adjuntar el documento PDF.'));
    } finally {
      setBusy(null);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    const trimmed = responseText.trim();
    if (!trimmed) {
      setError('Describe las correcciones o aclaraciones realizadas.');
      return;
    }

    setBusy('submit');
    try {
      if (pendingFile) {
        const ok = await uploadPdf(pendingFile);
        if (!ok) {
          setBusy(null);
          return;
        }
      }
      await api.post(`/itse/${request.id}/document-requirement/respond`, {
        responseText: trimmed,
      });
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(errorMessage(err, 'No se pudo enviar la respuesta documental.'));
    } finally {
      setBusy(null);
    }
  };

  const isBusy = busy !== null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      busy={isBusy}
      title={`Responder observaciones documentales · ${request.expedienteNumber ?? `#${request.id}`}`}
      subtitle={`${request.title} · Vencimiento documental (2 días hábiles): ${formatShortDate(requirement.dueAt)}`}
      footer={
        <>
          <button
            type="button"
            className="ds-btn ds-btn-md ds-btn-secondary"
            onClick={onClose}
            disabled={isBusy}
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="respond-doc-req-form"
            className="ds-btn ds-btn-md ds-btn-primary"
            disabled={isBusy}
            aria-busy={busy === 'submit'}
          >
            {busy === 'submit' ? 'Enviando respuesta...' : 'Enviar subsanación documental'}
          </button>
        </>
      }
    >
      {overdue && (
        <div className="ds-banner ds-banner-danger" role="status">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>
            El plazo de 2 días hábiles venció el {formatShortDate(requirement.dueAt)}. Tu respuesta se conservará en el
            expediente, marcada como <strong>respuesta tardía</strong>.
          </span>
        </div>
      )}

      {error && (
        <div className="ds-banner ds-banner-danger" role="alert">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>{error}</span>
        </div>
      )}

      <div className="ds-banner ds-banner-warning">
        <div style={{ width: '100%' }}>
          <strong style={{ display: 'block', marginBottom: '6px' }}>
            Observaciones formuladas por la municipalidad ({requirement.observations.length})
          </strong>
          {requirement.summary && (
            <p style={{ marginBottom: '8px', fontSize: 'var(--ds-text-body-sm)' }}>
              {requirement.summary}
            </p>
          )}
          <ol style={{ margin: 0, paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {requirement.observations.map((obs) => (
              <li key={obs.id} style={{ fontSize: 'var(--ds-text-body-sm)' }}>
                <strong>{documentObservationTargetLabel(obs.targetField)}:</strong> {obs.defect}
                <div style={{ color: 'var(--ds-text-subtle)', marginTop: '2px' }}>
                  <strong>Corrección solicitada:</strong> {obs.requestedCorrection}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <form id="respond-doc-req-form" onSubmit={handleSubmit}>
        <section
          style={{
            marginBottom: 'var(--ds-space-200)',
            padding: 'var(--ds-space-200)',
            border: '1px solid var(--ds-border)',
            borderRadius: 'var(--ds-radius-md)',
            background: 'var(--ds-surface-subtle)',
          }}
        >
          <h4
            style={{
              fontSize: 'var(--ds-text-heading-xs)',
              fontWeight: 600,
              color: 'var(--ds-text)',
              marginBottom: '6px',
            }}
          >
            Adjuntar documentos corregidos (PDF, máx. 10 MB)
          </h4>
          <p style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtle)', marginBottom: '12px' }}>
            Los documentos anteriores se conservan íntegros; cada nueva carga registra una nueva versión.
          </p>

          <div className="ds-field-grid">
            <div className="ds-field">
              <label htmlFor="subdoc-type" className="ds-label">
                Tipo de documento
              </label>
              <select
                id="subdoc-type"
                className="ds-select"
                value={docType}
                onChange={(event) =>
                  setDocType(
                    event.target.value as 'SUBSANACION_DOCUMENTAL' | 'DECLARACION_JURADA',
                  )
                }
              >
                <option value="SUBSANACION_DOCUMENTAL">Documento de subsanación / sustento</option>
                <option value="DECLARACION_JURADA">Nueva versión de Declaración Jurada (Anexo 4)</option>
              </select>
            </div>

            <div className="ds-field">
              <label htmlFor="subdoc-file" className="ds-label">
                Archivo PDF corregido
              </label>
              <input
                id="subdoc-file"
                className="ds-input"
                style={{ paddingTop: '7px', paddingBottom: '7px' }}
                type="file"
                accept=".pdf,application/pdf"
                onChange={(event) => {
                  setPendingFile(event.target.files?.[0] ?? null);
                  setError('');
                }}
              />
            </div>
          </div>

          {pendingFile && (
            <button
              type="button"
              className="ds-btn ds-btn-sm ds-btn-secondary"
              disabled={isBusy}
              onClick={() => void handleUploadOnly()}
            >
              {busy === 'upload' ? 'Subiendo PDF...' : 'Adjuntar este PDF ahora'}
            </button>
          )}

          {uploadedDocs.length > 0 && (
            <ul className="ds-doc-list" style={{ marginTop: '12px' }}>
              {uploadedDocs.map((doc) => (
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
        </section>

        <div className="ds-field" style={{ marginBottom: 0 }}>
          <label htmlFor="respond-doc-text" className="ds-label">
            Escrito o aclaración de subsanación <span className="ds-required" aria-hidden="true">*</span>
          </label>
          <textarea
            id="respond-doc-text"
            className="ds-textarea"
            rows={4}
            required
            value={responseText}
            onChange={(event) => setResponseText(event.target.value)}
            placeholder="Detalla qué documento o dato se corrigió en respuesta a cada observación..."
          />
        </div>
      </form>
    </Modal>
  );
};
