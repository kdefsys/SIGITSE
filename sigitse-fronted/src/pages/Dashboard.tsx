import React, { useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import { useAuth } from '../context/auth-context';
import api from '../api/axios';
import { Role } from '../types';
import { ACADEMIC_WATERMARK } from '../academic-notice';
import type { AdminUser, ApplicantProfile, ItseRequest, User } from '../types';
import { formatShortDate, isRequestOverdue } from '../utils/request-workflow';

import { CreateRequestModal } from '../components/CreateRequestModal';
import { ClassifyRiskModal } from '../components/ClassifyRiskModal';
import { CompleteSubmissionModal } from '../components/CompleteSubmissionModal';
import { DocumentRequirementModal } from '../components/DocumentRequirementModal';
import { ResolveDocumentRequirementModal } from '../components/ResolveDocumentRequirementModal';
import { RespondDocumentRequirementModal } from '../components/RespondDocumentRequirementModal';
import { ReviewModal } from '../components/ReviewModal';
import { SubsanationModal } from '../components/SubsanationModal';
import { InspectionWorkspaceView } from '../components/InspectionWorkspaceView';
import { AssignInspectorModal } from '../components/AssignInspectorModal';
import { RequestDetailView } from '../components/RequestDetailView';
import { MyProfile } from '../components/MyProfile';
import { CitizenRequestsView } from '../components/CitizenRequestsView';
import { FuncionarioInboxView } from '../components/FuncionarioInboxView';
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
import { StatusBadge } from '../components/ui/StatusBadge';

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
  const [draftsError, setDraftsError] = useState('');
  const [requestsError, setRequestsError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [usersError, setUsersError] = useState('');
  const [usersNotice, setUsersNotice] = useState('');
  const [profile, setProfile] = useState<ApplicantProfile | null>(null);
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
  const [selectedInspectionResultId, setSelectedInspectionResultId] = useState<number | null>(null);
  const [selectedAssignRequest, setSelectedAssignRequest] = useState<ItseRequest | null>(null);
  const [selectedDetailId, setSelectedDetailId] = useState<number | null>(null);

  const fetchRequests = async (notice?: string) => {
    if (notice) setActionNotice(notice);
    setRequestsError('');
    try {
      const response = await api.get<ItseRequest[]>('/itse');
      setRequests(response.data);
    } catch (err) {
      console.error('Error al cargar solicitudes', err);
      setRequestsError('No se pudieron cargar los expedientes. Verifica tu conexión.');
    } finally {
      setLoading(false);
    }
  };

  const fetchDrafts = async () => {
    setDraftsError('');
    try {
      const response = await api.get<ItseRequest[]>('/itse/drafts');
      setDrafts(response.data);
    } catch (error) {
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

  const fetchProfile = async () => {
    try {
      const response = await api.get<ApplicantProfile>('/users/me');
      setProfile(response.data);
      setProfileError('');
    } catch {
      setProfileError('No se pudo cargar el perfil.');
    }
  };

  useEffect(() => {
    let active = true;
    const loadRequests = async () => {
      void fetchProfile();
      try {
        if (user?.role === Role.ADMIN) {
          const response = await api.get<AdminUser[]>('/admin/users');
          if (active) setUsers(response.data);
        } else {
          const response = await api.get<ItseRequest[]>('/itse');
          if (active) setRequests(response.data);
          if (user?.role === Role.ADMINISTRADO) {
            const draftResponse = await api.get<ItseRequest[]>('/itse/drafts');
            if (active) setDrafts(draftResponse.data);
          }
        }
      } catch (error) {
        if (!active) return;
        if (user?.role === Role.ADMIN) {
          setUsersError('No se pudo cargar la lista de usuarios.');
        } else {
          setRequestsError('No se pudieron cargar los expedientes.');
          if (user?.role === Role.ADMINISTRADO) {
            setDraftsError('No se pudieron cargar los borradores.');
          }
        }
        console.error('Error al cargar datos iniciales', error);
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadRequests();
    return () => {
      active = false;
    };
  }, [user?.role]);

  const fetchUsers = async () => {
    setLoadingUsers(true);
    setUsersError('');
    try {
      const response = await api.get<AdminUser[]>('/admin/users');
      setUsers(response.data);
    } catch (error) {
      if (isAxiosError<{ message?: string | string[] }>(error)) {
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

  const switchView = (view: 'requests' | 'drafts' | 'users' | 'profile') => {
    setActiveView(view);
    setSelectedDetailId(null);
    setSelectedInspectionResultId(null);
    setMobileMenuOpen(false);
    if (view === 'users') void fetchUsers();
    if (view === 'profile') void fetchProfile();
  };

  const profileComplete = Boolean(
    profile?.documentType && profile.documentNumber && profile.address && profile.phone && profile.phoneCountry,
  );

  const openNewDraft = () => {
    if (!profileComplete) {
      switchView('profile');
      setProfileError('Completa tus datos en «Mi cuenta» antes de crear una solicitud.');
      return;
    }
    setSelectedDraft(null);
    setIsCreateOpen(true);
  };

  const openDraftEditor = (draft: ItseRequest) => {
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
              : 'Registra el acta de verificación (Anexo 6a) de tus inspecciones asignadas.';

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
                  <button type="button" className="ds-btn ds-btn-md ds-btn-primary" onClick={openNewDraft}>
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
              <MyProfile profile={profile} onSaved={saveProfile} />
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
                  <span className="ds-lozenge ds-lozenge-info tnum">{users.length} usuarios</span>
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
                            <td style={{ color: 'var(--ds-text-subtle)' }}>{registeredUser.email}</td>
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
              {loading ? (
                <div className="ds-panel">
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
                            <th>Exp.</th>
                            <th>Establecimiento</th>
                            <th>Última edición</th>
                            <th>Acciones</th>
                          </tr>
                        </thead>
                        <tbody>
                          {drafts.map((draft) => (
                            <tr key={draft.id}>
                              <td className="mono" style={{ fontWeight: 600 }}>
                                #{draft.id}
                              </td>
                              <td>
                                <strong style={{ fontWeight: 600 }}>
                                  {draft.title.trim() || `Borrador #${draft.id}`}
                                </strong>
                              </td>
                              <td className="tnum" style={{ color: 'var(--ds-text-subtle)' }}>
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
                                    className="ds-btn ds-btn-sm ds-btn-subtle"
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
                            className="ds-btn ds-btn-sm ds-btn-subtle"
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
              onRetry={() => void fetchRequests()}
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
              onRetry={() => void fetchRequests()}
              onViewDetail={(id) => setSelectedDetailId(id)}
              onClassifyRisk={(req) => setSelectedClassifyRequest(req)}
              onIssueDocumentRequirement={(req) => setSelectedDocRequirementRequest(req)}
              onResolveDocumentRequirement={(req) => setSelectedResolveDocRequest(req)}
              onAssignInspector={(req) => setSelectedAssignRequest(req)}
              onReview={(req) => setSelectedReviewRequest(req)}
            />
          ) : (
            <div>
              {requestsError && (
                <div className="ds-banner ds-banner-danger" role="alert">
                  <AlertCircleIcon size={16} className="ds-banner-icon" />
                  <span>{requestsError}</span>
                </div>
              )}
              <section className="ds-table-container">
                <div className="ds-panel-header">
                  <h2 className="ds-panel-title" style={{ fontSize: 'var(--ds-text-heading-sm)' }}>
                    Expedientes asignados
                  </h2>
                </div>
                {loading ? (
                  <div className="ds-panel-body">
                    <p style={{ color: 'var(--ds-text-subtlest)' }}>Cargando datos...</p>
                  </div>
                ) : requests.length === 0 ? (
                  <div className="ds-panel-body">
                    <p style={{ color: 'var(--ds-text-subtlest)' }}>No hay inspecciones asignadas por el momento.</p>
                  </div>
                ) : (
                  <div className="ds-table-scroll">
                    <table className="ds-table">
                      <thead>
                        <tr>
                          <th>Exp.</th>
                          <th>Expediente</th>
                          <th>Estado</th>
                          <th>Vencimiento</th>
                          <th>Documentos</th>
                          <th>Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {requests.map((req) => (
                          <tr key={req.id}>
                            <td className="mono" style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                              {req.expedienteNumber ? `${req.expedienteNumber} · #${req.id}` : `#${req.id}`}
                            </td>
                            <td>
                              <strong style={{ fontWeight: 600 }}>{req.title}</strong>
                              {req.activeVisit && (
                                <div
                                  className="tnum"
                                  style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtle)', marginTop: '2px' }}
                                >
                                  Visita: {formatShortDate(req.activeVisit.scheduledDate)} · {req.activeVisit.startTime}–
                                  {req.activeVisit.endTime}
                                </div>
                              )}
                              {!req.inspectionRespondedAt && (req.inspectionCatalog?.items?.length ?? 0) > 0 && (
                                <div style={{ marginTop: '4px' }}>
                                  <span className="ds-lozenge ds-lozenge-info tnum">
                                    Borrador {req.inspectionCatalog?.items?.length ?? 0}/67
                                  </span>
                                </div>
                              )}
                            </td>
                            <td>
                              <div style={{ display: 'grid', gap: '4px', justifyItems: 'start' }}>
                                <StatusBadge status={req.status} />
                                {req.inspectionRespondedAt && (
                                  <span
                                    className={`ds-lozenge ${
                                      req.inspectionResult === 'CONFORME' ? 'ds-lozenge-success' : 'ds-lozenge-warning'
                                    }`}
                                  >
                                    {req.inspectionResult === 'CONFORME' ? 'Acta: Conforme' : 'Acta: Con observaciones'}
                                  </span>
                                )}
                                {req.inspectionRespondedAt &&
                                  (req.latestTechnicalReport ? (
                                    <span className="ds-lozenge ds-lozenge-info mono">
                                      Informe v{req.latestTechnicalReport.version}
                                    </span>
                                  ) : req.status === 'EN_REVISION' ? (
                                    <span className="ds-lozenge ds-lozenge-neutral">Informe técnico pendiente</span>
                                  ) : null)}
                              </div>
                            </td>
                            <td className="tnum" style={{ whiteSpace: 'nowrap' }}>
                              {req.dueAt ? (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                  <span>{formatShortDate(req.dueAt)}</span>
                                  {isRequestOverdue(req) && <span className="ds-lozenge ds-lozenge-danger">Vencido</span>}
                                </span>
                              ) : (
                                'Sin fecha'
                              )}
                            </td>
                            <td className="tnum" style={{ whiteSpace: 'nowrap' }}>
                              {req.documents?.length ?? 0}
                              {(req.inspectionPhotos?.length ?? 0) > 0
                                ? ` · ${req.inspectionPhotos?.length} foto(s)`
                                : ''}
                            </td>
                            <td>
                              <div className="ds-table-actions">
                                {user?.role === Role.INSPECTOR &&
                                  req.status === 'EN_REVISION' &&
                                  !req.inspectionRespondedAt && (
                                    <button
                                      type="button"
                                      className="ds-btn ds-btn-sm ds-btn-primary"
                                      onClick={() => setSelectedInspectionResultId(req.id)}
                                    >
                                      {req.activeVisit?.status === 'INICIADA' ||
                                      (req.inspectionCatalog?.items?.length ?? 0) > 0
                                        ? 'Continuar inspección'
                                        : 'Completar inspección'}
                                    </button>
                                  )}
                                <button
                                  type="button"
                                  className="ds-btn ds-btn-sm ds-btn-subtle"
                                  onClick={() => setSelectedDetailId(req.id)}
                                >
                                  Ver detalle
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {!loading && requests.length > 0 && (
                <div className="ds-table-mobile">
                  {requests.map((req) => (
                    <article key={req.id} className="ds-table-mobile-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <div>
                          <span className="mono" style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtlest)', fontWeight: 600 }}>
                            {req.expedienteNumber ? `${req.expedienteNumber} · #${req.id}` : `#${req.id}`}
                          </span>
                          <h4 style={{ fontSize: 'var(--ds-text-heading-sm)', fontWeight: 600 }}>{req.title}</h4>
                          {req.activeVisit && (
                            <p className="tnum" style={{ fontSize: 'var(--ds-text-label)', color: 'var(--ds-text-subtle)' }}>
                              Visita: {formatShortDate(req.activeVisit.scheduledDate)} · {req.activeVisit.startTime}–
                              {req.activeVisit.endTime}
                            </p>
                          )}
                          {!req.inspectionRespondedAt && (req.inspectionCatalog?.items?.length ?? 0) > 0 && (
                            <span className="ds-lozenge ds-lozenge-info tnum" style={{ marginTop: '4px' }}>
                              Borrador {req.inspectionCatalog?.items?.length ?? 0}/67
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'grid', gap: '4px', justifyItems: 'end' }}>
                          <StatusBadge status={req.status} />
                          {req.inspectionRespondedAt && (
                            <span
                              className={`ds-lozenge ${
                                req.inspectionResult === 'CONFORME' ? 'ds-lozenge-success' : 'ds-lozenge-warning'
                              }`}
                            >
                              {req.inspectionResult === 'CONFORME' ? 'Acta: Conforme' : 'Acta: Con obs.'}
                            </span>
                          )}
                          {req.inspectionRespondedAt &&
                            (req.latestTechnicalReport ? (
                              <span className="ds-lozenge ds-lozenge-info mono">
                                Informe v{req.latestTechnicalReport.version}
                              </span>
                            ) : req.status === 'EN_REVISION' ? (
                              <span className="ds-lozenge ds-lozenge-neutral">Informe pendiente</span>
                            ) : null)}
                        </div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', fontSize: 'var(--ds-text-body-sm)', color: 'var(--ds-text-subtle)' }}>
                        <span className="tnum">
                          <strong style={{ color: 'var(--ds-text)' }}>Plazo:</strong>{' '}
                          {req.dueAt ? formatShortDate(req.dueAt) : 'Sin fecha'}
                          {isRequestOverdue(req) && (
                            <span className="ds-lozenge ds-lozenge-danger" style={{ marginLeft: '6px' }}>
                              Vencido
                            </span>
                          )}
                        </span>
                        <span className="tnum">
                          <strong style={{ color: 'var(--ds-text)' }}>Docs:</strong> {req.documents?.length ?? 0}
                          {(req.inspectionPhotos?.length ?? 0) > 0
                            ? ` · ${req.inspectionPhotos?.length} foto(s)`
                            : ''}
                        </span>
                      </div>
                      <div className="ds-table-actions">
                        {user?.role === Role.INSPECTOR &&
                          req.status === 'EN_REVISION' &&
                          !req.inspectionRespondedAt && (
                            <button
                              type="button"
                              className="ds-btn ds-btn-sm ds-btn-primary"
                              onClick={() => setSelectedInspectionResultId(req.id)}
                            >
                              {req.activeVisit?.status === 'INICIADA' ||
                              (req.inspectionCatalog?.items?.length ?? 0) > 0
                                ? 'Continuar inspección'
                                : 'Completar inspección'}
                            </button>
                          )}
                        <button
                          type="button"
                          className="ds-btn ds-btn-sm ds-btn-subtle"
                          onClick={() => setSelectedDetailId(req.id)}
                        >
                          Ver detalle
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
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
