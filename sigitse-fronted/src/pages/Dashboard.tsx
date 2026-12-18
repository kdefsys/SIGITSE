import React, { useCallback, useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { useAuth } from '../context/auth-context';
import api from '../api/axios';
import { errorMessage } from '../api/error-message';
import { Role } from '../types';
import { ACADEMIC_WATERMARK } from '../academic-notice';
import type { AdminUser, ApplicantProfile, ItseRequest, User } from '../types';
import {
  getBrowserOfflineStore,
  type DownloadedInspectionRecord,
  type PendingSyncOperation,
} from '../utils/offline-inspection-store';
import { syncRequestOperations } from '../utils/offline-sync-engine';
import { axiosOfflineSyncTransport } from '../utils/offline-sync-transport';

import { CreateRequestModal } from '../components/CreateRequestModal';
import { ClassifyRiskModal } from '../components/ClassifyRiskModal';
import { CompleteSubmissionModal } from '../components/CompleteSubmissionModal';
import { DocumentRequirementModal } from '../components/DocumentRequirementModal';
import { ResolveDocumentRequirementModal } from '../components/ResolveDocumentRequirementModal';
import { RespondDocumentRequirementModal } from '../components/RespondDocumentRequirementModal';
import { ReviewModal } from '../components/ReviewModal';
import { SubsanationModal } from '../components/SubsanationModal';
import { VerifyLiftingModal } from '../components/VerifyLiftingModal';
import { InspectionWorkspaceView } from '../components/InspectionWorkspaceView';
import { AssignInspectorModal } from '../components/AssignInspectorModal';
import { RequestDetailView } from '../components/RequestDetailView';
import { MyProfile } from '../components/MyProfile';
import { CitizenRequestsView } from '../components/CitizenRequestsView';
import { FuncionarioInboxView } from '../components/FuncionarioInboxView';
import { InspectorInboxView } from '../components/InspectorInboxView';
import {
  AlertCircleIcon,
  CheckIcon,
  FileEditIcon,
  FileTextIcon,
  LogOutIcon,
  MenuIcon,
  PlusIcon,
  ShieldIcon,
  UserIcon,
  UsersIcon,
} from '../components/ui/Icons';

const UNEXPECTED_API_RESPONSE_MESSAGE =
  'La API devolvió una respuesta inesperada. Verifica que el backend de SIGITSE esté activo y recarga la página.';

function assertArrayResponse<T>(data: unknown): T[] {
  if (!Array.isArray(data)) {
    throw new Error(UNEXPECTED_API_RESPONSE_MESSAGE);
  }
  return data as T[];
}

function isNetworkOfflineError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  return isAxiosError(error) && !error.response;
}

function groupOfflineRecords(
  records: DownloadedInspectionRecord[],
): Record<number, DownloadedInspectionRecord> {
  const mapped: Record<number, DownloadedInspectionRecord> = {};
  for (const record of records) {
    mapped[record.requestId] = record;
  }
  return mapped;
}

function groupOfflineOperations(
  operations: PendingSyncOperation[],
): Record<number, PendingSyncOperation[]> {
  const mapped: Record<number, PendingSyncOperation[]> = {};
  for (const op of operations) {
    if (!mapped[op.requestId]) {
      mapped[op.requestId] = [];
    }
    mapped[op.requestId].push(op);
  }
  return mapped;
}

function isValidApplicantProfile(data: unknown): data is ApplicantProfile {
  return (
    typeof data === 'object' &&
    data !== null &&
    !Array.isArray(data) &&
    typeof (data as Partial<ApplicantProfile>).email === 'string'
  );
}

const ROLE_LABELS: Record<User['role'], string> = {
  [Role.ADMINISTRADO]: 'Administrado',
  [Role.INSPECTOR]: 'Inspector',
  [Role.FUNCIONARIO]: 'Funcionario',
  [Role.ADMIN]: 'Administrador',
};

