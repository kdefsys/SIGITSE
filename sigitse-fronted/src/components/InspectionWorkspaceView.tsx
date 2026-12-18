import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import { useAuth } from '../context/auth-context';
import {
  INSPECTION_67_CATALOG,
  INSPECTION_BLOCK_META,
  INSPECTION_CATALOG_VERSION,
} from '../inspection-catalog-67';
import type {
  ApplicantConformity,
  DeliveryReceiptStatus,
  InspectionCatalogBlock,
  InspectionCatalogPayload,
  InspectionChecklistStatus,
  InspectionPhoto,
  ItseRequest,
  VisitSuspensionCause,
} from '../types';
import {
  AlertCircleIcon,
  CheckIcon,
  ChevronLeftIcon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from './ui/Icons';
import { Modal } from './ui/Modal';
import { RiskBadge, StatusBadge } from './ui/StatusBadge';
import {
  formatShortDate,
  getPendingSuspendedVisit,
  SUSPENSION_CAUSE_LABELS,
} from '../utils/request-workflow';
import {
  getBrowserOfflineStore,
  type DownloadedInspectionRecord,
  type LocalSyncState,
  type PendingSyncOperation,
} from '../utils/offline-inspection-store';
import { syncRequestOperations } from '../utils/offline-sync-engine';
import { axiosOfflineSyncTransport } from '../utils/offline-sync-transport';

type WorkspaceSection = InspectionCatalogBlock | 'EVIDENCIAS';
type ItemFilter = 'ALL' | 'UNANSWERED' | 'NO_CUMPLE' | 'NO_APLICA';

interface ItemAnswerState {
  status: '' | InspectionChecklistStatus;
  detail: string;
  noPhotoReason: string;
}

interface Props {
  requestId: number;
  onBack: () => void;
  onSynced?: () => void | Promise<void>;
  onCompleted: () => void | Promise<void>;
}

const SYNC_STATE_BADGE: Record<LocalSyncState, { label: string; tone: string }> = {
  GUARDADO_LOCAL: { label: 'Guardado local', tone: 'ds-lozenge-warning' },
  PENDIENTE: { label: 'Pendiente', tone: 'ds-lozenge-warning' },
  SINCRONIZANDO: { label: 'Sincronizando', tone: 'ds-lozenge-info' },
  SINCRONIZADO: { label: 'Sincronizado', tone: 'ds-lozenge-success' },
  ERROR: { label: 'Error de sync', tone: 'ds-lozenge-danger' },
  CONFLICTO: { label: 'Conflicto', tone: 'ds-lozenge-danger' },
};

function isOfflineNetworkError(cause: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  return isAxiosError(cause) && !cause.response;
}

function formatLocalTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
}

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png']);

function createEmptyAnswers(): Record<string, ItemAnswerState> {
  const initial: Record<string, ItemAnswerState> = {};
  for (const item of INSPECTION_67_CATALOG) {
    initial[item.code] = { status: '', detail: '', noPhotoReason: '' };
  }
  return initial;
}

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

function boolToSelect(value: boolean | null | undefined): '' | 'true' | 'false' {
  if (value === true) return 'true';
  if (value === false) return 'false';
  return '';
}

function selectToBool(value: '' | 'true' | 'false'): boolean | null {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return null;
}

