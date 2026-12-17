import React, { useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import { establishmentFunctionOptions } from '../itse-options';
import { riskCriterionOptions } from '../risk-declaration-options';
import type { ItseRequest, RiskLevel } from '../types';
import { AlertCircleIcon } from './ui/Icons';
import { Modal } from './ui/Modal';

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
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      busy={loading}
      title={`Clasificar nivel de riesgo (Anexo 3) · #${request.id}`}
      subtitle={`${request.title} · Revisa lo declarado en el Anexo 2 y confirma o ajusta el resultado según la Matriz de Riesgos.`}
      footer={
        <>
          <button type="button" className="ds-btn ds-btn-md ds-btn-secondary" onClick={onClose} disabled={loading}>
            Cancelar
          </button>
          <button
            type="submit"
            form="classify-risk-form"
            className="ds-btn ds-btn-md ds-btn-primary"
            disabled={loading}
            aria-busy={loading}
          >
            {loading ? 'Guardando...' : 'Registrar clasificación'}
          </button>
        </>
      }
    >
      <section
        style={{
          marginBottom: 'var(--ds-space-200)',
          padding: 'var(--ds-space-150)',
          border: '1px solid var(--ds-border)',
          borderRadius: 'var(--ds-radius-md)',
          background: 'var(--ds-surface-subtle)',
        }}
      >
        <h4 style={{ fontSize: 'var(--ds-text-heading-xs)', fontWeight: 600, marginBottom: '6px', color: 'var(--ds-text)' }}>
          Resumen declarado en el Anexo 2
        </h4>
        <p style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtle)', marginBottom: '6px' }}>
          <strong style={{ color: 'var(--ds-text)' }}>Funciones:</strong>{' '}
          {selectedFunctionLabels.length > 0 ? selectedFunctionLabels.join(', ') : 'Sin registrar'}
        </p>
        {appliedCriteria.length > 0 ? (
          <div style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtle)', marginBottom: '6px' }}>
            <strong style={{ color: 'var(--ds-text)' }}>Características que aplican:</strong>
            <ul style={{ margin: '4px 0 0', paddingLeft: '1.15rem' }}>
              {appliedCriteria.map((item) => (
                <li key={item.code} style={{ marginBottom: '2px' }}>
                  <strong className="mono">{item.code}</strong> {item.label}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtlest)', marginBottom: '6px' }}>
            <strong style={{ color: 'var(--ds-text)' }}>Características que aplican:</strong> Ninguna marcada como «Aplica».
          </p>
        )}
        <p style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtle)' }}>
          <strong style={{ color: 'var(--ds-text)' }}>Factores adicionales:</strong> Tanque de GLP/combustible:{' '}
          <strong style={{ color: 'var(--ds-text)' }}>{formatBooleanFactor(declaration?.additionalFactors.glpOrFuel)}</strong> · Caldero:{' '}
          <strong style={{ color: 'var(--ds-text)' }}>{formatBooleanFactor(declaration?.additionalFactors.boiler)}</strong>
        </p>
      </section>

      {assessment ? (
        <div className="ds-banner ds-banner-info">
          <div>
            <strong style={{ display: 'block', marginBottom: '2px' }}>
              Cálculo automático de Matriz de Riesgos (Anexo 3)
            </strong>
            <span>
              Riesgo de Incendio: <strong>{riskLabel[assessment.fireRisk]}</strong> · Riesgo de Colapso:{' '}
              <strong>{riskLabel[assessment.collapseRisk]}</strong> · Nivel sugerido:{' '}
              <strong>{riskLabel[assessment.suggestedRiskLevel]}</strong>
            </span>
          </div>
        </div>
      ) : (
        <div className="ds-banner ds-banner-warning">
          <span>
            El solicitante no marcó criterios aplicables ni factores adicionales en el Anexo 2. Evalúa el expediente
            manualmente antes de registrar la clasificación.
          </span>
        </div>
      )}

      {error && (
        <div className="ds-banner ds-banner-danger" role="alert">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>{error}</span>
        </div>
      )}

      <form id="classify-risk-form" onSubmit={submit}>
        <div className="ds-field">
          <label htmlFor="classify-risk-level" className="ds-label">
            Nivel de riesgo resultante <span className="ds-required" aria-hidden="true">*</span>
          </label>
          <select
            id="classify-risk-level"
            className="ds-select"
            value={riskLevel}
            onChange={(event) => setRiskLevel(event.target.value as RiskLevel)}
          >
            {riskOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <span className="ds-helper">{riskOptions.find((item) => item.value === riskLevel)?.detail}</span>
        </div>

        <div className="ds-field" style={{ marginBottom: 0 }}>
          <label htmlFor="classify-risk-criterion" className="ds-label">
            Criterio de la Matriz de Riesgos / Sustento <span className="ds-required" aria-hidden="true">*</span>
          </label>
          <textarea
            id="classify-risk-criterion"
            className="ds-textarea"
            required
            rows={4}
            value={criterion}
            onChange={(event) => setCriterion(event.target.value)}
            placeholder="Ej: Comercio 7.1 hasta 3 pisos y 750 m², sin GLP/caldero -> Riesgo Medio."
          />
        </div>
      </form>
    </Modal>
  );
};
