import React, { useEffect, useState } from 'react';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import type {
  InspectorOption,
  InspectorScheduleSlot,
  ItseRequest,
  VisitType,
} from '../types';
import { RequestStatus } from '../types';
import {
  formatShortDate,
  getPendingSuspendedVisit,
  limaTodayIso,
  SUSPENSION_CAUSE_LABELS,
} from '../utils/request-workflow';
import { AlertCircleIcon } from './ui/Icons';
import { Modal } from './ui/Modal';

interface Props {
  request: ItseRequest | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (notice?: string) => void | Promise<void>;
}

const VISIT_TYPE_LABELS: Record<VisitType, string> = {
  INICIAL: 'Visita inicial',
  CONTINUACION: 'Continuación de diligencia',
  VERIFICACION_LEVANTAMIENTO: 'Verificación de levantamiento',
};

export const AssignInspectorModal: React.FC<Props> = ({
  request,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const isLiftingVerificationVisit =
    request?.status === RequestStatus.EN_VERIFICACION &&
    request?.observationLifting?.verificationMode === 'PRESENCIAL';
  const pendingSuspended = request ? getPendingSuspendedVisit(request) : null;
  const isContinuation = Boolean(pendingSuspended);
  const isReschedule =
    !isContinuation &&
    (request?.status === RequestStatus.EN_REVISION ||
      (!isLiftingVerificationVisit && Boolean(request?.activeVisit)));

  const [inspectorId, setInspectorId] = useState(() =>
    request?.inspectorId ? String(request.inspectorId) : '',
  );
  const [scheduledDate, setScheduledDate] = useState(() =>
    pendingSuspended?.suggestedResumeDate
      ? pendingSuspended.suggestedResumeDate.slice(0, 10)
      : isLiftingVerificationVisit
        ? limaTodayIso()
        : (request?.activeVisit?.scheduledDate.slice(0, 10) ?? limaTodayIso()),
  );
  const [startTime, setStartTime] = useState(() =>
    isLiftingVerificationVisit || isContinuation
      ? '09:00'
      : (request?.activeVisit?.startTime ?? '09:00'),
  );
  const [endTime, setEndTime] = useState(() =>
    isLiftingVerificationVisit || isContinuation
      ? '10:30'
      : (request?.activeVisit?.endTime ?? '10:30'),
  );
  const [visitType, setVisitType] = useState<VisitType>(
    () =>
      isLiftingVerificationVisit
        ? 'VERIFICACION_LEVANTAMIENTO'
        : isContinuation
          ? 'CONTINUACION'
          : (request?.activeVisit?.visitType ??
            (request?.status === RequestStatus.OBSERVADO
              ? 'VERIFICACION_LEVANTAMIENTO'
              : 'INICIAL')),
  );
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [inspectors, setInspectors] = useState<InspectorOption[]>([]);
  const [loadingInspectors, setLoadingInspectors] = useState(() => Boolean(isOpen));
  const [inspectorsLoaded, setInspectorsLoaded] = useState(false);
  const [scheduleSlots, setScheduleSlots] = useState<InspectorScheduleSlot[]>([]);
  const [loadingSchedule, setLoadingSchedule] = useState(() =>
    Boolean(isOpen && request?.inspectorId),
  );
  const [loadedScheduleKey, setLoadedScheduleKey] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const load = async () => {
      setLoadingInspectors(true);
      setError('');
      try {
        const response = await api.get<InspectorOption[]>('/itse/inspectors');
        if (!active) return;
        setInspectors(response.data);
        setInspectorsLoaded(true);
        if (!request?.inspectorId && response.data.length > 0) {
          setInspectorId(String(response.data[0].id));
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
  }, [isOpen, request?.inspectorId]);

  const activeScheduleKey =
    isOpen && inspectorId && scheduledDate ? `${inspectorId}:${scheduledDate}` : '';

  useEffect(() => {
    if (!activeScheduleKey) {
      return;
    }
    let active = true;
    const loadSchedule = async () => {
      setLoadingSchedule(true);
      try {
        const response = await api.get<InspectorScheduleSlot[]>(
          `/itse/inspectors/${inspectorId}/schedule`,
          { params: { date: scheduledDate } },
        );
        if (active) {
          setScheduleSlots(response.data);
          setLoadedScheduleKey(activeScheduleKey);
        }
      } catch {
        if (active) {
          setScheduleSlots([]);
          setLoadedScheduleKey(activeScheduleKey);
        }
      } finally {
        if (active) setLoadingSchedule(false);
      }
    };
    void loadSchedule();
    return () => {
      active = false;
    };
  }, [activeScheduleKey, inspectorId, scheduledDate]);

  if (!isOpen || !request) return null;

  const otherSlots =
    !inspectorId || !scheduledDate
      ? []
      : scheduleSlots.filter((slot) => slot.itseRequestId !== request.id);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!scheduledDate || !startTime || !endTime) {
      setError('Completa la fecha, hora de inicio y hora de fin de la visita.');
      return;
    }
    if (endTime <= startTime) {
      setError('La hora de fin debe ser posterior a la hora de inicio.');
      return;
    }
    if (isReschedule && !notes.trim()) {
      setError('Indica el motivo de la reprogramación o reasignación de visita.');
      return;
    }
    if (
      isContinuation &&
      pendingSuspended?.suspensionCause === 'CASO_FORTUITO_FUERZA_MAYOR' &&
      !notes.trim()
    ) {
      setError(
        'Para reanudar tras caso fortuito o fuerza mayor debes registrar la comunicación de reanudación.',
      );
      return;
    }
    if (
      isContinuation &&
      pendingSuspended?.suggestedResumeDate &&
      scheduledDate > pendingSuspended.suggestedResumeDate.slice(0, 10) &&
      !notes.trim()
    ) {
      setError(
        'La fecha elegida supera los 2 días hábiles sugeridos; indica la justificación en las notas.',
      );
      return;
    }

    setLoading(true);
    try {
      await api.patch(`/itse/${request.id}/assign-inspector`, {
        inspectorId: Number.parseInt(inspectorId, 10),
        scheduledDate,
        startTime,
        endTime,
        visitType: isLiftingVerificationVisit
          ? 'VERIFICACION_LEVANTAMIENTO'
          : isContinuation
            ? 'CONTINUACION'
            : visitType,
        notes: notes.trim() || undefined,
      });

      const chosen = inspectors.find((item) => String(item.id) === inspectorId);
      const ref = request.expedienteNumber ?? `#${request.id}`;
      await onSuccess(
        chosen
          ? `Visita ${isContinuation ? 'de continuación programada' : isLiftingVerificationVisit ? 'de verificación programada' : isReschedule ? 'reprogramada' : 'programada'} con ${chosen.name} para el ${formatShortDate(scheduledDate)} (${startTime}-${endTime}) en ${ref}.`
          : `Visita actualizada en ${ref}.`,
      );
      onClose();
    } catch (err: unknown) {
      setError(errorMessage(err, 'No se pudo programar la visita del inspector.'));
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
      title={
        isContinuation
          ? `Programar continuación de visita · ${request.expedienteNumber ?? `#${request.id}`}`
          : isLiftingVerificationVisit
            ? `Programar visita de verificación · ${request.expedienteNumber ?? `#${request.id}`}`
            : isReschedule
              ? `Reprogramar visita · ${request.expedienteNumber ?? `#${request.id}`}`
              : `Asignar inspector y agendar visita · ${request.expedienteNumber ?? `#${request.id}`}`
      }
      subtitle={`${request.title} · El sistema valida que el inspector no tenga cruces de horario en esa fecha.`}
      footer={
        <>
          <button
            type="button"
            className="ds-btn ds-btn-md ds-btn-secondary"
            onClick={onClose}
            disabled={loading}
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="assign-inspector-form"
            disabled={loading || loadingInspectors || !inspectorId}
            className="ds-btn ds-btn-md ds-btn-primary"
            aria-busy={loading}
          >
            {loading
              ? 'Guardando agenda...'
              : isContinuation
                ? 'Confirmar visita de continuación'
                : isLiftingVerificationVisit
                  ? 'Confirmar visita de verificación'
                  : isReschedule
                    ? 'Confirmar reprogramación'
                    : 'Confirmar asignación y agenda'}
          </button>
        </>
      }
    >
      {pendingSuspended && (
        <div className="ds-banner ds-banner-warning" role="status">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>
            Visita suspendida ({pendingSuspended.suspensionActaNumber ?? `#${pendingSuspended.id}`}) por{' '}
            <strong>
              {pendingSuspended.suspensionCause
                ? SUSPENSION_CAUSE_LABELS[pendingSuspended.suspensionCause]
                : 'causal Art. 12'}
            </strong>
            .
            {pendingSuspended.suggestedResumeDate
              ? ` Fecha límite sugerida (2 d.h.): ${formatShortDate(pendingSuspended.suggestedResumeDate)}.`
              : ' Requiere comunicación de reanudación.'}{' '}
            El borrador del catálogo y las fotografías previas se conservan intactos.
          </span>
        </div>
      )}

      {error && (
        <div className="ds-banner ds-banner-danger" role="alert">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>{error}</span>
        </div>
      )}

      <form id="assign-inspector-form" onSubmit={handleSubmit}>
        <div className="ds-field">
          <label htmlFor="assigned-inspector" className="ds-label">
            Inspector disponible <span className="ds-required" aria-hidden="true">*</span>
          </label>
          <select
            id="assigned-inspector"
            required
            value={inspectorId}
            onChange={(e) => setInspectorId(e.target.value)}
            className="ds-select"
            disabled={loadingInspectors || loading}
          >
            <option value="">
              {loadingInspectors ? 'Cargando inspectores...' : 'Selecciona un inspector'}
            </option>
            {inspectors.map((inspector) => (
              <option key={inspector.id} value={inspector.id}>
                {inspector.name} ({inspector.activeAssignments}{' '}
                {inspector.activeAssignments === 1
                  ? 'expediente activo'
                  : 'expedientes activos'}
                )
              </option>
            ))}
          </select>
          {!loadingInspectors && inspectors.length > 0 && !request.inspectorId && (
            <span className="ds-helper">Preseleccionado el inspector con menor carga activa.</span>
          )}
          {!loadingInspectors && inspectorsLoaded && !error && inspectors.length === 0 && (
            <span className="ds-error-text">No hay inspectores registrados en el sistema.</span>
          )}
        </div>

        <div className="ds-field-grid">
          <div className="ds-field">
            <label htmlFor="visit-date" className="ds-label">
              Fecha de visita <span className="ds-required" aria-hidden="true">*</span>
            </label>
            <input
              id="visit-date"
              type="date"
              required
              className="ds-input"
              value={scheduledDate}
              onChange={(event) => setScheduledDate(event.target.value)}
              disabled={loading}
            />
          </div>

          <div className="ds-field">
            <label htmlFor="visit-type" className="ds-label">
              Tipo de diligencia
            </label>
            <select
              id="visit-type"
              className="ds-select"
              value={
                isLiftingVerificationVisit
                  ? 'VERIFICACION_LEVANTAMIENTO'
                  : isContinuation
                    ? 'CONTINUACION'
                    : visitType
              }
              onChange={(event) => setVisitType(event.target.value as VisitType)}
              disabled={loading || isLiftingVerificationVisit || isContinuation}
            >
              {(Object.keys(VISIT_TYPE_LABELS) as VisitType[]).map((value) => (
                <option key={value} value={value}>
                  {VISIT_TYPE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="ds-field-grid">
          <div className="ds-field">
            <label htmlFor="visit-start-time" className="ds-label">
              Hora de inicio <span className="ds-required" aria-hidden="true">*</span>
            </label>
            <input
              id="visit-start-time"
              type="time"
              required
              className="ds-input"
              value={startTime}
              onChange={(event) => setStartTime(event.target.value)}
              disabled={loading}
            />
          </div>

          <div className="ds-field">
            <label htmlFor="visit-end-time" className="ds-label">
              Hora de fin <span className="ds-required" aria-hidden="true">*</span>
            </label>
            <input
              id="visit-end-time"
              type="time"
              required
              className="ds-input"
              value={endTime}
              onChange={(event) => setEndTime(event.target.value)}
              disabled={loading}
            />
          </div>
        </div>

        <div
          style={{
            marginBottom: 'var(--ds-space-200)',
            padding: 'var(--ds-space-150)',
            border: '1px solid var(--ds-border)',
            borderRadius: 'var(--ds-radius-md)',
            background: 'var(--ds-surface-subtle)',
            fontSize: 'var(--ds-text-body-sm)',
          }}
        >
          <strong style={{ display: 'block', marginBottom: '4px', color: 'var(--ds-text)' }}>
            Agenda del inspector para {scheduledDate ? formatShortDate(scheduledDate) : 'la fecha elegida'}
          </strong>
          {loadingSchedule || (Boolean(activeScheduleKey) && loadedScheduleKey !== activeScheduleKey) ? (
            <span style={{ color: 'var(--ds-text-subtlest)' }}>Consultando agenda...</span>
          ) : otherSlots.length === 0 ? (
            <span style={{ color: 'var(--ds-text-success)' }}>
              Sin otras visitas programadas en esta fecha.
            </span>
          ) : (
            <ul style={{ margin: '4px 0 0', paddingLeft: '1.15rem', color: 'var(--ds-text-subtle)' }}>
              {otherSlots.map((slot) => (
                <li key={slot.id}>
                  <span className="mono" style={{ fontWeight: 600 }}>
                    {slot.startTime}–{slot.endTime}
                  </span>{' '}
                  · {slot.expedienteNumber ?? `#${slot.itseRequestId}`} ({slot.requestTitle})
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="ds-field" style={{ marginBottom: 0 }}>
          <label htmlFor="visit-notes" className="ds-label">
            {isReschedule ? (
              <>
                Motivo de la reprogramación / reasignación <span className="ds-required" aria-hidden="true">*</span>
              </>
            ) : (
              'Indicaciones para la visita (opcional)'
            )}
          </label>
          <textarea
            id="visit-notes"
            className="ds-textarea"
            rows={2}
            required={isReschedule}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder={
              isReschedule
                ? 'Indica por qué se cambia el horario o el inspector asignado...'
                : 'Ej. Coordinar ingreso por puerta principal en horario de atención.'
            }
          />
        </div>
      </form>
    </Modal>
  );
};