export const InspectionWorkspaceView: React.FC<Props> = ({
  requestId,
  onBack,
  onSynced,
  onCompleted,
}) => {
  const { user } = useAuth();
  const formId = useId();
  const inlineFileRef = useRef<HTMLInputElement | null>(null);
  const inlineCameraRef = useRef<HTMLInputElement | null>(null);
  const panelFileRef = useRef<HTMLInputElement | null>(null);
  const panelCameraRef = useRef<HTMLInputElement | null>(null);
  const syncLockRef = useRef(false);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [offlineRecord, setOfflineRecord] = useState<DownloadedInspectionRecord | null>(null);
  const [pendingOps, setPendingOps] = useState<PendingSyncOperation[]>([]);
  const [syncingNow, setSyncingNow] = useState(false);

  const [request, setRequest] = useState<ItseRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [activeSection, setActiveSection] = useState<WorkspaceSection>('INCENDIO');
  const [itemFilter, setItemFilter] = useState<ItemFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const [riskMatchesEstablishment, setRiskMatchesEstablishment] = useState<'' | 'true' | 'false'>('');
  const [establishmentImplemented, setEstablishmentImplemented] = useState<'' | 'true' | 'false'>('');
  const [answers, setAnswers] = useState<Record<string, ItemAnswerState>>(createEmptyAnswers);
  const [photos, setPhotos] = useState<InspectionPhoto[]>([]);

  const [panelNoPhotoReason, setPanelNoPhotoReason] = useState('');
  const [applicantConformity, setApplicantConformity] = useState<'' | ApplicantConformity>('');
  const [deliveryReceiptStatus, setDeliveryReceiptStatus] = useState<'' | DeliveryReceiptStatus>('');
  const [deliveryReceiptNote, setDeliveryReceiptNote] = useState('');
  const [result, setResult] = useState<'CONFORME' | 'CON_OBSERVACIONES'>('CONFORME');
  const [openLifting, setOpenLifting] = useState(false);
  const [liftingBusinessDays, setLiftingBusinessDays] = useState(2);
  const [observation, setObservation] = useState('');

  const [savingDraft, setSavingDraft] = useState(false);
  const [submittingFinal, setSubmittingFinal] = useState(false);
  const [isSuspendOpen, setIsSuspendOpen] = useState(false);
  const [suspendCause, setSuspendCause] = useState<VisitSuspensionCause>(
    'COMPLEJIDAD_ESTABLECIMIENTO',
  );
  const [suspendDetail, setSuspendDetail] = useState('');
  const [suspending, setSuspending] = useState(false);
  const [downloadingActaId, setDownloadingActaId] = useState<number | null>(null);

  const [panelUploadItemCode, setPanelUploadItemCode] = useState('');
  const [panelUploadCaption, setPanelUploadCaption] = useState('');
  const [panelUploadFile, setPanelUploadFile] = useState<File | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [deletingPhotoId, setDeletingPhotoId] = useState<number | null>(null);
  const [downloadingPhotoId, setDownloadingPhotoId] = useState<number | null>(null);

  const [inlinePhotoCode, setInlinePhotoCode] = useState<string | null>(null);
  const [inlinePhotoCaption, setInlinePhotoCaption] = useState('');
  const [inlinePhotoFile, setInlinePhotoFile] = useState<File | null>(null);

  const hydrateFromRequest = (data: ItseRequest) => {
    setRequest(data);
    setPhotos(data.inspectionPhotos ?? []);
    if (data.inspectionObservation) {
      setObservation(data.inspectionObservation);
    }
    const catalog = data.inspectionCatalog;
    if (!catalog) {
      setAnswers(createEmptyAnswers());
      return;
    }

    setRiskMatchesEstablishment(boolToSelect(catalog.preChecks?.riskMatchesEstablishment));
    setEstablishmentImplemented(boolToSelect(catalog.preChecks?.establishmentImplemented));
    setPanelNoPhotoReason(catalog.outcome?.panelNoPhotoReason ?? '');
    setApplicantConformity(catalog.outcome?.applicantConformity ?? '');
    setDeliveryReceiptStatus(catalog.outcome?.deliveryReceiptStatus ?? '');
    setDeliveryReceiptNote(catalog.outcome?.deliveryReceiptNote ?? '');

    const nextAnswers = createEmptyAnswers();
    let hasNonConforming = false;
    for (const item of catalog.items ?? []) {
      if (nextAnswers[item.code]) {
        nextAnswers[item.code] = {
          status: item.status,
          detail: item.detail ?? '',
          noPhotoReason: item.noPhotoReason ?? '',
        };
        if (item.status === 'NO_CUMPLE') {
          hasNonConforming = true;
        }
      }
    }
    setAnswers(nextAnswers);
    if (data.inspectionResult) {
      setResult(data.inspectionResult);
    } else {
      setResult(hasNonConforming ? 'CON_OBSERVACIONES' : 'CONFORME');
    }
  };

  const refreshOfflineState = useCallback(async () => {
    if (!user) return;
    const store = getBrowserOfflineStore();
    const [rec, ops] = await Promise.all([
      store.getDownloadedVisit(requestId, user.id),
      store.listOperationsForRequest(requestId, user.id),
    ]);
    setOfflineRecord(rec);
    setPendingOps(ops);
  }, [requestId, user]);

  useEffect(() => {
    let active = true;
    const loadWorkspace = async () => {
      setLoading(true);
      setError('');
      const store = getBrowserOfflineStore();
      const userId = user?.id ?? null;
      try {
        const { data } = await api.get<ItseRequest>(`/itse/${requestId}`);
        if (!active) return;
        let effectiveRequest = data;
        if (userId) {
          const openServerIds = new Set(
            (data.syncConflicts ?? []).map((c) => c.clientOperationId),
          );
          const existingOps = await store.listOperationsForRequest(requestId, userId);
          for (const op of existingOps) {
            if (op.status === 'CONFLICTO' && !openServerIds.has(op.clientOperationId)) {
              await store.removeOperation(op.clientOperationId);
            }
          }
          const saved = await store.saveDownloadedVisit(data, userId);
          effectiveRequest = saved.request;
          const [rec, ops] = await Promise.all([
            store.getDownloadedVisit(requestId, userId),
            store.listOperationsForRequest(requestId, userId),
          ]);
          if (active) {
            setOfflineRecord(rec);
            setPendingOps(ops);
          }
        }
        if (active) {
          hydrateFromRequest(effectiveRequest);
        }
      } catch (cause: unknown) {
        if (!active) return;
        if (userId && isOfflineNetworkError(cause)) {
          const [rec, ops] = await Promise.all([
            store.getDownloadedVisit(requestId, userId),
            store.listOperationsForRequest(requestId, userId),
          ]);
          if (active && rec) {
            setIsOnline(false);
            setOfflineRecord(rec);
            setPendingOps(ops);
            hydrateFromRequest(rec.request);
            setError('');
            return;
          }
        }
        setError(
          errorMessage(
            cause,
            userId && isOfflineNetworkError(cause)
              ? 'Sin conexión y sin copia offline descargada para este expediente.'
              : 'No se pudo cargar la hoja de inspección.',
          ),
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadWorkspace();
    return () => {
      active = false;
    };
  }, [requestId, user?.id]);

  const stats = useMemo(() => {
    let answered = 0;
    let cumple = 0;
    let noCumple = 0;
    let noAplica = 0;
    let noCumpleRelevant = 0;
    let noCumpleMinor = 0;

    for (const def of INSPECTION_67_CATALOG) {
      const answer = answers[def.code];
      if (!answer?.status) continue;
      answered += 1;
      if (answer.status === 'CUMPLE') cumple += 1;
      if (answer.status === 'NO_APLICA') noAplica += 1;
      if (answer.status === 'NO_CUMPLE') {
        noCumple += 1;
        if (def.block === 'OBSERVACIONES_MENORES') {
          noCumpleMinor += 1;
        } else {
          noCumpleRelevant += 1;
        }
      }
    }

    return {
      total: INSPECTION_67_CATALOG.length,
      answered,
      unanswered: INSPECTION_67_CATALOG.length - answered,
      cumple,
      noCumple,
      noAplica,
      noCumpleRelevant,
      noCumpleMinor,
    };
  }, [answers]);

  const photosByCode = useMemo(() => {
    const grouped = new Map<string, InspectionPhoto[]>();
    for (const photo of photos) {
      const key = photo.itemCode ?? '__PANEL__';
      const current = grouped.get(key) ?? [];
      current.push(photo);
      grouped.set(key, current);
    }
    return grouped;
  }, [photos]);

  const pendingSuspended = request ? getPendingSuspendedVisit(request) : null;
  const isReadOnly = Boolean(request?.inspectionRespondedAt) || Boolean(pendingSuspended);
  const localConflictOps = useMemo(
    () => pendingOps.filter((op) => op.status === 'CONFLICTO'),
    [pendingOps],
  );
  const pendingPhotoOps = useMemo(
    () => pendingOps.filter((op) => op.operationType === 'UPLOAD_PHOTO'),
    [pendingOps],
  );
  const serverOpenConflicts = useMemo(
    () => (request?.syncConflicts ?? []).filter((conflict) => conflict.status === 'CONFLICTO'),
    [request?.syncConflicts],
  );
  const hasSyncConflicts =
    localConflictOps.length > 0 ||
    serverOpenConflicts.length > 0 ||
    (request?.pendingSyncConflictsCount ?? 0) > 0;
  const hasUnsyncedOps = useMemo(
    () =>
      pendingOps.some(
        (op) =>
          op.status === 'PENDIENTE' ||
          op.status === 'ERROR' ||
          op.status === 'SINCRONIZANDO',
      ),
    [pendingOps],
  );
  const busy = savingDraft || submittingFinal || uploadingPhoto || suspending || syncingNow;

  const setItemStatus = (code: string, status: InspectionChecklistStatus) => {
    setAnswers((current) => {
      const next = {
        ...current,
        [code]: {
          ...current[code],
          status,
        },
      };
      const anyNoCumple = Object.values(next).some((entry) => entry.status === 'NO_CUMPLE');
      setResult(anyNoCumple ? 'CON_OBSERVACIONES' : 'CONFORME');
      return next;
    });
  };

  const setItemField = (
    code: string,
    field: 'detail' | 'noPhotoReason',
    value: string,
  ) => {
    setAnswers((current) => ({
      ...current,
      [code]: {
        ...current[code],
        [field]: value,
      },
    }));
  };

  const markPendingBlockAsCumple = (block: InspectionCatalogBlock) => {
    setAnswers((current) => {
      const next = { ...current };
      for (const item of INSPECTION_67_CATALOG) {
        if (item.block === block && !next[item.code]?.status) {
          next[item.code] = { ...next[item.code], status: 'CUMPLE' };
        }
      }
      return next;
    });
  };

  const buildCatalogPayload = (): InspectionCatalogPayload => ({
    catalogVersion: INSPECTION_CATALOG_VERSION,
    preChecks: {
      riskMatchesEstablishment: selectToBool(riskMatchesEstablishment),
      establishmentImplemented: selectToBool(establishmentImplemented),
    },
    items: INSPECTION_67_CATALOG.filter((def) => answers[def.code]?.status !== '').map((def) => {
      const entry = answers[def.code];
      return {
        code: def.code,
        status: entry.status as InspectionChecklistStatus,
        detail: entry.detail.trim() || null,
        noPhotoReason: entry.noPhotoReason.trim() || null,
      };
    }),
    outcome: {
      applicantConformity: applicantConformity || null,
      deliveryReceiptStatus: deliveryReceiptStatus || null,
      deliveryReceiptNote: deliveryReceiptNote.trim() || null,
      panelNoPhotoReason: panelNoPhotoReason.trim() || null,
      compliesRelevantSafety:
        stats.unanswered === 0 ? stats.noCumpleRelevant === 0 : null,
      hasMinorObservations:
        stats.unanswered === 0 ? stats.noCumpleMinor > 0 : null,
    },
  });

  const handleSyncPendingNow = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!user || syncLockRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (!options?.silent) {
          setError('Sin conexión a internet. Reconecta para sincronizar tu avance local.');
        }
        return;
      }

      syncLockRef.current = true;
      setSyncingNow(true);
      if (!options?.silent) {
        setError('');
        setFeedback('');
      }
      try {
        const store = getBrowserOfflineStore();
        const summary = await syncRequestOperations({
          requestId,
          userId: user.id,
          store,
          transport: axiosOfflineSyncTransport,
          extractError: (cause) =>
            errorMessage(cause, 'No se pudo sincronizar la operación pendiente.'),
        });
        if (summary.appliedCount > 0 && summary.conflictCount === 0 && summary.errorCount === 0) {
          try {
            const { data } = await api.get<ItseRequest>(`/itse/${requestId}`);
            const saved = await store.saveDownloadedVisit(data, user.id);
            hydrateFromRequest(saved.request);
          } catch {
            if (summary.latestRequest) {
              hydrateFromRequest(summary.latestRequest);
            }
          }
        } else if (summary.latestRequest) {
          setRequest((prev) =>
            prev
              ? {
                  ...prev,
                  inspectionRevision:
                    summary.latestRequest?.inspectionRevision ?? prev.inspectionRevision,
                  inspectionPhotos:
                    summary.latestRequest?.inspectionPhotos ?? prev.inspectionPhotos,
                }
              : summary.latestRequest,
          );
        }

        await refreshOfflineState();
        await onSynced?.();

        if (summary.conflictCount > 0) {
          setError(
            `Operación en cuarentena por conflicto: ${summary.conflictReasons[0] ?? 'La visita cambió en el servidor.'}`,
          );
        } else if (summary.errorCount > 0) {
          setError(
            summary.errors[0] ?? 'No se pudieron sincronizar todas las operaciones.',
          );
        } else if (summary.appliedCount > 0) {
          setFeedback(
            `Sincronización completada (${summary.appliedCount} ${summary.appliedCount === 1 ? 'operación aplicada' : 'operaciones aplicadas'}).`,
          );
        }
      } finally {
        syncLockRef.current = false;
        setSyncingNow(false);
      }
    },
    [onSynced, refreshOfflineState, requestId, user],
  );

  useEffect(() => {
    const handleOffline = () => {
      setIsOnline(false);
      void refreshOfflineState();
    };
    const handleOnline = () => {
      setIsOnline(true);
      void handleSyncPendingNow({ silent: true });
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [handleSyncPendingNow, refreshOfflineState]);

  const handleSaveDraft = async () => {
    setError('');
    setFeedback('');
    setSavingDraft(true);
    try {
      const payload = buildCatalogPayload();
      if (user) {
        const store = getBrowserOfflineStore();
        const baseRequest = request;
        if (!baseRequest) return;
        const { record } = await store.saveLocalDraftOperation({
          request: baseRequest,
          userId: user.id,
          catalogInspection: payload,
        });
        setOfflineRecord(record);
        setRequest(record.request);
        await refreshOfflineState();

        const onlineNow = typeof navigator === 'undefined' ? isOnline : navigator.onLine && isOnline;
        if (!onlineNow) {
          setFeedback(
            'Borrador guardado localmente en este dispositivo. Se sincronizará automáticamente al recuperar conexión.',
          );
          return;
        }

        const summary = await syncRequestOperations({
          requestId,
          userId: user.id,
          store,
          transport: axiosOfflineSyncTransport,
          extractError: (cause) =>
            errorMessage(cause, 'No se pudo sincronizar el borrador con el servidor.'),
        });
        await refreshOfflineState();
        await onSynced?.();

        if (summary.conflictCount > 0) {
          setError(
            `Conflicto detectado: ${summary.conflictReasons[0] ?? 'La visita cambió en el servidor.'} Tus respuestas permanecen resguardadas localmente.`,
          );
          return;
        }
        if (summary.errorCount > 0) {
          setFeedback(
            'Guardado localmente, pero falló el envío al servidor. Usa "Reintentar sincronización" cuando tengas señal estable.',
          );
          return;
        }
        if (summary.latestRequest) {
          hydrateFromRequest(summary.latestRequest);
        }
        setFeedback('Borrador guardado y sincronizado con el servidor.');
        return;
      }

      const { data } = await api.put<ItseRequest>(`/itse/${requestId}/inspection-draft`, {
        catalogInspection: payload,
      });
      hydrateFromRequest(data);
      setFeedback('Borrador guardado correctamente.');
    } catch (cause: unknown) {
      setError(errorMessage(cause, 'No se pudo guardar el borrador de inspección.'));
    } finally {
      setSavingDraft(false);
    }
  };

  const uploadPhotoFile = async (
    file: File | null,
    caption: string,
    itemCode: string,
    onDone: () => void,
  ) => {
    setError('');
    setFeedback('');
    if (!file) {
      setError('Selecciona una imagen JPEG o PNG para adjuntar.');
      return;
    }
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setError('Solo se permiten fotografías en formato JPEG o PNG.');
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError('Cada fotografía debe pesar como máximo 5 MB.');
      return;
    }
    if (!caption.trim()) {
      setError('Ingresa una descripción corta de la fotografía.');
      return;
    }

    const store = getBrowserOfflineStore();
    const enqueueOffline = async () => {
      if (!user || !request) {
        setError('No hay sesión o expediente cargado para encolar la fotografía.');
        return false;
      }
      await store.enqueueLocalPhotoOperation({
        request,
        userId: user.id,
        blob: file,
        fileName: file.name,
        mimeType: file.type,
        size: file.size,
        caption: caption.trim(),
        itemCode: itemCode || null,
      });
      await refreshOfflineState();
      await onSynced?.();
      onDone();
      setFeedback(
        itemCode
          ? `Fotografía guardada localmente para el ítem ${itemCode}. Se enviará al recuperar conexión.`
          : 'Fotografía guardada localmente en el panel general. Se enviará al recuperar conexión.',
      );
      return true;
    };

    const formData = new FormData();
    formData.append('file', file);
    formData.append('caption', caption.trim());
    if (itemCode) {
      formData.append('itemCode', itemCode);
    }

    setUploadingPhoto(true);
    try {
      const onlineNow = typeof navigator === 'undefined' ? isOnline : navigator.onLine && isOnline;
      if (!onlineNow) {
        await enqueueOffline();
        return;
      }
      const { data } = await api.post<InspectionPhoto>(
        `/itse/${requestId}/inspection-photos`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );
      setPhotos((current) => [data, ...current]);
      onDone();
      setFeedback(
        itemCode
          ? `Fotografía adjuntada y vinculada al ítem ${itemCode}.`
          : 'Fotografía adjuntada al panel fotográfico general.',
      );
    } catch (cause: unknown) {
      if (isOfflineNetworkError(cause) && user && request) {
        await enqueueOffline();
        return;
      }
      setError(errorMessage(cause, 'No se pudo adjuntar la fotografía.'));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleDeletePhoto = async (photoId: number) => {
    setError('');
    setFeedback('');
    setDeletingPhotoId(photoId);
    try {
      await api.delete(`/itse/${requestId}/inspection-photos/${photoId}`);
      setPhotos((current) => current.filter((item) => item.id !== photoId));
      setFeedback('Fotografía eliminada del expediente.');
    } catch (cause: unknown) {
      setError(errorMessage(cause, 'No se pudo eliminar la fotografía.'));
    } finally {
      setDeletingPhotoId(null);
    }
  };

  const handleDownloadPhoto = async (photo: InspectionPhoto) => {
    setError('');
    setDownloadingPhotoId(photo.id);
    try {
      const { data } = await api.get<Blob>(
        `/itse/${requestId}/inspection-photos/${photo.id}/download`,
        { responseType: 'blob' },
      );
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = photo.originalName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause: unknown) {
      const msg = isAxiosError<{ message?: string | string[] }>(cause)
        ? cause.response?.data?.message
        : undefined;
      setError(
        Array.isArray(msg) ? msg.join('. ') : (msg ?? 'No se pudo descargar la fotografía.'),
      );
    } finally {
      setDownloadingPhotoId(null);
    }
  };

  const handleDownloadSuspensionActa = async (visitId: number, actaNumber?: string | null) => {
    setError('');
    setDownloadingActaId(visitId);
    try {
      const { data } = await api.get<Blob>(
        `/itse/${requestId}/visits/${visitId}/suspension-acta/download`,
        { responseType: 'blob' },
      );
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${actaNumber ?? `ACTA-SUSP-${requestId}-V${visitId}`}.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause: unknown) {
      setError(errorMessage(cause, 'No se pudo descargar el acta de suspensión.'));
    } finally {
      setDownloadingActaId(null);
    }
  };

  const handleSuspendVisit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!request?.activeVisit) return;
    setError('');
    setFeedback('');

    const trimmedDetail = suspendDetail.trim();
    if (trimmedDetail.length < 10) {
      setError('Describe el fundamento de la suspensión con al menos 10 caracteres.');
      return;
    }

    setSuspending(true);
    try {
      const { data } = await api.post<ItseRequest>(
        `/itse/${requestId}/visits/${request.activeVisit.id}/suspend`,
        {
          cause: suspendCause,
          detail: trimmedDetail,
          catalogInspection: buildCatalogPayload(),
        },
      );
      hydrateFromRequest(data);
      setIsSuspendOpen(false);
      setSuspendDetail('');
      const latestSuspended = getPendingSuspendedVisit(data);
      setFeedback(
        latestSuspended?.suspensionActaNumber
          ? `Visita suspendida (${latestSuspended.suspensionActaNumber}). Tu avance y fotografías quedaron preservados.`
          : 'Visita suspendida conforme al Art. 12. Tu avance y fotografías quedaron preservados.',
      );
      await onCompleted();
    } catch (cause: unknown) {
      setError(errorMessage(cause, 'No se pudo suspender la visita en curso.'));
    } finally {
      setSuspending(false);
    }
  };

  const handleFinalize = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setFeedback('');

    const onlineNow = typeof navigator === 'undefined' ? isOnline : navigator.onLine && isOnline;
    if (!onlineNow) {
      setError(
        'No puedes finalizar la visita sin conexión a internet. Guarda tu borrador localmente y finaliza cuando recuperes conectividad.',
      );
      return;
    }
    if (hasSyncConflicts) {
      setError(
        'Existen conflictos de sincronización en cuarentena. Deben revisarse y descartarse antes de finalizar la visita.',
      );
      return;
    }
    if (hasUnsyncedOps) {
      setError(
        'Sincroniza todas tus operaciones locales pendientes antes de finalizar la visita.',
      );
      return;
    }

    if (!riskMatchesEstablishment || !establishmentImplemented) {
      setError('Completa las dos comprobaciones previas antes de finalizar la visita.');
      return;
    }

    const unansweredDef = INSPECTION_67_CATALOG.find((def) => !answers[def.code]?.status);
    if (unansweredDef) {
      setActiveSection(unansweredDef.block);
      setItemFilter('UNANSWERED');
      setError(
        `Falta responder el ítem ${unansweredDef.code} (${unansweredDef.group}) antes de finalizar.`,
      );
      return;
    }

    for (const def of INSPECTION_67_CATALOG) {
      const entry = answers[def.code];
      if (entry.status === 'NO_CUMPLE') {
        if (!entry.detail.trim()) {
          setActiveSection(def.block);
          setItemFilter('NO_CUMPLE');
          setError(`Describe el hallazgo detectado en ${def.code}.`);
          return;
        }
        const linkedCount = photosByCode.get(def.code)?.length ?? 0;
        if (linkedCount === 0 && !entry.noPhotoReason.trim()) {
          setActiveSection(def.block);
          setItemFilter('NO_CUMPLE');
          setError(
            `Adjunta al menos una fotografía en ${def.code} o justifica la imposibilidad de toma fotográfica.`,
          );
          return;
        }
      }
      if (entry.status === 'NO_APLICA' && !entry.detail.trim()) {
        setActiveSection(def.block);
        setItemFilter('NO_APLICA');
        setError(`Indica el motivo de no aplicación en ${def.code}.`);
        return;
      }
    }

    if (photos.length === 0 && !panelNoPhotoReason.trim()) {
      setActiveSection('EVIDENCIAS');
      setError(
        'Adjunta al menos una fotografía al panel fotográfico o registra la imposibilidad justificada.',
      );
      return;
    }
    if (result === 'CONFORME' && stats.noCumple > 0) {
      setActiveSection('EVIDENCIAS');
      setError('No puedes finalizar como Conforme si existen ítems en No cumple.');
      return;
    }
    if (result === 'CON_OBSERVACIONES' && stats.noCumple === 0) {
      setActiveSection('EVIDENCIAS');
      setError('Marca al menos un ítem como No cumple cuando el resultado sea Con observaciones.');
      return;
    }
    if (!applicantConformity) {
      setActiveSection('EVIDENCIAS');
      setError('Selecciona la conformidad o disconformidad del administrado.');
      return;
    }
    if (!deliveryReceiptStatus) {
      setActiveSection('EVIDENCIAS');
      setError('Selecciona la constancia de entrega o imposibilidad de entrega del acta.');
      return;
    }
    if (deliveryReceiptStatus === 'IMPOSIBLE_ENTREGAR' && !deliveryReceiptNote.trim()) {
      setActiveSection('EVIDENCIAS');
      setError('Indica el motivo por el cual fue imposible entregar el acta.');
      return;
    }
    if (!observation.trim()) {
      setActiveSection('EVIDENCIAS');
      setError('Ingresa el comentario técnico final de la diligencia.');
      return;
    }

    setSubmittingFinal(true);
    try {
      const sendLifting =
        result === 'CON_OBSERVACIONES' &&
        stats.noCumpleRelevant === 0 &&
        stats.noCumpleMinor > 0 &&
        !request?.observationLifting &&
        openLifting;
      await api.patch(`/itse/${requestId}/inspection-result`, {
        result,
        observation: observation.trim(),
        catalogInspection: buildCatalogPayload(),
        ...(sendLifting ? { openLifting: true, liftingBusinessDays } : {}),
      });
      await onCompleted();
      onBack();
    } catch (cause: unknown) {
      setError(errorMessage(cause, 'No se pudo finalizar la diligencia de inspección.'));
    } finally {
      setSubmittingFinal(false);
    }
  };

  const activeBlockMeta = INSPECTION_BLOCK_META.find((meta) => meta.block === activeSection);

  const visibleItems = useMemo(() => {
    if (activeSection === 'EVIDENCIAS') return [];
    const term = searchTerm.trim().toLowerCase();
    return INSPECTION_67_CATALOG.filter((def) => {
      if (def.block !== activeSection) return false;
      const answer = answers[def.code];
      if (itemFilter === 'UNANSWERED' && answer?.status !== '') return false;
      if (itemFilter === 'NO_CUMPLE' && answer?.status !== 'NO_CUMPLE') return false;
      if (itemFilter === 'NO_APLICA' && answer?.status !== 'NO_APLICA') return false;
      if (!term) return true;
      return (
        def.code.toLowerCase().includes(term) ||
        def.group.toLowerCase().includes(term) ||
        def.text.toLowerCase().includes(term)
      );
    });
  }, [activeSection, answers, itemFilter, searchTerm]);

  const pendingInBlock = useMemo(() => {
    if (activeSection === 'EVIDENCIAS') return 0;
    return INSPECTION_67_CATALOG.filter(
      (def) => def.block === activeSection && answers[def.code]?.status === '',
    ).length;
  }, [activeSection, answers]);

  return (
    <div>
      <button type="button" className="ds-back-btn" onClick={onBack}>
        <ChevronLeftIcon size={15} />
        <span>Volver a inspecciones</span>
      </button>

      {error && (
        <div className="ds-banner ds-banner-danger" role="alert">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="ds-banner ds-banner-success" role="status">
          <CheckIcon size={16} className="ds-banner-icon" />
          <span>{feedback}</span>
        </div>
      )}

      {loading ? (
        <div className="ds-panel">
          <div className="ds-panel-body">
            <p style={{ color: 'var(--ds-text-subtlest)' }}>
              Cargando hoja de verificación {INSPECTION_CATALOG_VERSION}...
            </p>
          </div>
        </div>
      ) : request ? (
        <form onSubmit={handleFinalize} noValidate>
          <section className="ds-panel" aria-labelledby={`${formId}-title`}>
            <div className="ds-panel-body" style={{ paddingBottom: 'var(--ds-space-200)' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: 'var(--ds-space-150)',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <span
                    className="mono"
                    style={{
                      display: 'inline-block',
                      marginBottom: '4px',
                      fontSize: 'var(--ds-text-body-sm)',
                      fontWeight: 600,
                      color: 'var(--ds-text-subtlest)',
                    }}
                  >
                    {request.expedienteNumber
                      ? `Expediente ${request.expedienteNumber} · Solicitud #${request.id}`
                      : `Solicitud ITSE #${request.id}`}
                    {` · ${INSPECTION_CATALOG_VERSION}`}
                  </span>
                  <h1
                    id={`${formId}-title`}
                    style={{
                      fontSize: 'var(--ds-text-heading-lg)',
                      lineHeight: 'var(--ds-leading-heading-lg)',
                      fontWeight: 600,
                      color: 'var(--ds-text)',
                    }}
                  >
                    Inspección técnica de seguridad · {request.title || `Expediente #${request.id}`}
                  </h1>
                  <p style={{ marginTop: '4px', color: 'var(--ds-text-subtle)', fontSize: 'var(--ds-text-body-sm)' }}>
                    {request.establishmentAddress ?? 'Sin dirección registrada'}
                    {request.activeVisit
                      ? ` · Visita ${formatShortDate(request.activeVisit.scheduledDate)} (${request.activeVisit.startTime}–${request.activeVisit.endTime})`
                      : ''}
                  </p>
                  <div className="ds-header-meta-row">
                    {request.riskLevel && <RiskBadge riskLevel={request.riskLevel} />}
                    <StatusBadge status={request.status} />
                  </div>
                </div>

                {!isReadOnly && (
                  <div className="ds-header-actions">
                    {request.activeVisit && (
                      <button
                        type="button"
                        className="ds-btn ds-btn-md ds-btn-secondary"
                        onClick={() => {
                          setError('');
                          setIsSuspendOpen(true);
                        }}
                        disabled={busy}
                      >
                        Suspender visita (Art. 12)
                      </button>
                    )}
                    <button
                      type="button"
                      className="ds-btn ds-btn-md ds-btn-secondary"
                      onClick={() => void handleSaveDraft()}
                      disabled={busy}
                    >
                      {savingDraft ? 'Guardando...' : 'Guardar borrador'}
                    </button>
                    <button
                      type="submit"
                      className="ds-btn ds-btn-md ds-btn-primary"
                      disabled={busy || !isOnline || hasUnsyncedOps || hasSyncConflicts}
                    >
                      {submittingFinal ? 'Finalizando...' : 'Finalizar visita'}
                    </button>
                  </div>
                )}
              </div>

              {!isReadOnly && (
                <div
                  style={{
                    marginTop: 'var(--ds-space-150)',
                    padding: '10px 12px',
                    borderRadius: 'var(--ds-radius-md)',
                    border: '1px solid var(--ds-border)',
                    backgroundColor: 'var(--ds-surface-sunken)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <span className="ds-status-meta">
                      <span
                        className={`ds-status-dot ${isOnline ? 'ds-status-dot-success' : 'ds-status-dot-warning'}`}
                        aria-hidden="true"
                      />
                      <span>{isOnline ? 'En línea' : 'Sin conexión'}</span>
                    </span>
                    {offlineRecord && (
                      <span
                        className={`ds-lozenge ${SYNC_STATE_BADGE[offlineRecord.syncState].tone}`}
                      >
                        {SYNC_STATE_BADGE[offlineRecord.syncState].label}
                      </span>
                    )}
                    {pendingOps.length > 0 && (
                      <span className="ds-table-meta tnum">
                        {pendingOps.length}{' '}
                        {pendingOps.length === 1
                          ? 'operación local en cola'
                          : 'operaciones locales en cola'}
                      </span>
                    )}
                    {offlineRecord?.lastLocalSavedAt && (
                      <span className="ds-table-meta tnum">
                        Último respaldo local: {formatLocalTime(offlineRecord.lastLocalSavedAt)}
                      </span>
                    )}
                  </div>
                  {hasUnsyncedOps && isOnline && (
                    <button
                      type="button"
                      className="ds-btn ds-btn-sm ds-btn-secondary"
                      disabled={busy}
                      onClick={() => void handleSyncPendingNow()}
                    >
                      {syncingNow
                        ? 'Sincronizando...'
                        : pendingOps.some((o) => o.status === 'ERROR')
                          ? 'Reintentar sincronización'
                          : 'Sincronizar ahora'}
                    </button>
                  )}
                </div>
              )}

              {hasSyncConflicts && (
                <div
                  className="ds-banner ds-banner-danger"
                  role="alert"
                  style={{ marginTop: 'var(--ds-space-150)', marginBottom: 0 }}
                >
                  <AlertCircleIcon size={16} className="ds-banner-icon" />
                  <div>
                    <strong style={{ display: 'block', marginBottom: '2px' }}>
                      Trabajo offline en cuarentena por conflicto de sincronización
                    </strong>
                    <span>
                      {(
                        localConflictOps[0]?.conflictReason ??
                        serverOpenConflicts[0]?.conflictReason ??
                        'La visita cambió en el servidor respecto a tu copia descargada.'
                      )}{' '}
                      Tus respuestas locales se mantienen resguardadas en este dispositivo y el cierre definitivo queda bloqueado hasta que el funcionario descarte el conflicto en el expediente.
                    </span>
                  </div>
                </div>
              )}

              {request.inspectionRespondedAt && (
                <div className="ds-banner ds-banner-info" style={{ marginTop: 'var(--ds-space-200)', marginBottom: 0 }}>
                  <AlertCircleIcon size={16} className="ds-banner-icon" />
                  <span>
                    Esta diligencia ya fue finalizada. Consulta el resultado completo desde la ficha del expediente.
                  </span>
                </div>
              )}

              {!request.inspectionRespondedAt && pendingSuspended && (
                <div
                  className="ds-banner ds-banner-warning"
                  style={{
                    marginTop: 'var(--ds-space-200)',
                    marginBottom: 0,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', flex: '1 1 320px' }}>
                    <AlertCircleIcon size={16} className="ds-banner-icon" />
                    <div>
                      <strong style={{ display: 'block', marginBottom: '2px' }}>
                        Visita suspendida ({pendingSuspended.suspensionActaNumber ?? `#${pendingSuspended.id}`}) ·{' '}
                        {pendingSuspended.suspensionCause
                          ? SUSPENSION_CAUSE_LABELS[pendingSuspended.suspensionCause]
                          : 'Art. 12'}
                      </strong>
                      <span>
                        {pendingSuspended.suspensionRequiresClosure
                          ? 'Se detectó reincidencia de ausencia/impedimento: corresponde que el funcionario emita el cierre anticipado motivado.'
                          : pendingSuspended.suggestedResumeDate
                            ? `El funcionario debe programar la visita de continuación (plazo sugerido: ${formatShortDate(pendingSuspended.suggestedResumeDate)}).`
                            : 'El funcionario programará la visita de continuación al cesar el motivo y registrar la comunicación.'}{' '}
                        Respuestas y fotografías previas conservadas.
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="ds-btn ds-btn-sm ds-btn-secondary"
                    disabled={downloadingActaId === pendingSuspended.id}
                    onClick={() =>
                      void handleDownloadSuspensionActa(
                        pendingSuspended.id,
                        pendingSuspended.suspensionActaNumber,
                      )
                    }
                  >
                    {downloadingActaId === pendingSuspended.id
                      ? 'Descargando acta...'
                      : 'Descargar acta de suspensión (PDF)'}
                  </button>
                </div>
              )}
            </div>

            <div className="ds-detail-kpi-strip">
              <div className="ds-detail-kpi">
                <span className="ds-detail-kpi-label">Avance del catálogo</span>
                <span className="ds-detail-kpi-value mono">
                  {stats.answered} / {stats.total} respondidos
                </span>
              </div>
              <div className="ds-detail-kpi">
                <span className="ds-detail-kpi-label">Cumplen</span>
                <span className="ds-detail-kpi-value mono">{stats.cumple}</span>
              </div>
              <div className="ds-detail-kpi">
                <span className="ds-detail-kpi-label">No cumplen</span>
                <span className="ds-detail-kpi-value mono">
                  {stats.noCumple} ({stats.noCumpleMinor} menores)
                </span>
              </div>
              <div className="ds-detail-kpi">
                <span className="ds-detail-kpi-label">Panel fotográfico</span>
                <span className="ds-detail-kpi-value mono">{photos.length} foto(s)</span>
              </div>
            </div>
          </section>

          <section className="ds-panel" style={{ marginTop: 'var(--ds-space-200)' }} aria-label="Comprobaciones previas">
            <div className="ds-panel-header">
              <h2 className="ds-panel-title">Comprobaciones previas de la diligencia</h2>
              <p className="ds-panel-subtitle">
                Verifica las dos condiciones habilitantes previas a la evaluación detallada.
              </p>
            </div>
            <div className="ds-panel-body">
              <div className="ds-field-grid">
                <div className="ds-field">
                  <label className="ds-label" htmlFor={`${formId}-risk-match`}>
                    ¿El nivel de riesgo clasificado corresponde al establecimiento verificado?
                    <span className="ds-required"> *</span>
                  </label>
                  <select
                    id={`${formId}-risk-match`}
                    className="ds-select"
                    value={riskMatchesEstablishment}
                    disabled={isReadOnly || busy}
                    onChange={(e) => setRiskMatchesEstablishment(e.target.value as '' | 'true' | 'false')}
                  >
                    <option value="">Selecciona una opción</option>
                    <option value="true">Sí corresponde al establecimiento</option>
                    <option value="false">No corresponde al establecimiento</option>
                  </select>
                </div>

                <div className="ds-field">
                  <label className="ds-label" htmlFor={`${formId}-implemented`}>
                    ¿El establecimiento se encuentra implementado para la actividad declarada?
                    <span className="ds-required"> *</span>
                  </label>
                  <select
                    id={`${formId}-implemented`}
                    className="ds-select"
                    value={establishmentImplemented}
                    disabled={isReadOnly || busy}
                    onChange={(e) => setEstablishmentImplemented(e.target.value as '' | 'true' | 'false')}
                  >
                    <option value="">Selecciona una opción</option>
                    <option value="true">Sí está implementado</option>
                    <option value="false">No está implementado</option>
                  </select>
                </div>
              </div>
            </div>
          </section>

          <section className="ds-panel" style={{ marginTop: 'var(--ds-space-200)' }} aria-label="Bloques del catálogo">
            <div className="ds-panel-body" style={{ borderBottom: '1px solid var(--ds-border)', paddingBottom: 'var(--ds-space-150)' }}>
              <div className="ds-filter-tabs" role="tablist" aria-label="Secciones de verificación">
                {INSPECTION_BLOCK_META.map((meta) => {
                  const blockItems = INSPECTION_67_CATALOG.filter((item) => item.block === meta.block);
                  const answeredInBlock = blockItems.filter((item) => answers[item.code]?.status !== '').length;
                  const active = activeSection === meta.block;
                  return (
                    <button
                      key={meta.block}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={`ds-filter-tab ${active ? 'ds-filter-tab-active' : ''}`}
                      onClick={() => setActiveSection(meta.block)}
                    >
                      <span>{meta.shortTitle}</span>
                      <span className="ds-filter-tab-count">
                        {answeredInBlock}/{blockItems.length}
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSection === 'EVIDENCIAS'}
                  className={`ds-filter-tab ${activeSection === 'EVIDENCIAS' ? 'ds-filter-tab-active' : ''}`}
                  onClick={() => setActiveSection('EVIDENCIAS')}
                >
                  <span>Evidencias y cierre</span>
                  <span className="ds-filter-tab-count">{photos.length}</span>
                </button>
              </div>
            </div>

            {activeSection !== 'EVIDENCIAS' && activeBlockMeta ? (
              <div className="ds-panel-body">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 'var(--ds-space-150)',
                    flexWrap: 'wrap',
                    marginBottom: 'var(--ds-space-200)',
                  }}
                >
                  <div>
                    <h2 className="ds-panel-title">{activeBlockMeta.title}</h2>
                    <p className="ds-panel-subtitle">
                      {activeBlockMeta.description} ({activeBlockMeta.relevanceLabel})
                    </p>
                  </div>
                  {!isReadOnly && (
                    <button
                      type="button"
                      className="ds-btn ds-btn-sm ds-btn-secondary"
                      onClick={() => markPendingBlockAsCumple(activeBlockMeta.block)}
                      disabled={busy || pendingInBlock === 0}
                    >
                      {pendingInBlock > 0
                        ? `Marcar ${pendingInBlock} pendientes como Cumple`
                        : 'Bloque respondido al 100%'}
                    </button>
                  )}
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 'var(--ds-space-150)',
                    flexWrap: 'wrap',
                    marginBottom: 'var(--ds-space-200)',
                  }}
                >
                  <div className="ds-filter-tabs" aria-label="Filtro por respuesta">
                    {(
                      [
                        ['ALL', 'Todos'],
                        ['UNANSWERED', 'Sin responder'],
                        ['NO_CUMPLE', 'No cumple'],
                        ['NO_APLICA', 'No aplica'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        className={`ds-filter-tab ${itemFilter === key ? 'ds-filter-tab-active' : ''}`}
                        onClick={() => setItemFilter(key)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="ds-search-wrap" style={{ minWidth: '240px' }}>
                    <SearchIcon size={15} className="ds-search-icon" />
                    <input
                      type="search"
                      className="ds-input ds-search-input"
                      aria-label="Buscar verificación por código o texto"
                      placeholder="Buscar por código (K01) o texto..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                  </div>
                </div>

                {visibleItems.length === 0 ? (
                  <div className="ds-empty-state">
                    <h3>Sin verificaciones con el filtro actual</h3>
                    <p>Cambia el filtro de respuesta o limpia la búsqueda para ver los ítems del bloque.</p>
                  </div>
                ) : (
                  <div style={{ display: 'grid', gap: 'var(--ds-space-150)' }}>
                    {visibleItems.map((def) => {
                      const entry = answers[def.code];
                      const linkedPhotos = photosByCode.get(def.code) ?? [];
                      return (
                        <article
                          key={def.code}
                          style={{
                            border: '1px solid var(--ds-border)',
                            borderRadius: 'var(--ds-radius-md)',
                            padding: 'var(--ds-space-150)',
                            background: 'var(--ds-surface)',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'flex-start',
                              gap: 'var(--ds-space-150)',
                              flexWrap: 'wrap',
                            }}
                          >
                            <div style={{ flex: '1 1 320px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '4px' }}>
                                <span className="ds-lozenge ds-lozenge-neutral mono">{def.code}</span>
                                <span style={{ fontSize: 'var(--ds-text-label)', fontWeight: 600, color: 'var(--ds-text-subtle)' }}>
                                  {def.group}
                                </span>
                                {def.hint && (
                                  <span style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtlest)' }}>
                                    {def.hint}
                                  </span>
                                )}
                                {linkedPhotos.length > 0 && (
                                  <span className="ds-lozenge ds-lozenge-success">
                                    {linkedPhotos.length} foto(s)
                                  </span>
                                )}
                              </div>
                              <p style={{ color: 'var(--ds-text)', fontWeight: 500, fontSize: 'var(--ds-text-body)' }}>
                                {def.text}
                              </p>
                            </div>

                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              {(
                                [
                                  ['CUMPLE', 'Cumple'],
                                  ['NO_CUMPLE', 'No cumple'],
                                  ['NO_APLICA', 'No aplica'],
                                ] as const
                              ).map(([statusKey, label]) => {
                                const selected = entry.status === statusKey;
                                const activeClass =
                                  selected && statusKey === 'NO_CUMPLE'
                                    ? 'ds-btn-danger'
                                    : selected
                                      ? 'ds-btn-primary'
                                      : 'ds-btn-outline';
                                return (
                                  <button
                                    key={statusKey}
                                    type="button"
                                    className={`ds-btn ds-btn-sm ${activeClass}`}
                                    aria-pressed={selected}
                                    disabled={isReadOnly || busy}
                                    onClick={() => setItemStatus(def.code, statusKey)}
                                  >
                                    {label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {entry.status === 'NO_CUMPLE' && (
                            <div
                              style={{
                                marginTop: 'var(--ds-space-150)',
                                paddingTop: 'var(--ds-space-150)',
                                borderTop: '1px solid var(--ds-border-subtle)',
                                display: 'grid',
                                gap: 'var(--ds-space-150)',
                              }}
                            >
                              <div className="ds-field" style={{ marginBottom: 0 }}>
                                <label className="ds-label" htmlFor={`${formId}-${def.code}-detail`}>
                                  Hallazgo y ubicación exacta ({def.code})
                                  <span className="ds-required"> *</span>
                                </label>
                                <textarea
                                  id={`${formId}-${def.code}-detail`}
                                  className="ds-textarea"
                                  rows={2}
                                  placeholder="Describe el incumplimiento detectado en campo..."
                                  value={entry.detail}
                                  disabled={isReadOnly || busy}
                                  onChange={(e) => setItemField(def.code, 'detail', e.target.value)}
                                />
                              </div>

                              <div
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  gap: 'var(--ds-space-100)',
                                  flexWrap: 'wrap',
                                }}
                              >
                                <span style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtle)' }}>
                                  Evidencia fotográfica del hallazgo: {linkedPhotos.length} adjunta(s)
                                </span>
                                {!isReadOnly && (
                                  <button
                                    type="button"
                                    className="ds-btn ds-btn-sm ds-btn-secondary"
                                    disabled={busy}
                                    onClick={() => {
                                      setInlinePhotoCode(inlinePhotoCode === def.code ? null : def.code);
                                      setInlinePhotoCaption(`Evidencia ${def.code}: ${def.group}`);
                                      setInlinePhotoFile(null);
                                    }}
                                  >
                                    <PlusIcon size={14} />
                                    <span>{inlinePhotoCode === def.code ? 'Cerrar carga' : `Adjuntar foto a ${def.code}`}</span>
                                  </button>
                                )}
                              </div>

                              {linkedPhotos.length > 0 && (
                                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                  {linkedPhotos.map((photo) => (
                                    <span key={photo.id} className="ds-lozenge ds-lozenge-success">
                                      {photo.caption}
                                    </span>
                                  ))}
                                </div>
                              )}

                              {inlinePhotoCode === def.code && !isReadOnly && (
                                <div
                                  style={{
                                    background: 'var(--ds-surface-subtle)',
                                    border: '1px solid var(--ds-border)',
                                    borderRadius: 'var(--ds-radius-md)',
                                    padding: 'var(--ds-space-150)',
                                    display: 'grid',
                                    gap: 'var(--ds-space-100)',
                                  }}
                                >
                                  <div className="ds-field" style={{ marginBottom: 0 }}>
                                    <label className="ds-label" htmlFor={`${formId}-${def.code}-photo-file`}>
                                      Fotografía (JPEG o PNG, máx. 5 MB)
                                    </label>
                                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                                      <input
                                        ref={inlineFileRef}
                                        id={`${formId}-${def.code}-photo-file`}
                                        type="file"
                                        accept="image/jpeg,image/png"
                                        className="ds-input"
                                        style={{ flex: '1 1 200px' }}
                                        disabled={busy}
                                        onChange={(e) => {
                                          if (inlineCameraRef.current) inlineCameraRef.current.value = '';
                                          setInlinePhotoFile(e.target.files?.[0] ?? null);
                                        }}
                                      />
                                      <input
                                        ref={inlineCameraRef}
                                        id={`${formId}-${def.code}-camera-file`}
                                        type="file"
                                        accept="image/jpeg,image/png"
                                        capture="environment"
                                        style={{ display: 'none' }}
                                        aria-label={`Tomar fotografía con cámara para ${def.code}`}
                                        disabled={busy}
                                        onChange={(e) => {
                                          if (inlineFileRef.current) inlineFileRef.current.value = '';
                                          setInlinePhotoFile(e.target.files?.[0] ?? null);
                                        }}
                                      />
                                      <button
                                        type="button"
                                        className="ds-btn ds-btn-sm ds-btn-secondary"
                                        disabled={busy}
                                        onClick={() => inlineCameraRef.current?.click()}
                                      >
                                        Usar cámara
                                      </button>
                                    </div>
                                    {inlinePhotoFile && (
                                      <span className="ds-help">
                                        Archivo seleccionado: {inlinePhotoFile.name} ({formatBytes(inlinePhotoFile.size)})
                                      </span>
                                    )}
                                  </div>
                                  <div className="ds-field" style={{ marginBottom: 0 }}>
                                    <label className="ds-label" htmlFor={`${formId}-${def.code}-photo-caption`}>
                                      Leyenda de la fotografía
                                    </label>
                                    <input
                                      id={`${formId}-${def.code}-photo-caption`}
                                      type="text"
                                      maxLength={300}
                                      className="ds-input"
                                      value={inlinePhotoCaption}
                                      disabled={busy}
                                      onChange={(e) => setInlinePhotoCaption(e.target.value)}
                                    />
                                  </div>
                                  <div>
                                    <button
                                      type="button"
                                      className="ds-btn ds-btn-sm ds-btn-primary"
                                      disabled={busy}
                                      onClick={() =>
                                        void uploadPhotoFile(
                                          inlinePhotoFile,
                                          inlinePhotoCaption,
                                          def.code,
                                          () => {
                                            setInlinePhotoCode(null);
                                            setInlinePhotoCaption('');
                                            setInlinePhotoFile(null);
                                            if (inlineFileRef.current) inlineFileRef.current.value = '';
                                            if (inlineCameraRef.current) inlineCameraRef.current.value = '';
                                          },
                                        )
                                      }
                                    >
                                      {uploadingPhoto
                                        ? 'Guardando foto...'
                                        : isOnline
                                          ? `Subir foto a ${def.code}`
                                          : `Guardar foto offline (${def.code})`}
                                    </button>
                                  </div>
                                </div>
                              )}

                              {linkedPhotos.length === 0 && (
                                <div className="ds-field" style={{ marginBottom: 0 }}>
                                  <label className="ds-label" htmlFor={`${formId}-${def.code}-no-photo`}>
                                    Si no hay foto para {def.code}, justifica la imposibilidad de toma fotográfica
                                  </label>
                                  <input
                                    id={`${formId}-${def.code}-no-photo`}
                                    type="text"
                                    className="ds-input"
                                    placeholder="Ejemplo: recinto cerrado sin autorización o restricción física."
                                    value={entry.noPhotoReason}
                                    disabled={isReadOnly || busy}
                                    onChange={(e) => setItemField(def.code, 'noPhotoReason', e.target.value)}
                                  />
                                </div>
                              )}
                            </div>
                          )}

                          {entry.status === 'NO_APLICA' && (
                            <div
                              className="ds-field"
                              style={{
                                marginTop: 'var(--ds-space-150)',
                                paddingTop: 'var(--ds-space-150)',
                                borderTop: '1px solid var(--ds-border-subtle)',
                                marginBottom: 0,
                              }}
                            >
                              <label className="ds-label" htmlFor={`${formId}-${def.code}-na-detail`}>
                                Motivo de no aplicación ({def.code})
                                <span className="ds-required"> *</span>
                              </label>
                              <input
                                id={`${formId}-${def.code}-na-detail`}
                                type="text"
                                className="ds-input"
                                placeholder="Indica por qué esta condición no aplica al establecimiento..."
                                value={entry.detail}
                                disabled={isReadOnly || busy}
                                onChange={(e) => setItemField(def.code, 'detail', e.target.value)}
                              />
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="ds-panel-body" style={{ display: 'grid', gap: 'var(--ds-space-250)' }}>
                <div>
                  <h2 className="ds-panel-title">Panel fotográfico y cierre de diligencia</h2>
                  <p className="ds-panel-subtitle">
                    Adjunta las evidencias fotográficas de la visita y registra la conformidad y constancia de entrega del acta.
                  </p>
                </div>

                {!isReadOnly && (
                  <div
                    style={{
                      border: '1px solid var(--ds-border)',
                      borderRadius: 'var(--ds-radius-md)',
                      padding: 'var(--ds-space-200)',
                      background: 'var(--ds-surface-subtle)',
                      display: 'grid',
                      gap: 'var(--ds-space-150)',
                    }}
                  >
                    <h3 style={{ fontSize: 'var(--ds-text-heading-xs)', fontWeight: 600, color: 'var(--ds-text)' }}>
                      Adjuntar fotografía al panel
                    </h3>
                    <div className="ds-field-grid">
                      <div className="ds-field" style={{ marginBottom: 0 }}>
                        <label className="ds-label" htmlFor={`${formId}-panel-item`}>
                          Ítem asociado (opcional)
                        </label>
                        <select
                          id={`${formId}-panel-item`}
                          className="ds-select"
                          value={panelUploadItemCode}
                          disabled={busy}
                          onChange={(e) => setPanelUploadItemCode(e.target.value)}
                        >
                          <option value="">Panel fotográfico general</option>
                          {INSPECTION_67_CATALOG.map((item) => (
                            <option key={item.code} value={item.code}>
                              {item.code} · {item.group}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="ds-field" style={{ marginBottom: 0 }}>
                        <label className="ds-label" htmlFor={`${formId}-panel-file`}>
                          Archivo de imagen (JPEG o PNG, máx. 5 MB)
                        </label>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                          <input
                            ref={panelFileRef}
                            id={`${formId}-panel-file`}
                            type="file"
                            accept="image/jpeg,image/png"
                            className="ds-input"
                            style={{ flex: '1 1 200px' }}
                            disabled={busy}
                            onChange={(e) => {
                              if (panelCameraRef.current) panelCameraRef.current.value = '';
                              setPanelUploadFile(e.target.files?.[0] ?? null);
                            }}
                          />
                          <input
                            ref={panelCameraRef}
                            id={`${formId}-panel-camera-file`}
                            type="file"
                            accept="image/jpeg,image/png"
                            capture="environment"
                            style={{ display: 'none' }}
                            aria-label="Tomar fotografía con cámara para el panel"
                            disabled={busy}
                            onChange={(e) => {
                              if (panelFileRef.current) panelFileRef.current.value = '';
                              setPanelUploadFile(e.target.files?.[0] ?? null);
                            }}
                          />
                          <button
                            type="button"
                            className="ds-btn ds-btn-sm ds-btn-secondary"
                            disabled={busy}
                            onClick={() => panelCameraRef.current?.click()}
                          >
                            Usar cámara
                          </button>
                        </div>
                        {panelUploadFile && (
                          <span className="ds-help">
                            Archivo seleccionado: {panelUploadFile.name} ({formatBytes(panelUploadFile.size)})
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="ds-field" style={{ marginBottom: 0 }}>
                      <label className="ds-label" htmlFor={`${formId}-panel-caption`}>
                        Descripción de la fotografía
                        <span className="ds-required"> *</span>
                      </label>
                      <input
                        id={`${formId}-panel-caption`}
                        type="text"
                        maxLength={300}
                        className="ds-input"
                        placeholder="Ejemplo: Vista general del tablero eléctrico principal."
                        value={panelUploadCaption}
                        disabled={busy}
                        onChange={(e) => setPanelUploadCaption(e.target.value)}
                      />
                    </div>

                    <div>
                      <button
                        type="button"
                        className="ds-btn ds-btn-md ds-btn-secondary"
                        disabled={busy}
                        onClick={() =>
                          void uploadPhotoFile(
                            panelUploadFile,
                            panelUploadCaption,
                            panelUploadItemCode,
                            () => {
                              setPanelUploadItemCode('');
                              setPanelUploadCaption('');
                              setPanelUploadFile(null);
                              if (panelFileRef.current) panelFileRef.current.value = '';
                              if (panelCameraRef.current) panelCameraRef.current.value = '';
                            },
                          )
                        }
                      >
                        <PlusIcon size={15} />
                        <span>
                          {uploadingPhoto
                            ? 'Guardando fotografía...'
                            : isOnline
                              ? 'Subir fotografía'
                              : 'Guardar fotografía offline'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {pendingPhotoOps.length > 0 && (
                  <div style={{ marginTop: 'var(--ds-space-200)' }}>
                    <h3
                      style={{
                        fontSize: 'var(--ds-text-heading-xs)',
                        fontWeight: 600,
                        color: 'var(--ds-text)',
                        marginBottom: 'var(--ds-space-100)',
                      }}
                    >
                      Fotografías en cola para sincronizar ({pendingPhotoOps.length})
                    </h3>
                    <ul className="ds-doc-list">
                      {pendingPhotoOps.map((op) => {
                        const isConflict = op.status === 'CONFLICTO';
                        const isError = op.status === 'ERROR';
                        return (
                          <li key={op.clientOperationId} className="ds-doc-item">
                            <div className="ds-doc-meta">
                              <strong>
                                {op.photo?.itemCode ? `[${op.photo.itemCode}] ` : '[Panel general] '}
                                {op.photo?.caption ?? 'Fotografía en espera'}
                              </strong>
                              <span>
                                {op.photo?.fileName ?? 'imagen'} ·{' '}
                                {formatBytes(op.photo?.size ?? 0)}
                                {op.conflictReason
                                  ? ` · ${op.conflictReason}`
                                  : op.errorMessage
                                    ? ` · ${op.errorMessage}`
                                    : ''}
                              </span>
                            </div>
                            <span
                              className={`ds-lozenge ${
                                isConflict || isError
                                  ? 'ds-lozenge-danger'
                                  : 'ds-lozenge-warning'
                              }`}
                            >
                              {isConflict
                                ? 'Conflicto'
                                : isError
                                  ? 'Error de sync'
                                  : 'Pendiente'}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                <div>
                  <h3 style={{ fontSize: 'var(--ds-text-heading-xs)', fontWeight: 600, color: 'var(--ds-text)', marginBottom: 'var(--ds-space-100)' }}>
                    Fotografías adjuntas ({photos.length})
                  </h3>
                  {photos.length === 0 ? (
                    <div className="ds-empty-state">
                      <h3>Sin fotografías cargadas todavía</h3>
                      <p>Adjunta al menos una fotografía en el panel o registra la imposibilidad justificada abajo.</p>
                    </div>
                  ) : (
                    <ul className="ds-doc-list">
                      {photos.map((photo) => (
                        <li key={photo.id} className="ds-doc-item">
                          <div className="ds-doc-meta">
                            <strong>
                              {photo.itemCode ? `[${photo.itemCode}] ` : '[Panel general] '}
                              {photo.caption}
                            </strong>
                            <span>
                              {photo.originalName} · {formatBytes(photo.size)}
                            </span>
                          </div>
                          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="ds-btn ds-btn-sm ds-btn-secondary"
                              disabled={downloadingPhotoId === photo.id}
                              onClick={() => void handleDownloadPhoto(photo)}
                            >
                              {downloadingPhotoId === photo.id ? 'Descargando...' : 'Descargar'}
                            </button>
                            {!isReadOnly && (
                              <button
                                type="button"
                                className="ds-btn ds-btn-sm ds-btn-outline"
                                aria-label={`Eliminar fotografía ${photo.originalName}`}
                                disabled={deletingPhotoId === photo.id || busy}
                                onClick={() => void handleDeletePhoto(photo.id)}
                              >
                                <XIcon size={14} />
                                <span>{deletingPhotoId === photo.id ? 'Eliminando...' : 'Quitar'}</span>
                              </button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {photos.length === 0 && (
                  <div className="ds-field" style={{ marginBottom: 0 }}>
                    <label className="ds-label" htmlFor={`${formId}-panel-no-photo`}>
                      Justificación de imposibilidad de toma fotográfica en la visita
                    </label>
                    <input
                      id={`${formId}-panel-no-photo`}
                      type="text"
                      className="ds-input"
                      placeholder="Indica el motivo técnico si no fue posible tomar fotografías..."
                      value={panelNoPhotoReason}
                      disabled={isReadOnly || busy}
                      onChange={(e) => setPanelNoPhotoReason(e.target.value)}
                    />
                  </div>
                )}

                <div className="ds-field-grid">
                  <div className="ds-field" style={{ marginBottom: 0 }}>
                    <label className="ds-label" htmlFor={`${formId}-result`}>
                      Resultado de la diligencia
                      <span className="ds-required"> *</span>
                    </label>
                    <select
                      id={`${formId}-result`}
                      className="ds-select"
                      value={result}
                      disabled={isReadOnly || busy}
                      onChange={(e) =>
                        setResult(e.target.value as 'CONFORME' | 'CON_OBSERVACIONES')
                      }
                    >
                      <option value="CONFORME" disabled={stats.noCumple > 0}>
                        Conforme (0 incumplimientos)
                      </option>
                      <option value="CON_OBSERVACIONES" disabled={stats.noCumple === 0}>
                        Con observaciones
                      </option>
                    </select>
                    <span className="ds-helper">
                      Se actualiza automáticamente según los ítems marcados como «No cumple».
                    </span>
                  </div>

                  <div className="ds-field" style={{ marginBottom: 0 }}>
                    <label className="ds-label" htmlFor={`${formId}-conformity`}>
                      Conformidad del administrado
                      <span className="ds-required"> *</span>
                    </label>
                    <select
                      id={`${formId}-conformity`}
                      className="ds-select"
                      value={applicantConformity}
                      disabled={isReadOnly || busy}
                      onChange={(e) =>
                        setApplicantConformity(e.target.value as '' | ApplicantConformity)
                      }
                    >
                      <option value="">Selecciona una opción</option>
                      <option value="CONFORME">Conforme con lo verificado</option>
                      <option value="DISCONFORME">Disconforme con el acta</option>
                      <option value="NO_PRESENTE">Administrado no presente</option>
                    </select>
                  </div>

                  <div className="ds-field" style={{ marginBottom: 0 }}>
                    <label className="ds-label" htmlFor={`${formId}-delivery`}>
                      Constancia de entrega del acta
                      <span className="ds-required"> *</span>
                    </label>
                    <select
                      id={`${formId}-delivery`}
                      className="ds-select"
                      value={deliveryReceiptStatus}
                      disabled={isReadOnly || busy}
                      onChange={(e) =>
                        setDeliveryReceiptStatus(e.target.value as '' | DeliveryReceiptStatus)
                      }
                    >
                      <option value="">Selecciona una opción</option>
                      <option value="ENTREGADO">Acta entregada al administrado</option>
                      <option value="IMPOSIBLE_ENTREGAR">Imposible obtener cargo de entrega</option>
                    </select>
                  </div>
                </div>

                {deliveryReceiptStatus === 'IMPOSIBLE_ENTREGAR' && (
                  <div className="ds-field" style={{ marginBottom: 0 }}>
                    <label className="ds-label" htmlFor={`${formId}-delivery-note`}>
                      Motivo de imposibilidad de entrega
                      <span className="ds-required"> *</span>
                    </label>
                    <input
                      id={`${formId}-delivery-note`}
                      type="text"
                      className="ds-input"
                      placeholder="Describe por qué no se pudo recabar la firma o entregar el acta..."
                      value={deliveryReceiptNote}
                      disabled={isReadOnly || busy}
                      onChange={(e) => setDeliveryReceiptNote(e.target.value)}
                    />
                  </div>
                )}

                {result === 'CON_OBSERVACIONES' && !request?.observationLifting && (
                  stats.noCumpleRelevant > 0 ? (
                    <div className="ds-banner ds-banner-warning" role="status">
                      <AlertCircleIcon size={16} className="ds-banner-icon" />
                      <span>
                        Se registraron {stats.noCumpleRelevant} incumplimiento(s) relevante(s) en riesgo (K01–K51).
                        Conforme al Art. 23 del D.S. N.° 002-2018-PCM no procede apertura de levantamiento de observaciones menores.
                      </span>
                    </div>
                  ) : stats.noCumpleMinor > 0 ? (
                    <div
                      style={{
                        padding: 'var(--ds-space-150)',
                        border: '1px solid var(--ds-border)',
                        borderRadius: 'var(--ds-radius-md)',
                        background: 'var(--ds-surface-subtle)',
                      }}
                    >
                      <label
                        htmlFor={`${formId}-open-lifting`}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '10px',
                          cursor: isReadOnly || busy ? 'not-allowed' : 'pointer',
                          fontWeight: 600,
                          fontSize: 'var(--ds-text-body-sm)',
                        }}
                      >
                        <input
                          id={`${formId}-open-lifting`}
                          type="checkbox"
                          checked={openLifting}
                          disabled={isReadOnly || busy}
                          onChange={(e) => setOpenLifting(e.target.checked)}
                          style={{ marginTop: '2px' }}
                        />
                        <span>
                          Abrir levantamiento de observaciones menores (K52–K67) directamente al finalizar la visita
                        </span>
                      </label>
                      <p className="ds-helper" style={{ marginTop: '6px' }}>
                        Oportunidad única para el administrado ({stats.noCumpleMinor} observación(es) menor(es) no relevante(s) en riesgo). Si no la abres aquí, el funcionario podrá abrirla desde el dictamen tras el informe técnico.
                      </p>
                      {openLifting && (
                        <div className="ds-field" style={{ marginTop: '10px', marginBottom: 0, maxWidth: '280px' }}>
                          <label className="ds-label" htmlFor={`${formId}-lifting-days`}>
                            Plazo de levantamiento (días hábiles)
                          </label>
                          <select
                            id={`${formId}-lifting-days`}
                            className="ds-select"
                            value={liftingBusinessDays}
                            disabled={isReadOnly || busy}
                            onChange={(e) => setLiftingBusinessDays(Number(e.target.value))}
                          >
                            <option value={1}>1 día hábil</option>
                            <option value={2}>2 días hábiles (recomendado)</option>
                            <option value={3}>3 días hábiles (máximo legal)</option>
                          </select>
                        </div>
                      )}
                    </div>
                  ) : null
                )}

                <div className="ds-field" style={{ marginBottom: 0 }}>
                  <label className="ds-label" htmlFor={`${formId}-observation`}>
                    Conclusión y comentario técnico final del inspector
                    <span className="ds-required"> *</span>
                  </label>
                  <textarea
                    id={`${formId}-observation`}
                    className="ds-textarea"
                    rows={3}
                    placeholder="Resume los hallazgos principales, plazo recomendado o conformidad general..."
                    value={observation}
                    disabled={isReadOnly || busy}
                    onChange={(e) => setObservation(e.target.value)}
                  />
                </div>
              </div>
            )}

            {!isReadOnly && (
              <div className="ds-panel-footer">
                <button
                  type="button"
                  className="ds-btn ds-btn-md ds-btn-secondary"
                  onClick={() => void handleSaveDraft()}
                  disabled={busy}
                >
                  {savingDraft ? 'Guardando borrador...' : 'Guardar borrador'}
                </button>
                <button
                  type="submit"
                  className="ds-btn ds-btn-md ds-btn-primary"
                  disabled={busy}
                >
                  {submittingFinal ? 'Finalizando visita...' : 'Finalizar visita'}
                </button>
              </div>
            )}
          </section>
        </form>
      ) : null}

      <Modal
        isOpen={isSuspendOpen && Boolean(request?.activeVisit)}
        onClose={() => {
          if (!suspending) setIsSuspendOpen(false);
        }}
        size="md"
        busy={suspending}
        title="Suspender visita en campo (Art. 12 · D.S. N.° 002-2018-PCM)"
        subtitle="Se emitirá el acta de suspensión y se conservarán tus respuestas y fotografías sin reiniciar los plazos legales."
        footer={
          <>
            <button
              type="button"
              className="ds-btn ds-btn-md ds-btn-secondary"
              onClick={() => setIsSuspendOpen(false)}
              disabled={suspending}
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="suspend-visit-modal-form"
              className="ds-btn ds-btn-md ds-btn-primary"
              disabled={suspending}
              aria-busy={suspending}
            >
              {suspending ? 'Registrando suspensión...' : 'Confirmar suspensión y emitir acta'}
            </button>
          </>
        }
      >
        <form id="suspend-visit-modal-form" onSubmit={handleSuspendVisit}>
          <div className="ds-field">
            <label htmlFor="suspend-visit-cause" className="ds-label">
              Causal legal de suspensión <span className="ds-required" aria-hidden="true">*</span>
            </label>
            <select
              id="suspend-visit-cause"
              className="ds-select"
              value={suspendCause}
              disabled={suspending}
              onChange={(e) => setSuspendCause(e.target.value as VisitSuspensionCause)}
            >
              <option value="AUSENCIA_ADMINISTRADO">
                Ausencia del administrado o persona designada (2 días hábiles; reincidencia deniega)
              </option>
              <option value="COMPLEJIDAD_ESTABLECIMIENTO">
                Complejidad del establecimiento (continuación dentro de 2 días hábiles)
              </option>
              <option value="IMPEDIMENTO_VERIFICACION">
                Impedimento de acceso o verificación (reprogramación única dentro de 2 días hábiles)
              </option>
              <option value="CASO_FORTUITO_FUERZA_MAYOR">
                Caso fortuito o fuerza mayor (reanudación con comunicación al cesar el hecho)
              </option>
            </select>
          </div>

          <div className="ds-field" style={{ marginBottom: 0 }}>
            <label htmlFor="suspend-visit-detail" className="ds-label">
              Descripción y sustento técnico de los hechos <span className="ds-required" aria-hidden="true">*</span>
            </label>
            <textarea
              id="suspend-visit-detail"
              className="ds-textarea"
              required
              minLength={10}
              rows={4}
              disabled={suspending}
              value={suspendDetail}
              onChange={(e) => setSuspendDetail(e.target.value)}
              placeholder="Detalla lo verificado en el establecimiento, hora de ocurrencia y condiciones que impiden concluir en esta jornada (mínimo 10 caracteres)..."
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
