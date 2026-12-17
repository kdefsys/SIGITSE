import React, { useEffect, useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import type { InspectorOption } from '../types';
import { AlertCircleIcon } from './ui/Icons';
import { Modal } from './ui/Modal';

interface Props {
  requestId: number | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (notice?: string) => void | Promise<void>;
}

export const AssignInspectorModal: React.FC<Props> = ({ requestId, isOpen, onClose, onSuccess }) => {
  const [inspectorId, setInspectorId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [inspectors, setInspectors] = useState<InspectorOption[]>([]);
  const [loadingInspectors, setLoadingInspectors] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const load = async () => {
      setLoadingInspectors(true);
      setError('');
      setInspectorId('');
      try {
        const response = await api.get<InspectorOption[]>('/itse/inspectors');
        if (active) {
          setInspectors(response.data);
          if (response.data.length > 0) {
            setInspectorId(String(response.data[0].id));
          }
        }
      } catch (err: unknown) {
        if (active) setError(errorMessage(err, 'No se pudieron cargar los inspectores.'));
      } finally {
        if (active) setLoadingInspectors(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen || !requestId) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      await api.patch(`/itse/${requestId}/assign-inspector`, {
        inspectorId: Number.parseInt(inspectorId, 10),
      });

      const chosen = inspectors.find((item) => String(item.id) === inspectorId);
      await onSuccess(
        chosen
          ? `Inspector ${chosen.name} asignado al expediente #${requestId}.`
          : `Inspector asignado al expediente #${requestId}.`,
      );
      onClose();
    } catch (err: unknown) {
      setError(errorMessage(err, 'Error al asignar el inspector.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      busy={loading}
      title={`Asignar inspector · Expediente #${requestId}`}
      subtitle="Selecciona al inspector técnico disponible para realizar la diligencia en campo."
      footer={
        <>
          <button type="button" className="ds-btn ds-btn-md ds-btn-secondary" onClick={onClose} disabled={loading}>
            Cancelar
          </button>
          <button
            type="submit"
            form="assign-inspector-form"
            disabled={loading || loadingInspectors || !inspectorId}
            className="ds-btn ds-btn-md ds-btn-primary"
            aria-busy={loading}
          >
            {loading ? 'Asignando...' : 'Confirmar asignación'}
          </button>
        </>
      }
    >
      {error && (
        <div className="ds-banner ds-banner-danger" role="alert">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>{error}</span>
        </div>
      )}

      <form id="assign-inspector-form" onSubmit={handleSubmit}>
        <div className="ds-field" style={{ marginBottom: 0 }}>
          <label htmlFor="assigned-inspector" className="ds-label">
            Inspector disponible
          </label>
          <select
            id="assigned-inspector"
            required
            value={inspectorId}
            onChange={(e) => setInspectorId(e.target.value)}
            className="ds-select"
            disabled={loadingInspectors || loading}
          >
            <option value="">{loadingInspectors ? 'Cargando inspectores...' : 'Selecciona un inspector'}</option>
            {inspectors.map((inspector) => (
              <option key={inspector.id} value={inspector.id}>
                {inspector.name} ({inspector.activeAssignments}{' '}
                {inspector.activeAssignments === 1 ? 'expediente activo' : 'expedientes activos'})
              </option>
            ))}
          </select>
          {!loadingInspectors && inspectors.length > 0 && (
            <span className="ds-helper">Preseleccionado el inspector con menor carga activa.</span>
          )}
          {!loadingInspectors && inspectors.length === 0 && (
            <span className="ds-error-text">No hay inspectores registrados en el sistema.</span>
          )}
        </div>
      </form>
    </Modal>
  );
};