export const Dashboard: React.FC = () => {
  const { user, logout, updateUser } = useAuth();
  const [activeView, setActiveView] = useState<'requests' | 'drafts' | 'users' | 'profile'>(
    user?.role === Role.ADMIN ? 'users' : 'requests',
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [requests, setRequests] = useState<ItseRequest[]>([]);
  const [drafts, setDrafts] = useState<ItseRequest[]>([]);
  const [loadingDrafts, setLoadingDrafts] = useState(() => user?.role === Role.ADMINISTRADO);
  const [draftsError, setDraftsError] = useState('');
  const [requestsError, setRequestsError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(() => user?.role === Role.ADMIN);
  const [usersError, setUsersError] = useState('');
  const [usersNotice, setUsersNotice] = useState('');
  const [profile, setProfile] = useState<ApplicantProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileError, setProfileError] = useState('');
  const [updatingUserId, setUpdatingUserId] = useState<number | null>(null);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedDraft, setSelectedDraft] = useState<ItseRequest | null>(null);
  const [selectedClassifyRequest, setSelectedClassifyRequest] = useState<ItseRequest | null>(null);
  const [selectedCompleteRequest, setSelectedCompleteRequest] = useState<ItseRequest | null>(null);
  const [selectedDocRequirementRequest, setSelectedDocRequirementRequest] = useState<ItseRequest | null>(null);
  const [selectedRespondDocRequest, setSelectedRespondDocRequest] = useState<ItseRequest | null>(null);
  const [selectedResolveDocRequest, setSelectedResolveDocRequest] = useState<ItseRequest | null>(null);
  const [selectedReviewRequest, setSelectedReviewRequest] = useState<ItseRequest | null>(null);
  const [selectedSubsanateRequest, setSelectedSubsanateRequest] = useState<ItseRequest | null>(null);
  const [selectedVerifyLiftingId, setSelectedVerifyLiftingId] = useState<number | null>(null);
  const [selectedInspectionResultId, setSelectedInspectionResultId] = useState<number | null>(null);
  const [selectedAssignRequest, setSelectedAssignRequest] = useState<ItseRequest | null>(null);
  const [selectedDetailId, setSelectedDetailId] = useState<number | null>(null);
  const [generatingReportId, setGeneratingReportId] = useState<number | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [offlineRecords, setOfflineRecords] = useState<Record<number, DownloadedInspectionRecord>>(
    {},
  );
  const [offlineOpsByRequest, setOfflineOpsByRequest] = useState<
    Record<number, PendingSyncOperation[]>
  >({});
  const [downloadingOfflineId, setDownloadingOfflineId] = useState<number | null>(null);
  const [syncingRequestId, setSyncingRequestId] = useState<number | null>(null);
  const syncInFlightRef = useRef<Set<number>>(new Set());
  const selectedInspectionIdRef = useRef<number | null>(selectedInspectionResultId);
  useEffect(() => {
    selectedInspectionIdRef.current = selectedInspectionResultId;
  }, [selectedInspectionResultId]);

  const refreshOfflineSnapshot = useCallback(async (userId: number) => {
    const store = getBrowserOfflineStore();
    const [visits, operations] = await Promise.all([
      store.listDownloadedVisits(userId),
      store.listOperationsByUser(userId),
    ]);
    setOfflineRecords(groupOfflineRecords(visits));
    setOfflineOpsByRequest(groupOfflineOperations(operations));
  }, []);

  const fetchRequests = useCallback(
    async (notice?: string, options?: { showLoading?: boolean }) => {
      if (notice) setActionNotice(notice);
      if (options?.showLoading) setLoading(true);
      setRequestsError('');
    try {
      const response = await api.get<ItseRequest[]>('/itse');
      setRequests(assertArrayResponse<ItseRequest>(response.data));
      setIsOnline(true);
      if (user?.role === Role.INSPECTOR) {
        const store = getBrowserOfflineStore();
        await store.purgeExpiredDownloadedVisits();
        await refreshOfflineSnapshot(user.id);
      }
    } catch (err) {
      if (user?.role === Role.INSPECTOR && isNetworkOfflineError(err)) {
        setIsOnline(false);
        const store = getBrowserOfflineStore();
        const cached = await store.listDownloadedVisits(user.id);
        await refreshOfflineSnapshot(user.id);
        if (cached.length > 0) {
          setRequests(cached.map((record) => record.request));
          setRequestsError('');
        } else {
          setRequests([]);
          setRequestsError(
            'Sin conexión a internet y sin inspecciones descargadas localmente.',
          );
        }
        return;
      }
      console.error('Error al cargar solicitudes', err);
      setRequestsError(
        err instanceof Error && err.message === UNEXPECTED_API_RESPONSE_MESSAGE
          ? UNEXPECTED_API_RESPONSE_MESSAGE
          : 'No se pudieron cargar los expedientes. Verifica tu conexión.',
      );
    } finally {
      setLoading(false);
    }
  }, [refreshOfflineSnapshot, user]);

  const fetchDrafts = async () => {
    setDraftsError('');
    try {
      const response = await api.get<ItseRequest[]>('/itse/drafts');
      setDrafts(assertArrayResponse<ItseRequest>(response.data));
    } catch (error) {
      if (error instanceof Error && error.message === UNEXPECTED_API_RESPONSE_MESSAGE) {
        setDraftsError(UNEXPECTED_API_RESPONSE_MESSAGE);
        return;
      }
      const message = isAxiosError<{ message?: string | string[] }>(error)
        ? error.response?.data?.message
        : undefined;
      setDraftsError(
        Array.isArray(message) ? message.join('. ') : (message ?? 'No se pudieron cargar los borradores.'),
      );
    }
  };

  const refreshAdministradoData = async (notice?: string) => {
    if (notice) setActionNotice(notice);
    await Promise.all([fetchRequests(), fetchDrafts()]);
  };

  const fetchProfile = useCallback(async (options?: { showLoading?: boolean }) => {
    if (options?.showLoading) {
      setLoadingProfile(true);
    }
    setProfileError('');
    try {
      const response = await api.get<ApplicantProfile>('/users/me');
      if (!isValidApplicantProfile(response.data)) {
        throw new Error(UNEXPECTED_API_RESPONSE_MESSAGE);
      }
      setProfile(response.data);
      setProfileError('');
    } catch (err) {
      setProfileError(
        err instanceof Error && err.message === UNEXPECTED_API_RESPONSE_MESSAGE
          ? UNEXPECTED_API_RESPONSE_MESSAGE
          : 'No se pudo cargar el perfil.',
      );
    } finally {
      setLoadingProfile(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const loadRequests = async () => {
      setLoading(true);
      setRequestsError('');
      setDraftsError('');
      setUsersError('');
      if (user?.role === Role.ADMIN) {
        setLoadingUsers(true);
      }
      if (user?.role === Role.ADMINISTRADO) {
        setLoadingDrafts(true);
      }
      const profilePromise = fetchProfile({ showLoading: true });
      try {
        if (user?.role === Role.ADMIN) {
          const response = await api.get<AdminUser[]>('/admin/users');
          const list = assertArrayResponse<AdminUser>(response.data);
          if (active) setUsers(list);
        } else if (user?.role === Role.ADMINISTRADO) {
          const [reqResponse, draftResponse] = await Promise.all([
            api.get<ItseRequest[]>('/itse'),
            api.get<ItseRequest[]>('/itse/drafts'),
          ]);
          const list = assertArrayResponse<ItseRequest>(reqResponse.data);
          const draftList = assertArrayResponse<ItseRequest>(draftResponse.data);
          if (active) {
            setRequests(list);
            setDrafts(draftList);
          }
        } else {
          const response = await api.get<ItseRequest[]>('/itse');
          const list = assertArrayResponse<ItseRequest>(response.data);
          if (active) setRequests(list);
          if (user?.role === Role.INSPECTOR) {
            const store = getBrowserOfflineStore();
            await store.purgeExpiredDownloadedVisits();
            if (active) {
              await refreshOfflineSnapshot(user.id);
            }
          }
        }
        await profilePromise;
      } catch (error) {
        if (!active) return;
        if (user?.role === Role.INSPECTOR && isNetworkOfflineError(error)) {
          setIsOnline(false);
          const store = getBrowserOfflineStore();
          const cached = await store.listDownloadedVisits(user.id);
          if (active) {
            await refreshOfflineSnapshot(user.id);
            setRequests(cached.map((record) => record.request));
            if (cached.length === 0) {
              setRequestsError(
                'Sin conexión a internet y sin inspecciones descargadas localmente.',
              );
            }
          }
          return;
        }
        const contractError =
          error instanceof Error && error.message === UNEXPECTED_API_RESPONSE_MESSAGE
            ? UNEXPECTED_API_RESPONSE_MESSAGE
            : null;
        if (user?.role === Role.ADMIN) {
          setUsersError(contractError ?? 'No se pudo cargar la lista de usuarios.');
        } else {
          setRequestsError(contractError ?? 'No se pudieron cargar los expedientes.');
          if (user?.role === Role.ADMINISTRADO) {
            setDraftsError(contractError ?? 'No se pudieron cargar los borradores.');
          }
        }
        console.error('Error al cargar datos iniciales', error);
      } finally {
        if (active) {
          setLoading(false);
          setLoadingUsers(false);
          setLoadingDrafts(false);
        }
      }
    };

    void loadRequests();
    return () => {
      active = false;
    };
  }, [fetchProfile, refreshOfflineSnapshot, user?.id, user?.role]);

  const handleDownloadOffline = async (requestId: number) => {
    if (!user || user.role !== Role.INSPECTOR) return;
    setDownloadingOfflineId(requestId);
    setRequestsError('');
    setActionNotice('');
    try {
      const { data } = await api.get<ItseRequest>(`/itse/${requestId}`);
      await getBrowserOfflineStore().saveDownloadedVisit(data, user.id);
      await refreshOfflineSnapshot(user.id);
      setActionNotice(
        `Inspección ${data.expedienteNumber ?? `#${requestId}`} descargada para uso sin conexión.`,
      );
    } catch (error) {
      setRequestsError(errorMessage(error, 'No se pudo descargar la visita para trabajo offline.'));
    } finally {
      setDownloadingOfflineId(null);
    }
  };

  const handleSyncOfflineRequest = useCallback(
    async (requestId: number, options?: { silent?: boolean }) => {
      if (!user || user.role !== Role.INSPECTOR) return;
      if (syncInFlightRef.current.has(requestId)) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (!options?.silent) {
          setRequestsError('Sin conexión a internet. Recupera conectividad para sincronizar.');
        }
        return;
      }

      syncInFlightRef.current.add(requestId);
      setSyncingRequestId(requestId);
      if (!options?.silent) {
        setRequestsError('');
        setActionNotice('');
      }
      try {
        const summary = await syncRequestOperations({
          requestId,
          userId: user.id,
          store: getBrowserOfflineStore(),
          transport: axiosOfflineSyncTransport,
          extractError: (err) => errorMessage(err, 'No se pudo sincronizar la operación local.'),
        });
        await refreshOfflineSnapshot(user.id);
        await fetchRequests();

        if (summary.conflictCount > 0) {
          setRequestsError(
            `Conflicto detectado en expediente #${requestId}: ${summary.conflictReasons[0] ?? 'Operación puesta en cuarentena.'}`,
          );
        } else if (summary.errorCount > 0) {
          setRequestsError(
            summary.errors[0] ?? `Error al sincronizar el expediente #${requestId}.`,
          );
        } else if (summary.appliedCount > 0) {
          setActionNotice(
            `Expediente #${requestId}: ${summary.appliedCount} ${summary.appliedCount === 1 ? 'operación sincronizada' : 'operaciones sincronizadas'} con el servidor.`,
          );
        }
      } finally {
        syncInFlightRef.current.delete(requestId);
        setSyncingRequestId((current) => (current === requestId ? null : current));
      }
    },
    [fetchRequests, refreshOfflineSnapshot, user],
  );

  useEffect(() => {
    const handleOffline = () => {
      setIsOnline(false);
      if (user?.role === Role.INSPECTOR) {
        void refreshOfflineSnapshot(user.id);
      }
    };

    const handleOnline = () => {
      setIsOnline(true);
      if (user?.role !== Role.INSPECTOR) return;
      void (async () => {
        const store = getBrowserOfflineStore();
        const ops = await store.listOperationsByUser(user.id);
        const pendingIds = Array.from(
          new Set(
            ops
              .filter((op) => op.status === 'PENDIENTE' || op.status === 'ERROR')
              .map((op) => op.requestId),
          ),
        );
        for (const reqId of pendingIds) {
          if (reqId === selectedInspectionIdRef.current) continue;
          await handleSyncOfflineRequest(reqId, { silent: true });
        }
        await refreshOfflineSnapshot(user.id);
        await fetchRequests();
      })();
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [fetchRequests, handleSyncOfflineRequest, refreshOfflineSnapshot, user]);

  const fetchUsers = async () => {
    setLoadingUsers(true);
    setUsersError('');
    try {
      const response = await api.get<AdminUser[]>('/admin/users');
      setUsers(assertArrayResponse<AdminUser>(response.data));
    } catch (error) {
      if (error instanceof Error && error.message === UNEXPECTED_API_RESPONSE_MESSAGE) {
        setUsersError(UNEXPECTED_API_RESPONSE_MESSAGE);
      } else if (isAxiosError<{ message?: string | string[] }>(error)) {
        const message = error.response?.data?.message;
        setUsersError(
          Array.isArray(message) ? message.join('. ') : (message ?? 'No se pudo cargar la lista de usuarios.'),
        );
      } else {
        setUsersError('No se pudo cargar la lista de usuarios.');
      }
    } finally {
      setLoadingUsers(false);
    }
  };

  const changeUserRole = async (target: AdminUser, role: User['role']) => {
    setUpdatingUserId(target.id);
    setUsersError('');
    setUsersNotice('');
    try {
      const response = await api.patch<AdminUser>(`/admin/users/${target.id}/role`, { role });
      setUsers((currentUsers) =>
        currentUsers.map((currentUser) => (currentUser.id === target.id ? response.data : currentUser)),
      );
      setUsersNotice('El cambio se aplica de inmediato; recarga o inicia sesión nuevamente para actualizar el panel.');
    } catch (error) {
      setUsersError(
        isAxiosError<{ message?: string | string[] }>(error)
          ? Array.isArray(error.response?.data?.message)
            ? error.response.data.message.join('. ')
            : (error.response?.data?.message ?? 'No se pudo actualizar el rol.')
          : 'No se pudo actualizar el rol.',
      );
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleGenerateTechnicalReport = async (req: ItseRequest) => {
    setGeneratingReportId(req.id);
    setRequestsError('');
    setActionNotice('');
    try {
      await api.post(`/itse/${req.id}/technical-report`);
      await fetchRequests('Informe técnico y panel fotográfico emitidos.');
    } catch (error) {
      setRequestsError(errorMessage(error, 'No se pudo generar el informe técnico.'));
    } finally {
      setGeneratingReportId(null);
    }
  };

  const switchView = (view: 'requests' | 'drafts' | 'users' | 'profile') => {
    setActiveView(view);
    setSelectedDetailId(null);
    setSelectedInspectionResultId(null);
    setMobileMenuOpen(false);
    if (view === 'users') void fetchUsers();
    if (view === 'profile') void fetchProfile({ showLoading: !profile });
  };

  const profileComplete = Boolean(
    profile?.documentType && profile.documentNumber && profile.address && profile.phone && profile.phoneCountry,
  );

  const openNewDraft = () => {
    if (loadingProfile && !profile) return;
    if (!profileComplete) {
      switchView('profile');
      setProfileError('Completa tus datos en «Mi cuenta» antes de crear una solicitud.');
      return;
    }
    setSelectedDraft(null);
    setIsCreateOpen(true);
  };

  const openDraftEditor = (draft: ItseRequest) => {
    if (loadingProfile && !profile) return;
    if (!profileComplete) {
      switchView('profile');
      setProfileError('Completa tus datos en «Mi cuenta» antes de editar la solicitud.');
      return;
    }
    setSelectedDraft(draft);
    setIsCreateOpen(true);
  };

  const saveProfile = (nextProfile: ApplicantProfile) => {
    setProfile(nextProfile);
    setProfileError('');
    setActionNotice('Datos personales actualizados.');
    if (user) updateUser({ ...user, name: nextProfile.name });
  };

  const pageTitle =
    activeView === 'users'
      ? 'Gestión de usuarios'
      : activeView === 'drafts'
        ? 'Mis borradores'
        : activeView === 'profile'
          ? 'Mi cuenta'
          : user?.role === Role.FUNCIONARIO
            ? 'Bandeja de expedientes ITSE'
            : user?.role === Role.ADMINISTRADO
              ? 'Mis trámites ITSE'
              : 'Inspecciones asignadas';

  const pageSubtitle =
    activeView === 'users'
      ? 'Consulta las cuentas registradas y administra sus roles.'
      : activeView === 'drafts'
        ? 'Continúa completando tus solicitudes antes de enviarlas a clasificación de riesgo.'
        : activeView === 'profile'
          ? 'Consulta y actualiza tus datos personales de contacto.'
          : user?.role === Role.FUNCIONARIO
            ? 'Clasifica riesgos (Anexo 3), asigna inspectores y emite dictámenes dentro del plazo legal.'
            : user?.role === Role.ADMINISTRADO
              ? 'Sigue el estado paso a paso de tus solicitudes en la Municipalidad Distrital de San Miguel.'
              : 'Registra el acta de verificación (Anexo 6a), adjunta evidencias fotográficas y genera el informe técnico.';

  return (
    <div className="ds-workspace">
      <header className="ds-shell-header">
        <div className="ds-shell-inner ds-shell-inner-fluid">
          <div className="ds-shell-left">
            <button
              type="button"
              className="ds-shell-menu-btn"
              aria-expanded={mobileMenuOpen}
              aria-label="Abrir navegación"
              onClick={() => setMobileMenuOpen((open) => !open)}
            >
              <MenuIcon size={16} />
            </button>
            <button
              type="button"
              className="ds-shell-brand"
              onClick={() => switchView(user?.role === Role.ADMIN ? 'users' : 'requests')}
            >
              <ShieldIcon size={18} className="ds-shell-brand-icon" />
              <span>SIGITSE</span>
            </button>
            <span className="ds-shell-divider" aria-hidden="true" />
            <span className="ds-shell-context">Municipalidad Distrital de San Miguel · ITSE</span>
          </div>

          <div className="ds-shell-user">
            <div className="ds-shell-user-meta">
              <span className="ds-shell-user-email" title={user?.email}>
                {user?.email}
              </span>
              {user && <span className="ds-shell-tag">{ROLE_LABELS[user.role]}</span>}
            </div>
            <button type="button" className="ds-shell-btn" onClick={logout} style={{ gap: '6px' }}>
              <LogOutIcon size={14} />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </div>
      </header>

      <div className="ds-workspace-body">
        {mobileMenuOpen && (
          <div className="ds-sidenav-backdrop" onClick={() => setMobileMenuOpen(false)} aria-hidden="true" />
        )}

        <aside
          className={`ds-sidenav ${mobileMenuOpen ? 'ds-sidenav-open' : ''}`}
          aria-label="Navegación principal"
        >
          <div className="ds-sidenav-section">Navegación</div>
          <nav style={{ flex: 1 }}>
            <ul className="ds-sidenav-list">
              {user?.role !== Role.ADMIN && user?.role !== Role.ADMINISTRADO && (
                <li>
                  <button
                    type="button"
                    className={`ds-sidenav-link ${activeView === 'requests' ? 'ds-sidenav-link-active' : ''}`}
                    onClick={() => switchView('requests')}
                  >
                    <FileTextIcon size={16} />
                    <span>Solicitudes ITSE</span>
                    {requests.length > 0 && <span className="ds-sidenav-count">{requests.length}</span>}
                  </button>
                </li>
              )}
              {user?.role === Role.ADMINISTRADO && (
                <>
                  <li>
                    <button
                      type="button"
                      className={`ds-sidenav-link ${activeView === 'requests' ? 'ds-sidenav-link-active' : ''}`}
                      onClick={() => switchView('requests')}
                    >
                      <FileTextIcon size={16} />
                      <span>Mis solicitudes</span>
                      {requests.length > 0 && <span className="ds-sidenav-count">{requests.length}</span>}
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      className={`ds-sidenav-link ${activeView === 'drafts' ? 'ds-sidenav-link-active' : ''}`}
                      onClick={() => switchView('drafts')}
                    >
                      <FileEditIcon size={16} />
                      <span>Mis borradores</span>
                      {drafts.length > 0 && <span className="ds-sidenav-count">{drafts.length}</span>}
                    </button>
                  </li>
                </>
              )}
              {user?.role === Role.ADMIN && (
                <li>
                  <button
                    type="button"
                    className={`ds-sidenav-link ${activeView === 'users' ? 'ds-sidenav-link-active' : ''}`}
                    onClick={() => switchView('users')}
                  >
                    <UsersIcon size={16} />
                    <span>Gestión de usuarios</span>
                  </button>
                </li>
              )}
              <li>
                <button
                  type="button"
                  className={`ds-sidenav-link ${activeView === 'profile' ? 'ds-sidenav-link-active' : ''}`}
                  onClick={() => switchView('profile')}
                >
                  <UserIcon size={16} />
                  <span>Mi cuenta</span>
                </button>
              </li>
            </ul>
          </nav>

          <div className="ds-sidenav-footer">
            {user && (
              <div style={{ marginBottom: '6px', color: 'var(--ds-text-subtle)', fontWeight: 500, overflowWrap: 'anywhere' }}>
                {user.email} · {ROLE_LABELS[user.role]}
              </div>
            )}
            <p>{ACADEMIC_WATERMARK}</p>
          </div>
        </aside>

        <main className="ds-workspace-main">
          {selectedDetailId !== null ? (
            <RequestDetailView
              key={selectedDetailId}
              requestId={selectedDetailId}
              onBack={() => setSelectedDetailId(null)}
            />
          ) : selectedInspectionResultId !== null ? (
            <InspectionWorkspaceView
              key={selectedInspectionResultId}
              requestId={selectedInspectionResultId}
              onBack={() => {
                setSelectedInspectionResultId(null);
                void fetchRequests();
                if (user?.role === Role.INSPECTOR) {
                  void refreshOfflineSnapshot(user.id);
                }
              }}
              onSynced={() => {
                void fetchRequests();
                if (user?.role === Role.INSPECTOR) {
                  void refreshOfflineSnapshot(user.id);
                }
              }}
              onCompleted={() =>
                fetchRequests('Inspección técnica (CAT-ITSE-POST-2018) finalizada correctamente.')
              }
            />
          ) : (
            <>
              <header className="ds-page-header">
                <div>
                  <h1 className="ds-page-title">{pageTitle}</h1>
                  <p className="ds-page-subtitle">{pageSubtitle}</p>
                </div>
                {user?.role === Role.ADMINISTRADO && (activeView === 'requests' || activeView === 'drafts') && (
                  <button
                    type="button"
                    className="ds-btn ds-btn-md ds-btn-primary"
                    disabled={loadingProfile && !profile}
                    onClick={openNewDraft}
                  >
                    <PlusIcon size={15} /> Nuevo borrador
                  </button>
                )}
              </header>

              {actionNotice && (
                <div
                  className="ds-banner ds-banner-success"
                  role="status"
                  style={{ justifyContent: 'space-between', alignItems: 'center' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--ds-space-100)' }}>
                    <CheckIcon size={16} className="ds-banner-icon" />
                    <span>{actionNotice}</span>
                  </div>
                  <button type="button" className="ds-btn ds-btn-subtle ds-btn-sm" onClick={() => setActionNotice('')}>
                    Ocultar
                  </button>
                </div>
              )}

              {activeView === 'profile' ? (
            <>
              {profileError && (
                <div className="ds-banner ds-banner-danger" role="alert">
                  <AlertCircleIcon size={16} className="ds-banner-icon" />
                  <span>{profileError}</span>
                </div>
              )}
              {loadingProfile && !profile ? (
                <div className="ds-panel" role="status" aria-live="polite">
                  <div className="ds-panel-body">
                    <p style={{ color: 'var(--ds-text-subtlest)' }}>Cargando datos de tu cuenta...</p>
                  </div>
                </div>
              ) : (
                <MyProfile
                  key={profile?.id ?? 'profile-empty'}
                  profile={profile}
                  onSaved={saveProfile}
                />
              )}
            </>
          ) : activeView === 'users' && user?.role === Role.ADMIN ? (
            <div>
              <section className="ds-table-container" aria-labelledby="admin-users-title">
                <div
                  className="ds-panel-header"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 'var(--ds-space-150)',
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <h2 id="admin-users-title" className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                      Cuentas registradas
                    </h2>
                    <p className="ds-panel-subtitle">Los nuevos registros comienzan con el rol Administrado.</p>
                  </div>
                  <span className="ds-lozenge ds-lozenge-info tnum">
                    {loadingUsers ? 'Cargando...' : `${users.length} usuarios`}
                  </span>
                </div>

                {usersError && (
                  <div style={{ padding: 'var(--ds-space-200) var(--ds-space-250) 0' }}>
                    <div className="ds-banner ds-banner-danger" role="alert" style={{ marginBottom: 0 }}>
                      <AlertCircleIcon size={16} className="ds-banner-icon" />
                      <span>{usersError}</span>
                    </div>
                  </div>
                )}

                {usersNotice && (
                  <div style={{ padding: 'var(--ds-space-200) var(--ds-space-250) 0' }}>
                    <div className="ds-banner ds-banner-success" role="status" style={{ marginBottom: 0 }}>
                      <CheckIcon size={16} className="ds-banner-icon" />
                      <span>{usersNotice}</span>
                    </div>
                  </div>
                )}

                {loadingUsers ? (
                  <div className="ds-panel-body">
                    <p style={{ color: 'var(--ds-text-subtlest)' }}>Cargando usuarios...</p>
                  </div>
                ) : users.length === 0 ? (
                  <div className="ds-panel-body">
                    <p style={{ color: 'var(--ds-text-subtlest)' }}>No hay usuarios registrados.</p>
                  </div>
                ) : (
                  <div className="ds-table-scroll">
                    <table className="ds-table">
                      <thead>
                        <tr>
                          <th>Usuario</th>
                          <th>Correo electrónico</th>
                          <th>Fecha de registro</th>
                          <th>Rol</th>
                        </tr>
                      </thead>
                      <tbody>
                        {users.map((registeredUser) => (
                          <tr key={registeredUser.id}>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--ds-space-100)' }}>
                                <strong style={{ fontWeight: 600 }}>{registeredUser.name}</strong>
                                {registeredUser.id === user.id && (
                                  <span className="ds-lozenge ds-lozenge-neutral">Tú</span>
                                )}
                              </div>
                            </td>
                            <td style={{ color: 'var(--ds-text-subtle)', overflowWrap: 'anywhere' }}>
                              {registeredUser.email}
                            </td>
                            <td className="tnum" style={{ color: 'var(--ds-text-subtle)' }}>
                              {new Date(registeredUser.createdAt).toLocaleDateString('es-PE')}
                            </td>
                            <td>
                              <select
                                className="ds-select"
                                style={{ height: '32px', width: '160px', fontSize: 'var(--ds-text-body-sm)' }}
                                aria-label={`Rol de ${registeredUser.name}`}
                                value={registeredUser.role}
                                disabled={updatingUserId !== null || registeredUser.id === user.id}
                                onChange={(event) => {
                                  const selectedRole = Object.values(Role).find(
                                    (role) => role === event.currentTarget.value,
                                  );
                                  if (selectedRole) void changeUserRole(registeredUser, selectedRole);
                                }}
                              >
                                {Object.values(Role).map((role) => (
                                  <option key={role} value={role}>
                                    {ROLE_LABELS[role]}
                                  </option>
                                ))}
                              </select>
                              {updatingUserId === registeredUser.id && (
                                <span
                                  style={{
                                    display: 'block',
                                    marginTop: '4px',
                                    color: 'var(--ds-text-subtlest)',
                                    fontSize: 'var(--ds-text-label)',
                                  }}
                                >
                                  Guardando...
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {!loadingUsers && users.length > 0 && (
                <div className="ds-table-mobile">
                  {users.map((registeredUser) => (
                    <article key={registeredUser.id} className="ds-table-mobile-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                        <strong style={{ fontWeight: 600 }}>{registeredUser.name}</strong>
                        {registeredUser.id === user.id && <span className="ds-lozenge ds-lozenge-neutral">Tú</span>}
                      </div>
                      <p style={{ fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtle)', overflowWrap: 'anywhere' }}>
                        {registeredUser.email}
                      </p>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <span className="tnum" style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtlest)' }}>
                          Registro: {new Date(registeredUser.createdAt).toLocaleDateString('es-PE')}
                        </span>
                        <select
                          className="ds-select"
                          style={{ height: '32px', width: '160px', fontSize: 'var(--ds-text-body-sm)' }}
                          aria-label={`Rol móvil de ${registeredUser.name}`}
                          value={registeredUser.role}
                          disabled={updatingUserId !== null || registeredUser.id === user.id}
                          onChange={(event) => {
                            const selectedRole = Object.values(Role).find(
                              (role) => role === event.currentTarget.value,
                            );
                            if (selectedRole) void changeUserRole(registeredUser, selectedRole);
                          }}
                        >
                          {Object.values(Role).map((role) => (
                            <option key={role} value={role}>
                              {ROLE_LABELS[role]}
                            </option>
                          ))}
                        </select>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          ) : activeView === 'drafts' && user?.role === Role.ADMINISTRADO ? (
            <div>
              {draftsError && (
                <div className="ds-banner ds-banner-danger" role="alert">
                  <AlertCircleIcon size={16} className="ds-banner-icon" />
                  <span>{draftsError}</span>
                </div>
              )}
              {loading || loadingDrafts ? (
                <div className="ds-panel" role="status" aria-live="polite">
                  <div className="ds-panel-body">
                    <p style={{ color: 'var(--ds-text-subtlest)' }}>Cargando borradores...</p>
                  </div>
                </div>
              ) : drafts.length === 0 ? (
                <div className="ds-empty-state">
                  <h3>No tienes borradores guardados</h3>
                  <p>Crea un nuevo borrador para registrar los datos de tu establecimiento.</p>
                  <button type="button" className="ds-btn ds-btn-md ds-btn-primary" onClick={openNewDraft}>
                    <PlusIcon size={15} /> Crear borrador
                  </button>
                </div>
              ) : (
                <>
                  <section className="ds-table-container">
                    <div className="ds-panel-header">
                      <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                        Borradores guardados
                      </h2>
                      <p className="ds-panel-subtitle">
                        El plazo de 9 días hábiles comienza recién tras clasificar riesgo, simular el pago y presentar formalmente.
                      </p>
                    </div>
                    <div className="ds-table-scroll">
                      <table className="ds-table">
                        <thead>
                          <tr>
                            <th>Borrador</th>
                            <th>Última edición</th>
                            <th>Acciones</th>
                          </tr>
                        </thead>
                        <tbody>
                          {drafts.map((draft) => (
                            <tr key={draft.id}>
                              <td>
                                <div className="ds-table-cell-stack">
                                  <span className="mono ds-table-code">#{draft.id}</span>
                                  <strong className="ds-table-title">
                                    {draft.title.trim() || `Borrador #${draft.id}`}
                                  </strong>
                                </div>
                              </td>
                              <td className="tnum" style={{ color: 'var(--ds-text-subtle)', whiteSpace: 'nowrap' }}>
                                {new Date(draft.updatedAt).toLocaleDateString('es-PE')}
                              </td>
                              <td>
                                <div className="ds-table-actions">
                                  <button
                                    type="button"
                                    className="ds-btn ds-btn-sm ds-btn-primary"
                                    onClick={() => openDraftEditor(draft)}
                                  >
                                    Continuar edición
                                  </button>
                                  <button
                                    type="button"
                                    className="ds-btn ds-btn-sm ds-btn-secondary"
                                    onClick={() => setSelectedDetailId(draft.id)}
                                  >
                                    Ver
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <div className="ds-table-mobile">
                    {drafts.map((draft) => (
                      <article key={draft.id} className="ds-table-mobile-card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '8px' }}>
                          <span className="mono" style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtlest)', fontWeight: 600 }}>
                            #{draft.id}
                          </span>
                          <span className="tnum" style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtlest)' }}>
                            {new Date(draft.updatedAt).toLocaleDateString('es-PE')}
                          </span>
                        </div>
                        <strong style={{ fontSize: 'var(--ds-text-heading-sm)', fontWeight: 600 }}>
                          {draft.title.trim() || `Borrador #${draft.id}`}
                        </strong>
                        <div className="ds-table-actions">
                          <button
                            type="button"
                            className="ds-btn ds-btn-sm ds-btn-primary"
                            onClick={() => openDraftEditor(draft)}
                          >
                            Continuar edición
                          </button>
                          <button
                            type="button"
                            className="ds-btn ds-btn-sm ds-btn-secondary"
                            onClick={() => setSelectedDetailId(draft.id)}
                          >
                            Ver
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : user?.role === Role.ADMINISTRADO ? (
            <CitizenRequestsView
              requests={requests}
              loading={loading}
              error={requestsError}
              onRetry={() => void fetchRequests(undefined, { showLoading: true })}
              onNewDraft={openNewDraft}
              onViewDetail={(id) => setSelectedDetailId(id)}
              onCompleteSubmission={(req) => setSelectedCompleteRequest(req)}
              onRespondDocumentRequirement={(req) => setSelectedRespondDocRequest(req)}
              onSubsanate={(req) => setSelectedSubsanateRequest(req)}
            />
          ) : user?.role === Role.FUNCIONARIO ? (
            <FuncionarioInboxView
              requests={requests}
              loading={loading}
              error={requestsError}
              onRetry={() => void fetchRequests(undefined, { showLoading: true })}
              onViewDetail={(id) => setSelectedDetailId(id)}
              onClassifyRisk={(req) => setSelectedClassifyRequest(req)}
              onIssueDocumentRequirement={(req) => setSelectedDocRequirementRequest(req)}
              onResolveDocumentRequirement={(req) => setSelectedResolveDocRequest(req)}
              onAssignInspector={(req) => setSelectedAssignRequest(req)}
              onReview={(req) => setSelectedReviewRequest(req)}
            />
          ) : (
            <InspectorInboxView
              requests={requests}
              loading={loading}
              error={requestsError}
              generatingReportId={generatingReportId}
              isOnline={isOnline}
              offlineRecords={offlineRecords}
              offlineOpsByRequest={offlineOpsByRequest}
              downloadingOfflineId={downloadingOfflineId}
              syncingRequestId={syncingRequestId}
              onDownloadOffline={(id) => void handleDownloadOffline(id)}
              onSyncRequest={(id) => void handleSyncOfflineRequest(id)}
              onRetry={() => void fetchRequests(undefined, { showLoading: true })}
              onInspect={(id) => setSelectedInspectionResultId(id)}
              onVerifyLifting={(id) => setSelectedVerifyLiftingId(id)}
              onGenerateReport={(req) => void handleGenerateTechnicalReport(req)}
              onViewDetail={(id) => setSelectedDetailId(id)}
            />
          )}
            </>
          )}
        </main>
      </div>

      {isCreateOpen && (
        <CreateRequestModal
          key={selectedDraft?.id ?? 'new'}
          isOpen={isCreateOpen}
          draft={selectedDraft}
          profile={profile}
          onClose={() => {
            setIsCreateOpen(false);
            setSelectedDraft(null);
          }}
          onSuccess={refreshAdministradoData}
        />
      )}
      <ClassifyRiskModal
        key={selectedClassifyRequest?.id ?? 'classify-closed'}
        request={selectedClassifyRequest}
        isOpen={!!selectedClassifyRequest}
        onClose={() => setSelectedClassifyRequest(null)}
        onSuccess={() => fetchRequests('Clasificación de riesgo (Anexo 3) registrada.')}
      />
      <CompleteSubmissionModal
        key={selectedCompleteRequest?.id ?? 'complete-closed'}
        request={selectedCompleteRequest}
        isOpen={!!selectedCompleteRequest}
        onClose={() => setSelectedCompleteRequest(null)}
        onSuccess={() => fetchRequests()}
      />
      <DocumentRequirementModal
        key={selectedDocRequirementRequest?.id ?? 'doc-req-closed'}
        request={selectedDocRequirementRequest}
        isOpen={!!selectedDocRequirementRequest}
        onClose={() => setSelectedDocRequirementRequest(null)}
        onSuccess={() => fetchRequests('Requerimiento único de observaciones documentales emitido.')}
      />
      <RespondDocumentRequirementModal
        key={selectedRespondDocRequest?.id ?? 'respond-doc-closed'}
        request={selectedRespondDocRequest}
        isOpen={!!selectedRespondDocRequest}
        onClose={() => setSelectedRespondDocRequest(null)}
        onSuccess={() => fetchRequests('Subsanación documental enviada para verificación municipal.')}
      />
      <ResolveDocumentRequirementModal
        key={selectedResolveDocRequest?.id ?? 'resolve-doc-closed'}
        request={selectedResolveDocRequest}
        isOpen={!!selectedResolveDocRequest}
        onClose={() => setSelectedResolveDocRequest(null)}
        onSuccess={() => fetchRequests('Resolución documental registrada correctamente.')}
      />
      <ReviewModal
        key={selectedReviewRequest?.id ?? 'review-closed'}
        request={selectedReviewRequest}
        isOpen={!!selectedReviewRequest}
        onClose={() => setSelectedReviewRequest(null)}
        onReportGenerated={() => fetchRequests('Informe técnico y panel fotográfico emitidos.')}
        onSuccess={() => fetchRequests('Dictamen registrado correctamente.')}
      />
      <SubsanationModal
        key={selectedSubsanateRequest?.id ?? 'subsanate-closed'}
        request={selectedSubsanateRequest}
        isOpen={!!selectedSubsanateRequest}
        onClose={() => setSelectedSubsanateRequest(null)}
        onSuccess={() => fetchRequests('Subsanación enviada para revisión municipal.')}
      />
      <VerifyLiftingModal
        key={selectedVerifyLiftingId ?? 'verify-lifting-closed'}
        requestId={selectedVerifyLiftingId}
        isOpen={selectedVerifyLiftingId !== null}
        onClose={() => setSelectedVerifyLiftingId(null)}
        onSuccess={(notice) => fetchRequests(notice)}
      />
      <AssignInspectorModal
        key={selectedAssignRequest ? `${selectedAssignRequest.id}-${selectedAssignRequest.activeVisit?.id ?? 'new'}` : 'assign-closed'}
        request={selectedAssignRequest}
        isOpen={!!selectedAssignRequest}
        onClose={() => setSelectedAssignRequest(null)}
        onSuccess={fetchRequests}
      />
    </div>
  );
};
