import React, { useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';

interface Props {
  requestId: number | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const InspectionResultModal: React.FC<Props> = ({ requestId, isOpen, onClose, onSuccess }) => {
  const [result, setResult] = useState<'CONFORME' | 'CON_OBSERVACIONES'>('CONFORME');
  const [observation, setObservation] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen || !requestId) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      await api.patch(`/itse/${requestId}/inspection-result`, { result, observation });
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(errorMessage(err, 'No se pudo registrar el resultado.'));
    } finally {
      setLoading(false);
    }
  };

  return <div style={overlayStyle}>
    <div className="card" style={{ width: '420px', background: '#fff' }}>
      <h3>Registrar resultado de inspección</h3>
      {error && <p role="alert" style={{ color: '#b91c1c' }}>{error}</p>}
      <form onSubmit={submit}>
        <label style={labelStyle}>Resultado</label>
        <select value={result} onChange={(event) => setResult(event.target.value as typeof result)} style={inputStyle}>
          <option value="CONFORME">Conforme</option>
          <option value="CON_OBSERVACIONES">Con observaciones</option>
        </select>
        <label style={{ ...labelStyle, marginTop: '1rem' }}>Comentario técnico</label>
        <textarea required rows={4} value={observation} onChange={(event) => setObservation(event.target.value)}
          placeholder="Describe el resultado de la inspección." style={{ ...inputStyle, fontFamily: 'inherit' }} />
        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', marginTop: '1rem' }}>
          <button type="button" onClick={onClose} style={secondaryStyle}>Cancelar</button>
          <button type="submit" disabled={loading} className="btn-primary">{loading ? 'Guardando...' : 'Registrar resultado'}</button>
        </div>
      </form>
    </div>
  </div>;
};

const overlayStyle: React.CSSProperties = { position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 };
const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem' };
const inputStyle: React.CSSProperties = { width: '100%', padding: '0.6rem', borderRadius: '6px', border: '1px solid #cbd5e1' };
const secondaryStyle: React.CSSProperties = { padding: '0.6rem 1rem', background: '#e2e8f0', border: 'none', borderRadius: '6px', cursor: 'pointer' };
