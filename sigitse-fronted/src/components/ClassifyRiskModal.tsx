import React, { useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import type { RiskLevel } from '../types';

interface Props {
  requestId: number | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
}

const riskOptions: ReadonlyArray<{ value: RiskLevel; label: string; detail: string }> = [
  {
    value: 'BAJO',
    label: 'Riesgo Bajo (SIG-ITSE-B · S/ 104.70)',
    detail: 'Habilita ITSE posterior al inicio de actividades.',
  },
  {
    value: 'MEDIO',
    label: 'Riesgo Medio (SIG-ITSE-M · S/ 125.30)',
    detail: 'Habilita ITSE posterior al inicio de actividades.',
  },
  {
    value: 'ALTO',
    label: 'Riesgo Alto (cierre motivado)',
    detail: 'No corresponde ITSE posterior; concluye para tramitar ITSE previa.',
  },
  {
    value: 'MUY_ALTO',
    label: 'Riesgo Muy Alto (cierre motivado)',
    detail: 'No corresponde ITSE posterior; concluye para tramitar ITSE previa.',
  },
];

export const ClassifyRiskModal: React.FC<Props> = ({ requestId, isOpen, onClose, onSuccess }) => {
  const [riskLevel, setRiskLevel] = useState<RiskLevel>('BAJO');
  const [criterion, setCriterion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen || !requestId) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      await api.patch(`/itse/${requestId}/classify-risk`, { riskLevel, criterion });
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(errorMessage(err, 'No se pudo registrar la clasificación del riesgo.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={overlayStyle}>
      <div className="card" role="dialog" aria-modal="true" style={{ width: '460px', maxWidth: 'calc(100vw - 2rem)', background: '#fff' }}>
        <h3 style={{ marginBottom: '0.5rem' }}>Clasificar nivel de riesgo (Anexo 3)</h3>
        <p style={{ color: '#64748b', fontSize: '0.85rem', marginBottom: '1rem' }}>
          Revisa la declaración del Anexo 2 en “Ver detalle” y aplica la Matriz de Riesgos para el expediente #{requestId}.
        </p>
        {error && <p role="alert" style={{ color: '#b91c1c', fontSize: '0.85rem', marginBottom: '0.75rem' }}>{error}</p>}
        <form onSubmit={submit}>
          <div style={{ marginBottom: '1rem' }}>
            <label htmlFor="classify-risk-level" style={labelStyle}>Nivel de riesgo resultante</label>
            <select
              id="classify-risk-level"
              value={riskLevel}
              onChange={(event) => setRiskLevel(event.target.value as RiskLevel)}
              style={inputStyle}
            >
              {riskOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
            <p style={{ color: '#475569', fontSize: '0.82rem', marginTop: '0.35rem' }}>
              {riskOptions.find((item) => item.value === riskLevel)?.detail}
            </p>
          </div>
          <div style={{ marginBottom: '1.25rem' }}>
            <label htmlFor="classify-risk-criterion" style={labelStyle}>Criterio de la Matriz de Riesgos / Sustento</label>
            <textarea
              id="classify-risk-criterion"
              required
              rows={4}
              value={criterion}
              onChange={(event) => setCriterion(event.target.value)}
              placeholder="Ej: Comercio 7.1 hasta 3 pisos y 120 m², sin GLP/caldero -> Riesgo Bajo."
              style={{ ...inputStyle, fontFamily: 'inherit' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
            <button type="button" onClick={onClose} style={secondaryStyle}>Cancelar</button>
            <button type="submit" disabled={loading} className="btn-primary">
              {loading ? 'Guardando...' : 'Registrar clasificación'}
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
const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem' };
const inputStyle: React.CSSProperties = { width: '100%', padding: '0.6rem', borderRadius: '6px', border: '1px solid #cbd5e1' };
const secondaryStyle: React.CSSProperties = { padding: '0.6rem 1rem', background: '#e2e8f0', border: 'none', borderRadius: '6px', cursor: 'pointer' };
