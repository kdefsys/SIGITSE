import React, { useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import { establishmentFunctionOptions } from '../itse-options';
import { riskCriterionOptions } from '../risk-declaration-options';
import type { ItseRequest, RiskLevel } from '../types';

interface Props {
  request: ItseRequest | null;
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

const riskLabel: Record<RiskLevel, string> = {
  BAJO: 'Bajo',
  MEDIO: 'Medio',
  ALTO: 'Alto',
  MUY_ALTO: 'Muy Alto',
};

const criterionLabelByCode = new Map<string, string>(
  riskCriterionOptions.flatMap((group) => group.criteria.map(([code, text]) => [code, text] as const)),
);

export const ClassifyRiskModal: React.FC<Props> = ({ request, isOpen, onClose, onSuccess }) => {
  const assessment = request?.riskAssessment ?? null;
  const [riskLevel, setRiskLevel] = useState<RiskLevel>(assessment?.suggestedRiskLevel ?? 'MEDIO');
  const [criterion, setCriterion] = useState(assessment?.suggestedCriterion ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen || !request) return null;

  const declaration = request.establishmentRiskDeclaration;
  const selectedFunctionLabels = request.establishmentFunctions.map(
    (fn) => establishmentFunctionOptions.find((option) => option.value === fn)?.label ?? fn,
  );
  const appliedCriteria = Object.entries(declaration?.criteria ?? {})
    .filter(([, answer]) => answer === 'APLICA')
    .map(([code]) => ({ code, label: criterionLabelByCode.get(code) ?? '' }));

  const formatBooleanFactor = (value: boolean | null | undefined) => {
    if (value === true) return 'Sí';
    if (value === false) return 'No';
    return 'Sin especificar';
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      await api.patch(`/itse/${request.id}/classify-risk`, { riskLevel, criterion });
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
      <div
        className="card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="classify-risk-title"
        style={{ width: '560px', maxWidth: 'calc(100vw - 2rem)', maxHeight: '90vh', overflowY: 'auto', background: '#fff' }}
      >
        <h3 id="classify-risk-title" style={{ marginBottom: '0.4rem' }}>
          Clasificar nivel de riesgo (Anexo 3) · Expediente #{request.id}
        </h3>
        <p style={{ color: '#475569', fontSize: '0.85rem', marginBottom: '0.9rem' }}>
          {request.title} · Revisa lo declarado en el Anexo 2 y confirma o ajusta el resultado calculado según la Matriz de Riesgos.
        </p>

        <section style={summaryBoxStyle}>
          <h4 style={{ fontSize: '0.88rem', marginBottom: '0.45rem', color: '#0f172a' }}>
            Resumen declarado en el Anexo 2
          </h4>
          <p style={{ fontSize: '0.82rem', color: '#334155', marginBottom: '0.4rem' }}>
            <strong>Funciones:</strong>{' '}
            {selectedFunctionLabels.length > 0 ? selectedFunctionLabels.join(', ') : 'Sin registrar'}
          </p>
          {appliedCriteria.length > 0 ? (
            <div style={{ fontSize: '0.82rem', color: '#334155', marginBottom: '0.4rem' }}>
              <strong>Características que aplican:</strong>
              <ul style={{ margin: '0.3rem 0 0', paddingLeft: '1.1rem' }}>
                {appliedCriteria.map((item) => (
                  <li key={item.code} style={{ marginBottom: '0.2rem' }}>
                    <strong>{item.code}</strong> {item.label}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p style={{ fontSize: '0.82rem', color: '#64748b', marginBottom: '0.4rem' }}>
              <strong>Características que aplican:</strong> Ninguna marcada como «Aplica».
            </p>
          )}
          <p style={{ fontSize: '0.82rem', color: '#334155' }}>
            <strong>Factores adicionales:</strong> Tanque de GLP/combustible:{' '}
            <strong>{formatBooleanFactor(declaration?.additionalFactors.glpOrFuel)}</strong> · Caldero:{' '}
            <strong>{formatBooleanFactor(declaration?.additionalFactors.boiler)}</strong>
          </p>
        </section>

        {assessment ? (
          <section style={matrixBoxStyle}>
            <h4 style={{ fontSize: '0.88rem', marginBottom: '0.4rem', color: '#0f172a' }}>
              Cálculo automático de Matriz de Riesgos (Anexo 3)
            </h4>
            <p style={{ fontSize: '0.83rem', color: '#1e293b' }}>
              Riesgo de Incendio: <strong>{riskLabel[assessment.fireRisk]}</strong> · Riesgo de Colapso:{' '}
              <strong>{riskLabel[assessment.collapseRisk]}</strong> · Nivel sugerido:{' '}
              <strong>{riskLabel[assessment.suggestedRiskLevel]}</strong>
            </p>
          </section>
        ) : (
          <section style={warningBoxStyle}>
            <p style={{ fontSize: '0.83rem', color: '#92400e' }}>
              El solicitante no marcó criterios aplicables ni factores adicionales en el Anexo 2. Evalúa el expediente manualmente antes de registrar la clasificación.
            </p>
          </section>
        )}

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
              placeholder="Ej: Comercio 7.1 hasta 3 pisos y 750 m², sin GLP/caldero -> Riesgo Medio."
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
const summaryBoxStyle: React.CSSProperties = {
  marginBottom: '0.85rem', padding: '0.75rem', border: '1px solid #e2e8f0', borderRadius: '6px', background: '#f8fafc',
};
const matrixBoxStyle: React.CSSProperties = {
  marginBottom: '0.9rem', padding: '0.75rem', border: '1px solid #bae6fd', borderRadius: '6px', background: '#f0f9ff',
};
const warningBoxStyle: React.CSSProperties = {
  marginBottom: '0.9rem', padding: '0.75rem', border: '1px solid #fde68a', borderRadius: '6px', background: '#fffbeb',
};
const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem' };
const inputStyle: React.CSSProperties = { width: '100%', padding: '0.6rem', borderRadius: '6px', border: '1px solid #cbd5e1' };
const secondaryStyle: React.CSSProperties = { padding: '0.6rem 1rem', background: '#e2e8f0', border: 'none', borderRadius: '6px', cursor: 'pointer' };
