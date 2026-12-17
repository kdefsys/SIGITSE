import React, { useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import { ACADEMIC_WATERMARK } from '../academic-notice';
import { procedureCodeOptions, SIMULATED_PAYMENT_NOTICE } from '../itse-options';
import type { ItseDocument, ItseRequest, Payment } from '../types';
import { RISK_LABELS } from '../utils/request-workflow';
import { AlertCircleIcon } from './ui/Icons';
import { Modal } from './ui/Modal';

interface Props {
  request: ItseRequest | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
}

export const CompleteSubmissionModal: React.FC<Props> = ({ request, isOpen, onClose, onSuccess }) => {
  const [payments, setPayments] = useState<Payment[]>(
    () => request?.payments ?? (request?.payment ? [request.payment] : []),
  );
  const [swornDocs, setSwornDocs] = useState<ItseDocument[]>(
    () => request?.documents?.filter((doc) => doc.documentType === 'DECLARACION_JURADA') ?? [],
  );
  const [swornFile, setSwornFile] = useState<File | null>(null);
  const [annullingId, setAnnullingId] = useState<number | null>(null);
  const [annulReason, setAnnulReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [submittedRequest, setSubmittedRequest] = useState<ItseRequest | null>(null);
  const [submitIdempotencyKey] = useState(() => crypto.randomUUID());

  if (!isOpen || !request) return null;

  const activePayment = payments.find((item) => (item.status ?? 'REGISTRADO') === 'REGISTRADO') ?? null;
  const annulledPayments = payments.filter((item) => item.status === 'ANULADO');
  const fee = procedureCodeOptions.find((item) => item.value === request.procedureCode);

  const simulatePayment = async () => {
    setBusy('pay');
    setError('');
    try {
      const response = await api.post<Payment>(
        `/itse/${request.id}/payment`,
        {},
        { headers: { 'Idempotency-Key': crypto.randomUUID() } },
      );
      setPayments((current) => [response.data, ...current]);
      await onSuccess();
    } catch (err: unknown) {
      setError(errorMessage(err, 'No se pudo simular el pago.'));
    } finally {
      setBusy(null);
    }
  };

  const confirmAnnul = async (paymentId: number) => {
    const reason = annulReason.trim();
    if (!reason) {
      setError('Indica el motivo de anulación del pago.');
      return;
    }
    setBusy('annul');
    setError('');
    try {
      const response = await api.post<Payment>(
        `/itse/${request.id}/payment/${paymentId}/annul`,
        { reason },
        { headers: { 'Idempotency-Key': crypto.randomUUID() } },
      );
      setPayments((current) => current.map((item) => (item.id === response.data.id ? response.data : item)));
      setAnnullingId(null);
      setAnnulReason('');
      await onSuccess();
    } catch (err: unknown) {
      setError(errorMessage(err, 'No se pudo anular el pago.'));
    } finally {
      setBusy(null);
    }
  };

  const downloadAnnex4 = async () => {
    setBusy('format');
    setError('');
    try {
      const { data } = await api.get<Blob>('/itse/formats/anexo-4/download', { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'anexo-4-declaracion-jurada.pdf';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('No se pudo descargar el formato oficial del Anexo 4.');
    } finally {
      setBusy(null);
    }
  };

  const uploadSwornDeclaration = async (fileToUpload: File) => {
    if (!fileToUpload.name.toLowerCase().endsWith('.pdf') || (fileToUpload.type && fileToUpload.type !== 'application/pdf')) {
      setError('La Declaración Jurada debe ser un archivo PDF.');
      return false;
    }
    if (fileToUpload.size > 10 * 1024 * 1024) {
      setError('El archivo PDF no debe superar los 10 MB.');
      return false;
    }
    const formData = new FormData();
    formData.append('file', fileToUpload);
    const response = await api.post<ItseDocument>(`/itse/${request.id}/sworn-declaration`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    setSwornDocs((current) => [response.data, ...current]);
    setSwornFile(null);
    return true;
  };

  const submitRequest = async () => {
    setBusy('submit');
    setError('');
    try {
      if (swornFile) {
        const uploaded = await uploadSwornDeclaration(swornFile);
        if (!uploaded) return;
      }
      const { data } = await api.post<ItseRequest>(
        `/itse/${request.id}/submit`,
        {},
        { headers: { 'Idempotency-Key': submitIdempotencyKey } },
      );
      setSubmittedRequest(data);
      await onSuccess();
    } catch (err: unknown) {
      setError(errorMessage(err, 'No se pudo presentar la solicitud.'));
    } finally {
      setBusy(null);
    }
  };

  const downloadCargo = async () => {
    const target = submittedRequest ?? request;
    setBusy('cargo');
    setError('');
    try {
      const { data } = await api.get<Blob>(`/itse/${target.id}/cargo/download`, { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `cargo-${target.expedienteNumber ?? target.id}.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err: unknown) {
      setError(errorMessage(err, 'No se pudo descargar el cargo de recepción en PDF.'));
    } finally {
      setBusy(null);
    }
  };

  const hasSwornDeclaration = swornDocs.length > 0 || swornFile !== null;
  const isBusy = busy !== null;

  if (submittedRequest) {
    const formatModalDate = (value: string | null | undefined, withTime = false) => {
      if (!value) return 'No registrado';
      return new Intl.DateTimeFormat('es-PE', {
        dateStyle: 'long',
        ...(withTime ? { timeStyle: 'short', timeZone: 'America/Lima' } : { timeZone: 'UTC' }),
      }).format(new Date(value.length === 10 ? `${value}T00:00:00.000Z` : value));
    };

    return (
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        size="md"
        busy={isBusy}
        title="Solicitud presentada formalmente"
        subtitle={`Expediente ${submittedRequest.expedienteNumber ?? `#${submittedRequest.id}`} · Solicitud #${submittedRequest.id}`}
        footer={
          <>
            <button type="button" className="ds-btn ds-btn-md ds-btn-secondary" onClick={onClose} disabled={isBusy}>
              Cerrar
            </button>
            <button
              type="button"
              className="ds-btn ds-btn-md ds-btn-primary"
              disabled={isBusy}
              aria-busy={busy === 'cargo'}
              onClick={() => void downloadCargo()}
            >
              {busy === 'cargo' ? 'Descargando PDF...' : 'Descargar cargo de recepción (PDF)'}
            </button>
          </>
        }
      >
        <div className="ds-banner ds-banner-success" role="status">
          <div>
            <strong>Recepción registrada</strong>
            <p style={{ marginTop: '4px', fontSize: 'var(--ds-text-body-sm)' }}>
              Tu solicitud quedó formalmente presentada bajo el número de expediente{' '}
              <span className="mono" style={{ fontWeight: 700 }}>
                {submittedRequest.expedienteNumber ?? `#${submittedRequest.id}`}
              </span>
              .
            </p>
          </div>
        </div>

        {error && (
          <div className="ds-banner ds-banner-danger" role="alert">
            <AlertCircleIcon size={16} className="ds-banner-icon" />
            <span>{error}</span>
          </div>
        )}

        <dl className="ds-kv-grid" style={{ marginBottom: 'var(--ds-space-200)' }}>
          <div>
            <dt>N.° de expediente</dt>
            <dd className="mono">{submittedRequest.expedienteNumber ?? `#${submittedRequest.id}`}</dd>
          </div>
          <div>
            <dt>Fecha y hora de recepción</dt>
            <dd>{formatModalDate(submittedRequest.submittedAt ?? submittedRequest.startedAt, true)}</dd>
          </div>
          <div>
            <dt>Vencimiento del trámite (9 días hábiles)</dt>
            <dd>{formatModalDate(submittedRequest.dueAt)}</dd>
          </div>
          <div>
            <dt>Procedimiento</dt>
            <dd className="mono">{fee ? `${fee.displayCode} · S/ ${fee.amount.toFixed(2)}` : 'Registrado'}</dd>
          </div>
        </dl>

        <p style={{ color: 'var(--ds-text-subtlest)', fontSize: 'var(--ds-text-label)' }}>{ACADEMIC_WATERMARK}</p>
      </Modal>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      busy={isBusy}
      title={`Pagar tasa y presentar solicitud #${request.id}`}
      subtitle={`${request.riskLevel ? RISK_LABELS[request.riskLevel] : 'Riesgo sin clasificar'}${fee ? ` · ${fee.displayCode} · Tasa oficial S/ ${fee.amount.toFixed(2)}` : ''}`}
      footer={
        <>
          <button type="button" className="ds-btn ds-btn-md ds-btn-secondary" onClick={onClose} disabled={isBusy}>
            Cerrar
          </button>
          <button
            type="button"
            className="ds-btn ds-btn-md ds-btn-primary"
            disabled={isBusy || !activePayment || !hasSwornDeclaration}
            aria-busy={busy === 'submit'}
            onClick={() => void submitRequest()}
          >
            {busy === 'submit' ? 'Presentando...' : 'Presentar solicitud'}
          </button>
        </>
      }
    >
      {request.riskCriterion && (
        <div className="ds-banner ds-banner-info">
          <span>
            <strong>Sustento (Anexo 3):</strong> {request.riskCriterion}
          </span>
        </div>
      )}

      {error && (
        <div className="ds-banner ds-banner-danger" role="alert">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>{error}</span>
        </div>
      )}

      <section
        style={{
          marginBottom: 'var(--ds-space-200)',
          padding: 'var(--ds-space-200)',
          border: '1px solid var(--ds-border)',
          borderRadius: 'var(--ds-radius-md)',
          background: 'var(--ds-surface-subtle)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
          <h4 style={{ fontSize: 'var(--ds-text-heading-xs)', fontWeight: 600, color: 'var(--ds-text)' }}>
            1. Pago simulado por derecho de trámite
          </h4>
          <span className={`ds-lozenge ${activePayment ? 'ds-lozenge-success' : 'ds-lozenge-warning'}`}>
            {activePayment ? 'Completado' : 'Pendiente'}
          </span>
        </div>
        <p style={{ color: 'var(--ds-text-success)', fontSize: 'var(--ds-text-body-sm)', fontWeight: 600, marginBottom: '10px' }}>
          {SIMULATED_PAYMENT_NOTICE}
        </p>

        {activePayment ? (
          <div style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text)' }}>
            <p>
              <strong>Pago registrado:</strong>{' '}
              <span className="mono">{activePayment.receiptNumber}</span> · S/ {activePayment.amount.toFixed(2)} ·{' '}
              {new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'UTC' }).format(
                new Date(activePayment.paymentDate),
              )}
            </p>
            {annullingId === activePayment.id ? (
              <div style={{ marginTop: '12px' }}>
                <div className="ds-field" style={{ marginBottom: '8px' }}>
                  <label htmlFor="complete-annul-reason" className="ds-label">
                    Motivo de anulación
                  </label>
                  <input
                    id="complete-annul-reason"
                    className="ds-input"
                    value={annulReason}
                    onChange={(event) => setAnnulReason(event.target.value)}
                    placeholder="Indica por qué anulas este pago simulado"
                  />
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="ds-btn ds-btn-sm ds-btn-secondary"
                    onClick={() => {
                      setAnnullingId(null);
                      setAnnulReason('');
                    }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="ds-btn ds-btn-sm ds-btn-danger"
                    disabled={isBusy}
                    onClick={() => void confirmAnnul(activePayment.id)}
                  >
                    {busy === 'annul' ? 'Anulando...' : 'Confirmar anulación'}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="ds-btn ds-btn-sm ds-btn-secondary"
                style={{ marginTop: '10px' }}
                onClick={() => setAnnullingId(activePayment.id)}
              >
                Anular pago
              </button>
            )}
          </div>
        ) : (
          <div>
            <p style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtle)', marginBottom: '10px' }}>
              El sistema generará automáticamente el número de operación simulada y la fecha de hoy.
            </p>
            <button
              type="button"
              className="ds-btn ds-btn-md ds-btn-primary"
              disabled={isBusy || !fee}
              onClick={() => void simulatePayment()}
            >
              {busy === 'pay' ? 'Simulando pago...' : `Simular pago (S/ ${fee ? fee.amount.toFixed(2) : '0.00'})`}
            </button>
          </div>
        )}

        {annulledPayments.length > 0 && (
          <ul style={{ margin: '10px 0 0', paddingLeft: '1.15rem', fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtlest)' }}>
            {annulledPayments.map((item) => (
              <li key={item.id}>
                <span className="mono">{item.receiptNumber}</span> · S/ {item.amount.toFixed(2)} — Anulado: {item.annulmentReason}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        style={{
          marginBottom: 'var(--ds-space-200)',
          padding: 'var(--ds-space-200)',
          border: '1px solid var(--ds-border)',
          borderRadius: 'var(--ds-radius-md)',
          background: 'var(--ds-surface-subtle)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
          <h4 style={{ fontSize: 'var(--ds-text-heading-xs)', fontWeight: 600, color: 'var(--ds-text)' }}>
            2. Declaración Jurada (Anexo 4 · PDF)
          </h4>
          <span className={`ds-lozenge ${hasSwornDeclaration ? 'ds-lozenge-success' : 'ds-lozenge-warning'}`}>
            {hasSwornDeclaration ? 'Completado' : 'Pendiente'}
          </span>
        </div>

        <div style={{ marginBottom: '12px' }}>
          <button
            type="button"
            className="ds-btn ds-btn-sm ds-btn-secondary"
            disabled={isBusy}
            onClick={() => void downloadAnnex4()}
          >
            {busy === 'format' ? 'Descargando...' : 'Descargar formato oficial (Anexo 4 · PDF)'}
          </button>
        </div>

        {swornDocs.length > 0 && (
          <p style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-success)', marginBottom: '8px' }}>
            Adjunta: <strong>{swornDocs[0].originalName}</strong> ({(swornDocs[0].size / 1024).toFixed(1)} KB)
          </p>
        )}

        <div className="ds-field" style={{ marginBottom: 0 }}>
          <label htmlFor="complete-sworn-file" className="ds-label">
            {swornDocs.length > 0 ? 'Reemplazar o adjuntar otro PDF (opcional)' : 'Adjuntar Declaración Jurada firmada (PDF)'}
          </label>
          <input
            id="complete-sworn-file"
            className="ds-input"
            style={{ paddingTop: '7px', paddingBottom: '7px' }}
            type="file"
            accept=".pdf,application/pdf"
            onChange={(event) => {
              setSwornFile(event.target.files?.[0] ?? null);
              setError('');
            }}
          />
        </div>
      </section>

      {(!activePayment || !hasSwornDeclaration) && (
        <div className="ds-banner ds-banner-warning" role="status">
          <div>
            <strong>Requisitos pendientes para presentar:</strong>
            <ul style={{ margin: '4px 0 0', paddingLeft: '1.15rem' }}>
              {!activePayment && <li>Falta simular el pago de la tasa oficial.</li>}
              {!hasSwornDeclaration && <li>Falta adjuntar la Declaración Jurada firmada (Anexo 4 · PDF).</li>}
            </ul>
          </div>
        </div>
      )}

      <p style={{ color: 'var(--ds-text-subtlest)', fontSize: 'var(--ds-text-label)' }}>{ACADEMIC_WATERMARK}</p>
    </Modal>
  );
};
