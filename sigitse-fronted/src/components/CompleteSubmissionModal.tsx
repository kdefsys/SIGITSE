import React, { useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import { ACADEMIC_WATERMARK } from '../academic-notice';
import { procedureCodeOptions, SIMULATED_PAYMENT_NOTICE } from '../itse-options';
import type { ItseDocument, ItseRequest, Payment } from '../types';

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
      await api.post(`/itse/${request.id}/submit`);
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(errorMessage(err, 'No se pudo presentar la solicitud.'));
    } finally {
      setBusy(null);
    }
  };

  const hasSwornDeclaration = swornDocs.length > 0 || swornFile !== null;

  return (
    <div style={overlayStyle}>
      <div className="card" role="dialog" aria-modal="true" style={{ width: '520px', maxWidth: 'calc(100vw - 2rem)', maxHeight: '90vh', overflowY: 'auto', background: '#fff' }}>
        <h3 style={{ marginBottom: '0.4rem' }}>Pagar tasa y presentar solicitud #{request.id}</h3>
        <p style={{ color: '#475569', fontSize: '0.88rem', marginBottom: '0.9rem' }}>
          Riesgo clasificado: <strong>{request.riskLevel ?? 'No clasificado'}</strong>
          {fee ? ` · ${fee.displayCode} · Tasa oficial S/ ${fee.amount.toFixed(2)}` : ''}
        </p>
        {request.riskCriterion && (
          <p style={{ background: '#f1f5f9', padding: '0.65rem', borderRadius: '6px', fontSize: '0.84rem', marginBottom: '1rem' }}>
            <strong>Sustento (Anexo 3):</strong> {request.riskCriterion}
          </p>
        )}
        {error && <p role="alert" style={{ color: '#b91c1c', fontSize: '0.85rem', marginBottom: '0.8rem' }}>{error}</p>}

        <section style={boxStyle}>
          <h4 style={{ marginBottom: '0.35rem' }}>1. Pago simulado por derecho de trámite</h4>
          <p style={{ color: '#0f766e', fontSize: '0.84rem', fontWeight: 600, marginBottom: '0.6rem' }}>
            {SIMULATED_PAYMENT_NOTICE}
          </p>
          {activePayment ? (
            <div style={{ fontSize: '0.88rem' }}>
              <p>
                <strong>Pago registrado:</strong> <strong>{activePayment.receiptNumber}</strong> · S/ {activePayment.amount.toFixed(2)} · {new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(activePayment.paymentDate))}
              </p>
              {annullingId === activePayment.id ? (
                <div style={{ marginTop: '0.6rem' }}>
                  <label htmlFor="complete-annul-reason" style={labelStyle}>Motivo de anulación</label>
                  <input
                    id="complete-annul-reason"
                    value={annulReason}
                    onChange={(event) => setAnnulReason(event.target.value)}
                    placeholder="Indica por qué anulas este pago simulado"
                    style={inputStyle}
                  />
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                    <button type="button" onClick={() => { setAnnullingId(null); setAnnulReason(''); }} style={secondaryStyle}>Cancelar</button>
                    <button type="button" disabled={busy !== null} onClick={() => void confirmAnnul(activePayment.id)} style={{ ...secondaryStyle, background: '#fee2e2', color: '#991b1b' }}>
                      {busy === 'annul' ? 'Anulando...' : 'Confirmar anulación'}
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setAnnullingId(activePayment.id)} style={{ ...secondaryStyle, marginTop: '0.5rem' }}>
                  Anular pago
                </button>
              )}
            </div>
          ) : (
            <div>
              <p style={{ fontSize: '0.84rem', color: '#475569', marginBottom: '0.6rem' }}>
                El sistema generará automáticamente el número de operación simulada y la fecha de hoy.
              </p>
              <button type="button" className="btn-primary" disabled={busy !== null || !fee} onClick={() => void simulatePayment()}>
                {busy === 'pay' ? 'Simulando pago...' : `Simular pago (S/ ${fee ? fee.amount.toFixed(2) : '0.00'})`}
              </button>
            </div>
          )}
          {annulledPayments.length > 0 && (
            <ul style={{ margin: '0.6rem 0 0', paddingLeft: '1.1rem', fontSize: '0.8rem', color: '#64748b' }}>
              {annulledPayments.map((item) => (
                <li key={item.id}>{item.receiptNumber} · S/ {item.amount.toFixed(2)} — Anulado: {item.annulmentReason}</li>
              ))}
            </ul>
          )}
        </section>

        <section style={boxStyle}>
          <h4 style={{ marginBottom: '0.35rem' }}>2. Declaración Jurada (Anexo 4 · PDF)</h4>
          <div style={{ marginBottom: '0.6rem' }}>
            <button type="button" disabled={busy !== null} onClick={() => void downloadAnnex4()} style={secondaryStyle}>
              {busy === 'format' ? 'Descargando...' : 'Descargar formato oficial (Anexo 4 · PDF)'}
            </button>
          </div>
          {swornDocs.length > 0 && (
            <p style={{ fontSize: '0.84rem', color: '#0f766e', marginBottom: '0.5rem' }}>
              Adjunta: <strong>{swornDocs[0].originalName}</strong> ({(swornDocs[0].size / 1024).toFixed(1)} KB)
            </p>
          )}
          <label htmlFor="complete-sworn-file" style={labelStyle}>
            {swornDocs.length > 0 ? 'Reemplazar o adjuntar otro PDF (opcional)' : 'Adjuntar Declaración Jurada firmada (PDF)'}
          </label>
          <input
            id="complete-sworn-file"
            type="file"
            accept=".pdf,application/pdf"
            onChange={(event) => {
              setSwornFile(event.target.files?.[0] ?? null);
              setError('');
            }}
            style={inputStyle}
          />
        </section>

        <p style={{ color: '#64748b', fontSize: '0.78rem', marginBottom: '0.85rem' }}>{ACADEMIC_WATERMARK}</p>
        {(!activePayment || !hasSwornDeclaration) && (
          <div role="status" style={{ marginBottom: '0.9rem', padding: '0.7rem 0.85rem', borderRadius: '6px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.83rem' }}>
            <strong>Requisitos pendientes para presentar:</strong>
            <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.15rem' }}>
              {!activePayment && <li>Falta simular el pago de la tasa oficial.</li>}
              {!hasSwornDeclaration && <li>Falta adjuntar la Declaración Jurada firmada (Anexo 4 · PDF).</li>}
            </ul>
          </div>
        )}
        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button type="button" onClick={onClose} style={secondaryStyle}>Cerrar</button>
          <button
            type="button"
            className="btn-primary"
            disabled={busy !== null || !activePayment || !hasSwornDeclaration}
            onClick={() => void submitRequest()}
          >
            {busy === 'submit' ? 'Presentando...' : 'Presentar solicitud'}
          </button>
        </div>
      </div>
    </div>
  );
};

const overlayStyle: React.CSSProperties = {
  position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
};
const boxStyle: React.CSSProperties = {
  marginBottom: '1rem', padding: '0.85rem', border: '1px solid #e2e8f0', borderRadius: '8px', background: '#f8fafc',
};
const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' };
const inputStyle: React.CSSProperties = { width: '100%', padding: '0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1' };
const secondaryStyle: React.CSSProperties = { padding: '0.55rem 0.9rem', background: '#e2e8f0', border: 'none', borderRadius: '6px', cursor: 'pointer' };
