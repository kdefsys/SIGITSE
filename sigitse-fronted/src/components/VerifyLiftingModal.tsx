import React, { useCallback, useEffect, useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import {
  RequestStatus,
  type InspectionPhoto,
  type ItseDocument,
  type ItseRequest,
  type LiftingVerificationMode,
} from '../types';
import {
  formatShortDate,
  isLiftingVerificationPendingVisit,
} from '../utils/request-workflow';
import { AlertCircleIcon } from './ui/Icons';
import { Modal } from './ui/Modal';

interface VerifyLiftingModalProps {
  requestId: number | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (notice?: string) => void | Promise<void>;
}

interface ItemEvaluationState {
  outcome: '' | 'CUMPLE' | 'NO_CUMPLE';
  verificationNote: string;
  evidenceSummary: string;
}

const ALLOWED_PHOTO_MIMES = new Set(['image/jpeg', 'image/png']);
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export const VerifyLiftingModal: React.FC<VerifyLiftingModalProps> = ({
  requestId,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [request, setRequest] = useState<ItseRequest | null>(null);
  const [loading, setLoading] = useState(() => Boolean(isOpen && requestId));
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [selectedMode, setSelectedMode] = useState<LiftingVerificationMode>('DOCUMENTAL');
  const [modeNotes, setModeNotes] = useState('');
  const [submittingMode, setSubmittingMode] = useState(false);

  const [itemStates, setItemStates] = useState<Record<string, ItemEvaluationState>>({});
  const [resolutionSummary, setResolutionSummary] = useState('');
  const [submittingResolve, setSubmittingResolve] = useState(false);

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoItemCode, setPhotoItemCode] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [downloadingDocId, setDownloadingDocId] = useState<number | null>(null);

  const hydrate = useCallback((data: ItseRequest) => {
    setRequest(data);
    const lifting = data.observationLifting;
    if (lifting) {
      if (lifting.verificationMode) {
        setSelectedMode(lifting.verificationMode);
      }
      const nextStates: Record<string, ItemEvaluationState> = {};
      for (const item of lifting.items) {
        nextStates[item.itemCode] = {
          outcome:
            item.outcome === 'CUMPLE' || item.outcome === 'NO_CUMPLE'
              ? item.outcome
              : '',
          verificationNote: item.verificationNote ?? '',
          evidenceSummary: item.evidenceSummary ?? '',
        };
      }
      setItemStates(nextStates);
      setResolutionSummary(lifting.resolutionSummary ?? '');
    }
  }, []);

  const loadRequest = useCallback(async () => {
    if (!requestId) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get<ItseRequest>(`/itse/${requestId}`);
      hydrate(data);
    } catch (cause: unknown) {
      setError(errorMessage(cause, 'No se pudo cargar el detalle del levantamiento.'));
    } finally {
      setLoading(false);
    }
  }, [hydrate, requestId]);

  useEffect(() => {
    if (!isOpen || !requestId) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const { data } = await api.get<ItseRequest>(`/itse/${requestId}`);
        if (active) hydrate(data);
      } catch (cause: unknown) {
        if (active) {
          setError(errorMessage(cause, 'No se pudo cargar el detalle del levantamiento.'));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [isOpen, requestId, hydrate]);

  if (!isOpen || requestId === null) return null;

  const lifting = request?.observationLifting ?? null;
  const liftingDocs: ItseDocument[] =
    lifting?.documents && lifting.documents.length > 0
      ? lifting.documents
      : (request?.documents?.filter(
          (doc) => doc.documentType === 'LEVANTAMIENTO_OBSERVACIONES',
        ) ?? []);
  const pendingVisit = request ? isLiftingVerificationPendingVisit(request) : false;
  const isStageSelectMode = request?.status === RequestStatus.LEVANTAMIENTO_PRESENTADO;
  const isStageResolve = request?.status === RequestStatus.EN_VERIFICACION && !pendingVisit;
  const busy = submittingMode || submittingResolve || uploadingPhoto;

  const handleDownloadDocument = async (doc: ItseDocument) => {
    if (!request) return;
    setError('');
    setDownloadingDocId(doc.id);
    try {
      const { data } = await api.get<Blob>(
        `/itse/${request.id}/documents/${doc.id}/download`,
        { responseType: 'blob' },
      );
      const url = URL.createObjectURL(data);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = doc.originalName;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause: unknown) {
      setError(errorMessage(cause, 'No se pudo descargar el documento adjunto.'));
    } finally {
      setDownloadingDocId(null);
    }
  };

  const handleSelectMode = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!request) return;
    setError('');
    setFeedback('');
    setSubmittingMode(true);
    try {
      await api.post(`/itse/${request.id}/lifting/verification-mode`, {
        mode: selectedMode,
        ...(modeNotes.trim() ? { notes: modeNotes.trim() } : {}),
      });
      if (selectedMode === 'DOCUMENTAL') {
        await loadRequest();
        await onSuccess();
        setFeedback(
          'Modalidad documental iniciada. Evalúa ahora cada observación levantada.',
        );
      } else {
        await onSuccess(
          'Modalidad presencial seleccionada. El funcionario municipal debe agendar la visita de verificación.',
        );
        onClose();
      }
    } catch (cause: unknown) {
      setError(errorMessage(cause, 'No se pudo definir la modalidad de verificación.'));
    } finally {
      setSubmittingMode(false);
    }
  };

  const handleUploadVerificationPhoto = async () => {
    if (!request) return;
    setError('');
    setFeedback('');
    if (!photoFile) {
      setError('Selecciona una fotografía en formato JPEG o PNG.');
      return;
    }
    if (!ALLOWED_PHOTO_MIMES.has(photoFile.type)) {
      setError('Solo se permiten fotografías en formato JPEG o PNG.');
      return;
    }
    if (photoFile.size > MAX_PHOTO_BYTES) {
      setError('Cada fotografía debe pesar como máximo 5 MB.');
      return;
    }
    if (!photoCaption.trim()) {
      setError('Ingresa una descripción corta de la fotografía de verificación.');
      return;
    }

    const formData = new FormData();
    formData.append('file', photoFile);
    formData.append('caption', photoCaption.trim());
    if (photoItemCode) {
      formData.append('itemCode', photoItemCode);
    }

    setUploadingPhoto(true);
    try {
      const { data } = await api.post<InspectionPhoto>(
        `/itse/${request.id}/inspection-photos`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      setRequest((prev) =>
        prev
          ? {
              ...prev,
              inspectionPhotos: [data, ...(prev.inspectionPhotos ?? [])],
            }
          : prev,
      );
      setPhotoFile(null);
      setPhotoCaption('');
      setPhotoItemCode('');
      setFeedback('Fotografía de verificación adjuntada al expediente.');
    } catch (cause: unknown) {
      setError(errorMessage(cause, 'No se pudo subir la fotografía de verificación.'));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleResolveLifting = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!request || !lifting) return;
    setError('');
    setFeedback('');

    for (const item of lifting.items) {
      const state = itemStates[item.itemCode];
      if (!state || (state.outcome !== 'CUMPLE' && state.outcome !== 'NO_CUMPLE')) {
        setError(`Selecciona si el ítem ${item.itemCode} cumple o no cumple.`);
        return;
      }
      if (!state.verificationNote.trim()) {
        setError(`Ingresa el sustento de verificación para el ítem ${item.itemCode}.`);
        return;
      }
    }

    setSubmittingResolve(true);
    try {
      const itemsPayload = lifting.items.map((item) => {
        const state = itemStates[item.itemCode];
        return {
          itemCode: item.itemCode,
          outcome: state.outcome as 'CUMPLE' | 'NO_CUMPLE',
          verificationNote: state.verificationNote.trim(),
          ...(state.evidenceSummary.trim()
            ? { evidenceSummary: state.evidenceSummary.trim() }
            : {}),
        };
      });
      await api.post(`/itse/${request.id}/lifting/resolve`, {
        ...(resolutionSummary.trim() ? { summary: resolutionSummary.trim() } : {}),
        items: itemsPayload,
      });
      await onSuccess(
        'Verificación de levantamiento registrada. Ahora puedes emitir o actualizar el informe técnico.',
      );
      onClose();
    } catch (cause: unknown) {
      setError(errorMessage(cause, 'No se pudo registrar la verificación del levantamiento.'));
    } finally {
      setSubmittingResolve(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      busy={busy}
      title={`Verificar levantamiento · ${request?.expedienteNumber ?? `Expediente #${requestId}`}`}
      subtitle={
        request
          ? `${request.title} · Evaluación de correcciones presentadas por el administrado (Art. 23)`
          : 'Cargando información del expediente...'
      }
      footer={
        <>
          <button
            type="button"
            className="ds-btn ds-btn-md ds-btn-secondary"
            onClick={onClose}
            disabled={busy}
          >
            Cerrar
          </button>
          {isStageSelectMode && lifting && (
            <button
              type="submit"
              form="verify-lifting-mode-form"
              className="ds-btn ds-btn-md ds-btn-primary"
              disabled={busy}
              aria-busy={submittingMode}
            >
              {submittingMode
                ? 'Guardando...'
                : selectedMode === 'DOCUMENTAL'
                  ? 'Iniciar verificación documental'
                  : 'Solicitar visita presencial'}
            </button>
          )}
          {isStageResolve && lifting && (
            <button
              type="submit"
              form="verify-lifting-resolve-form"
              className="ds-btn ds-btn-md ds-btn-primary"
              disabled={busy}
              aria-busy={submittingResolve}
            >
              {submittingResolve ? 'Registrando...' : 'Finalizar verificación'}
            </button>
          )}
        </>
      }
    >
      {loading && (
        <div className="ds-empty-state">
          <h3>Cargando expediente...</h3>
          <p>Obteniendo observaciones originales, descargos y evidencias adjuntas.</p>
        </div>
      )}

      {!loading && error && (
        <div className="ds-banner ds-banner-danger" role="alert">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
            <span>{error}</span>
            {!request && (
              <button
                type="button"
                className="ds-btn ds-btn-sm ds-btn-secondary"
                onClick={() => void loadRequest()}
              >
                Reintentar
              </button>
            )}
          </div>
        </div>
      )}

      {!loading && feedback && (
        <div className="ds-banner ds-banner-success" role="status">
          <span>{feedback}</span>
        </div>
      )}

      {!loading && request && !lifting && (
        <div className="ds-empty-state">
          <h3>Sin registro de levantamiento</h3>
          <p>Este expediente no cuenta con un levantamiento de observaciones activo.</p>
        </div>
      )}

      {!loading && request && lifting && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ds-space-200)' }}>
          <div
            style={{
              padding: 'var(--ds-space-150)',
              border: '1px solid var(--ds-border)',
              borderRadius: 'var(--ds-radius-md)',
              background: 'var(--ds-surface-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 'var(--ds-text-body-sm)' }}>
                Descargo del administrado
              </strong>
              <span className="tnum" style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtle)' }}>
                Plazo: {lifting.grantedBusinessDays} d.h. · Vence {formatShortDate(lifting.dueAt)}
                {lifting.respondedAt && ` · Enviado el ${formatShortDate(lifting.respondedAt)}`}
              </span>
            </div>
            <p style={{ fontSize: 'var(--ds-text-body-sm)', whiteSpace: 'pre-wrap' }}>
              {lifting.responseNote || 'Sin nota general registrada.'}
            </p>
            {liftingDocs.length > 0 && (
              <div style={{ marginTop: '4px' }}>
                <strong style={{ display: 'block', fontSize: 'var(--ds-text-label)', marginBottom: '6px' }}>
                  Documentos de sustento ({liftingDocs.length}):
                </strong>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {liftingDocs.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      className="ds-btn ds-btn-sm ds-btn-secondary"
                      disabled={downloadingDocId === doc.id}
                      onClick={() => void handleDownloadDocument(doc)}
                    >
                      {downloadingDocId === doc.id ? 'Descargando...' : doc.originalName}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {isStageSelectMode && (
            <form id="verify-lifting-mode-form" onSubmit={handleSelectMode}>
              <div
                style={{
                  border: '1px solid var(--ds-border)',
                  borderRadius: 'var(--ds-radius-md)',
                  padding: 'var(--ds-space-200)',
                  marginBottom: 'var(--ds-space-150)',
                }}
              >
                <strong style={{ display: 'block', fontSize: 'var(--ds-text-body-sm)', marginBottom: '8px' }}>
                  Observaciones y descargos recibidos ({lifting.items.length})
                </strong>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {lifting.items.map((item) => (
                    <div
                      key={item.id}
                      style={{
                        paddingBottom: '8px',
                        borderBottom: '1px solid var(--ds-border-subtle)',
                      }}
                    >
                      <div style={{ fontSize: 'var(--ds-text-body-sm)', fontWeight: 600 }}>
                        <span className="mono">[{item.itemCode}]</span> {item.itemLabel}
                      </div>
                      <p style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-danger)', marginTop: '2px' }}>
                        <strong>Original:</strong> {item.originalDetail}
                      </p>
                      <p style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text)', marginTop: '2px' }}>
                        <strong>Descargo:</strong> {item.applicantResponse || 'Ver nota general / documentos adjuntos'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="ds-field">
                <label htmlFor="verify-lifting-mode-select" className="ds-label">
                  Modalidad de comprobación <span className="ds-required" aria-hidden="true">*</span>
                </label>
                <select
                  id="verify-lifting-mode-select"
                  className="ds-select"
                  value={selectedMode}
                  disabled={busy}
                  onChange={(e) => setSelectedMode(e.target.value as LiftingVerificationMode)}
                >
                  <option value="DOCUMENTAL">
                    Comprobación documental (HU-026 · Verificar con evidencias enviadas)
                  </option>
                  <option value="PRESENCIAL">
                    Verificación presencial en sitio (HU-034 · Requiere programación de visita)
                  </option>
                </select>
                <span className="ds-helper">
                  {selectedMode === 'DOCUMENTAL'
                    ? 'Evalúa de inmediato cada observación en base a fotos, boletas o certificados cargados.'
                    : 'Solicitará al funcionario programar una visita de verificación de levantamiento.'}
                </span>
              </div>

              <div className="ds-field" style={{ marginBottom: 0 }}>
                <label htmlFor="verify-lifting-mode-notes" className="ds-label">
                  Nota de coordinación o criterio de modalidad (opcional)
                </label>
                <textarea
                  id="verify-lifting-mode-notes"
                  className="ds-textarea"
                  rows={2}
                  disabled={busy}
                  value={modeNotes}
                  onChange={(e) => setModeNotes(e.target.value)}
                  placeholder="Ej. Evidencia insuficiente para validar instalación eléctrica; se requiere inspección presencial."
                />
              </div>
            </form>
          )}

          {request.status === RequestStatus.EN_VERIFICACION && pendingVisit && (
            <div className="ds-banner ds-banner-info" role="status">
              <AlertCircleIcon size={16} className="ds-banner-icon" />
              <span>
                Elegiste <strong>verificación presencial</strong>. Para registrar el cumplimiento de los ítems, primero el funcionario debe agendar la visita de verificación de levantamiento.
              </span>
            </div>
          )}

          {isStageResolve && (
            <form id="verify-lifting-resolve-form" onSubmit={handleResolveLifting}>
              {lifting.verificationMode === 'PRESENCIAL' && (
                <div
                  style={{
                    padding: 'var(--ds-space-150)',
                    border: '1px solid var(--ds-border)',
                    borderRadius: 'var(--ds-radius-md)',
                    background: 'var(--ds-surface-subtle)',
                    marginBottom: 'var(--ds-space-200)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                    <strong style={{ fontSize: 'var(--ds-text-body-sm)' }}>
                      Visita presencial de verificación y fotografías
                    </strong>
                    {request.activeVisit && (
                      <span className="tnum" style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtle)' }}>
                        Programada: {formatShortDate(request.activeVisit.scheduledDate)} · {request.activeVisit.startTime}–{request.activeVisit.endTime}
                      </span>
                    )}
                  </div>

                  <div className="ds-field-grid">
                    <div className="ds-field" style={{ marginBottom: 0 }}>
                      <label htmlFor="verify-photo-item" className="ds-label">
                        Ítem vinculado (opcional)
                      </label>
                      <select
                        id="verify-photo-item"
                        className="ds-select"
                        value={photoItemCode}
                        disabled={busy}
                        onChange={(e) => setPhotoItemCode(e.target.value)}
                      >
                        <option value="">Panel general de verificación</option>
                        {lifting.items.map((item) => (
                          <option key={item.itemCode} value={item.itemCode}>
                            [{item.itemCode}] {item.itemLabel}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="ds-field" style={{ marginBottom: 0 }}>
                      <label htmlFor="verify-photo-caption" className="ds-label">
                        Descripción de fotografía
                      </label>
                      <input
                        id="verify-photo-caption"
                        type="text"
                        className="ds-input"
                        value={photoCaption}
                        disabled={busy}
                        onChange={(e) => setPhotoCaption(e.target.value)}
                        placeholder="Ej. Extintor recargado y señalización visible"
                      />
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '10px', flexWrap: 'wrap' }}>
                    <input
                      id="verify-photo-file"
                      aria-label="Seleccionar fotografía de verificación"
                      className="ds-input"
                      style={{ flex: '1 1 220px' }}
                      type="file"
                      accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                      disabled={busy}
                      onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
                    />
                    <button
                      type="button"
                      className="ds-btn ds-btn-md ds-btn-secondary"
                      disabled={busy || !photoFile}
                      onClick={() => void handleUploadVerificationPhoto()}
                    >
                      {uploadingPhoto ? 'Subiendo foto...' : 'Subir foto de verificación'}
                    </button>
                  </div>
                  {(request.inspectionPhotos?.length ?? 0) > 0 && (
                    <p style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtle)', marginTop: '8px' }}>
                      Fotografías en expediente: {request.inspectionPhotos!.length}
                    </p>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ds-space-150)', marginBottom: 'var(--ds-space-200)' }}>
                {lifting.items.map((item) => {
                  const state = itemStates[item.itemCode] ?? {
                    outcome: '',
                    verificationNote: '',
                    evidenceSummary: '',
                  };
                  const outcomeId = `verify-item-outcome-${item.itemCode}`;
                  const noteId = `verify-item-note-${item.itemCode}`;
                  const evidenceId = `verify-item-evidence-${item.itemCode}`;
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
                      <strong style={{ display: 'block', fontSize: 'var(--ds-text-body-sm)', marginBottom: '4px' }}>
                        <span className="mono">[{item.itemCode}]</span> {item.itemLabel}
                      </strong>
                      <p style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-danger)', marginBottom: '4px' }}>
                        <strong>Observación original:</strong> {item.originalDetail}
                      </p>
                      <p style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtle)', marginBottom: '10px' }}>
                        <strong>Descargo administrado:</strong> {item.applicantResponse || 'Ver nota general / documentos'}
                      </p>

                      <div className="ds-field-grid">
                        <div className="ds-field" style={{ marginBottom: 0 }}>
                          <label htmlFor={outcomeId} className="ds-label">
                            Resultado de comprobación <span className="ds-required" aria-hidden="true">*</span>
                          </label>
                          <select
                            id={outcomeId}
                            className="ds-select"
                            required
                            disabled={busy}
                            value={state.outcome}
                            onChange={(e) =>
                              setItemStates((prev) => ({
                                ...prev,
                                [item.itemCode]: {
                                  ...state,
                                  outcome: e.target.value as '' | 'CUMPLE' | 'NO_CUMPLE',
                                },
                              }))
                            }
                          >
                            <option value="">Selecciona evaluación</option>
                            <option value="CUMPLE">Cumple (subsanación verificada)</option>
                            <option value="NO_CUMPLE">No cumple (persiste incumplimiento)</option>
                          </select>
                        </div>

                        <div className="ds-field" style={{ marginBottom: 0 }}>
                          <label htmlFor={evidenceId} className="ds-label">
                            Referencia de evidencia revisada (opcional)
                          </label>
                          <input
                            id={evidenceId}
                            type="text"
                            className="ds-input"
                            disabled={busy}
                            value={state.evidenceSummary}
                            onChange={(e) =>
                              setItemStates((prev) => ({
                                ...prev,
                                [item.itemCode]: {
                                  ...state,
                                  evidenceSummary: e.target.value,
                                },
                              }))
                            }
                            placeholder="Ej. Foto #4 / Certificado N° 2026-08"
                          />
                        </div>
                      </div>

                      <div className="ds-field" style={{ marginTop: '10px', marginBottom: 0 }}>
                        <label htmlFor={noteId} className="ds-label">
                          Sustento técnico de la verificación <span className="ds-required" aria-hidden="true">*</span>
                        </label>
                        <textarea
                          id={noteId}
                          className="ds-textarea"
                          required
                          rows={2}
                          disabled={busy}
                          value={state.verificationNote}
                          onChange={(e) =>
                            setItemStates((prev) => ({
                              ...prev,
                              [item.itemCode]: {
                                ...state,
                                verificationNote: e.target.value,
                              },
                            }))
                          }
                          placeholder="Indica qué comprobaste documentalmente o en sitio para este punto..."
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="ds-field" style={{ marginBottom: 0 }}>
                <label htmlFor="verify-lifting-summary" className="ds-label">
                  Conclusión general de la verificación (opcional)
                </label>
                <textarea
                  id="verify-lifting-summary"
                  className="ds-textarea"
                  rows={2}
                  disabled={busy}
                  value={resolutionSummary}
                  onChange={(e) => setResolutionSummary(e.target.value)}
                  placeholder="Resume si el establecimiento levantó todas las observaciones o si subsisten incumplimientos..."
                />
              </div>
            </form>
          )}
        </div>
      )}
    </Modal>
  );
};
