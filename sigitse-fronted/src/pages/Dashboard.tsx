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
import { ReviewModal } from '../components/ReviewModal';
import { SubsanationModal } from '../components/SubsanationModal';
import { InspectionResultModal } from '../components/InspectionResultModal';
import { AssignInspectorModal } from '../components/AssignInspectorModal';
import { RequestDetailModal } from '../components/RequestDetailModal';
import { MyProfile } from '../components/MyProfile';
import { CitizenRequestsView } from '../components/CitizenRequestsView';
import { FuncionarioInboxView } from '../components/FuncionarioInboxView';
import {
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
  const [selectedReviewRequest, setSelectedReviewRequest] = useState<ItseRequest | null>(null);
  const [selectedSubsanateRequest, setSelectedSubsanateRequest] = useState<ItseRequest | null>(null);
  const [selectedInspectionResultId, setSelectedInspectionResultId] = useState<number | null>(null);
  const [selectedAssignId, setSelectedAssignId] = useState<number | null>(null);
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
    <div className="app-shell">
      {mobileMenuOpen && (
        <div className="app-sidebar-backdrop" onClick={() => setMobileMenuOpen(false)} aria-hidden="true" />
      )}

      <aside className={`app-sidebar ${mobileMenuOpen ? 'app-sidebar-open' : ''}`} aria-label="Navegación principal">
        <div className="app-brand">
          <span className="app-brand-mark">
            <ShieldIcon />
          </span>
          <div>
            <div className="app-brand-title">SIGITSE</div>
            <div className="app-brand-subtitle">San Miguel · ITSE</div>
          </div>
        </div>

        <div className="app-account-box">
          <div className="app-account-email">{user?.email}</div>
          <span className="app-account-role">{user ? ROLE_LABELS[user.role] : ''}</span>
        </div>

        <nav className="app-nav">
          <ul>
            {user?.role !== Role.ADMIN && user?.role !== Role.ADMINISTRADO && (
              <li>
                <button
                  type="button"
                  className={`app-nav-link ${activeView === 'requests' ? 'app-nav-link-active' : ''}`}
                  onClick={() => switchView('requests')}
                >
                  <FileTextIcon />
                  <span>Solicitudes ITSE</span>
                  {requests.length > 0 && <span className="app-nav-badge">{requests.length}</span>}
                </button>
              </li>
            )}
            {user?.role === Role.ADMINISTRADO && (
              <>
                <li>
                  <button
                    type="button"
                    className={`app-nav-link ${activeView === 'requests' ? 'app-nav-link-active' : ''}`}
                    onClick={() => switchView('requests')}
                  >
                    <FileTextIcon />
                    <span>Mis solicitudes</span>
                    {requests.length > 0 && <span className="app-nav-badge">{requests.length}</span>}
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className={`app-nav-link ${activeView === 'drafts' ? 'app-nav-link-active' : ''}`}
                    onClick={() => switchView('drafts')}
                  >
                    <FileEditIcon />
                    <span>Mis borradores</span>
                    {drafts.length > 0 && <span className="app-nav-badge">{drafts.length}</span>}
                  </button>
                </li>
              </>
            )}
            {user?.role === Role.ADMIN && (
              <li>
                <button
                  type="button"
                  className={`app-nav-link ${activeView === 'users' ? 'app-nav-link-active' : ''}`}
                  onClick={() => switchView('users')}
                >
                  <UsersIcon />
                  <span>Gestión de usuarios</span>
                </button>
              </li>
            )}
            <li>
              <button
                type="button"
                className={`app-nav-link ${activeView === 'profile' ? 'app-nav-link-active' : ''}`}
                onClick={() => switchView('profile')}
              >
                <UserIcon />
                <span>Mi cuenta</span>
              </button>
            </li>
          </ul>
        </nav>

        <div className="app-sidebar-footer">
          <p className="app-academic-note">{ACADEMIC_WATERMARK}</p>
          <button type="button" className="app-logout-btn" onClick={logout}>
            <LogOutIcon /> Cerrar sesión
          </button>
        </div>
      </aside>

      <div className="app-content-wrap">
        <div className="app-mobile-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <ShieldIcon size={18} />
            <strong style={{ fontSize: '0.98rem' }}>SIGITSE · San Miguel</strong>
          </div>
          <button
            type="button"
            className="app-mobile-menu-btn"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((open) => !open)}
          >
            <MenuIcon size={16} /> Menú
          </button>
        </div>

        <main className="app-main">
          <header className="app-header">
            <div>
              <h1>{pageTitle}</h1>
              <p>{pageSubtitle}</p>
            </div>
            {user?.role === Role.ADMINISTRADO && (activeView === 'requests' || activeView === 'drafts') && (
              <button type="button" className="btn-primary" onClick={openNewDraft}>
                <PlusIcon /> Nuevo borrador
              </button>
            )}
          </header>

          {actionNotice && (
            <div className="alert alert-success" role="status">
              <span>{actionNotice}</span>
              <button type="button" className="btn btn-subtle btn-sm" onClick={() => setActionNotice('')}>
                Ocultar
              </button>
            </div>
          )}

          {activeView === 'profile' ? (
            <>
              {profileError && (
                <div className="alert alert-error" role="alert">
                  <span>{profileError}</span>
                </div>
              )}
              <MyProfile profile={profile} onSaved={saveProfile} />
            </>
          ) : activeView === 'users' && user?.role === Role.ADMIN ? (
            <section className="card users-card">
              <div className="users-card-heading">
                <div>
                  <h2>Cuentas registradas</h2>
                  <p>Los nuevos registros comienzan con el rol Administrado.</p>
                </div>
                <span className="users-count tnum">{users.length} usuarios</span>
              </div>

              {usersError && (
                <p className="users-error" role="alert">
                  {usersError}
                </p>
              )}
              {usersNotice && (
                <div className="alert alert-success" role="status" style={{ margin: '1rem 1.25rem 0' }}>
                  <span>{usersNotice}</span>
                </div>
              )}

              {loadingUsers ? (
                <p className="users-empty">Cargando usuarios...</p>
              ) : users.length === 0 ? (
                <p className="users-empty">No hay usuarios registrados.</p>
              ) : (
                <div className="users-table-wrap">
                  <table className="users-table">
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
                            <span className="user-avatar" aria-hidden="true">
                              {registeredUser.name.trim().charAt(0).toUpperCase()}
                            </span>
                            <strong>{registeredUser.name}</strong>
                            {registeredUser.id === user.id && <span className="you-label">Tú</span>}
                          </td>
                          <td>{registeredUser.email}</td>
                          <td className="tnum">{new Date(registeredUser.createdAt).toLocaleDateString('es-PE')}</td>
                          <td>
                            <select
                              className="role-select"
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
                              <span className="role-saving">Guardando...</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : activeView === 'drafts' && user?.role === Role.ADMINISTRADO ? (
            <section className="card">
              <div style={{ marginBottom: '1rem' }}>
                <h3 style={{ marginBottom: '0.2rem' }}>Borradores guardados</h3>
                <p style={{ color: 'var(--ink-muted)', fontSize: '0.86rem' }}>
                  El plazo de 9 días hábiles comienza recién tras clasificar riesgo, simular el pago y presentar formalmente.
                </p>
              </div>
              {draftsError && (
                <div className="alert alert-error" role="alert">
                  <span>{draftsError}</span>
                </div>
              )}
              {loading ? (
                <p style={{ color: 'var(--ink-muted)' }}>Cargando borradores...</p>
              ) : drafts.length === 0 ? (
                <div className="empty-state">
                  <h3>No tienes borradores guardados</h3>
                  <p>Crea un nuevo borrador para registrar los datos de tu establecimiento.</p>
                  <button type="button" className="btn-primary" onClick={openNewDraft}>
                    <PlusIcon /> Crear borrador
                  </button>
                </div>
              ) : (
                <div className="op-table-wrap">
                  <table className="op-table">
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
                          <td className="mono" style={{ fontWeight: 600 }}>#{draft.id}</td>
                          <td>
                            <strong style={{ color: 'var(--ink-strong)' }}>
                              {draft.title.trim() || `Borrador #${draft.id}`}
                            </strong>
                          </td>
                          <td className="tnum">{new Date(draft.updatedAt).toLocaleDateString('es-PE')}</td>
                          <td>
                            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                  if (!profileComplete) {
                                    switchView('profile');
                                    setProfileError('Completa tus datos en «Mi cuenta» antes de editar la solicitud.');
                                  } else {
                                    setSelectedDraft(draft);
                                    setIsCreateOpen(true);
                                  }
                                }}
                              >
                                Continuar edición
                              </button>
                              <button
                                type="button"
                                className="btn btn-subtle btn-sm"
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
              )}
            </section>
          ) : user?.role === Role.ADMINISTRADO ? (
            <CitizenRequestsView
              requests={requests}
              loading={loading}
              error={requestsError}
              onRetry={() => void fetchRequests()}
              onNewDraft={openNewDraft}
              onViewDetail={(id) => setSelectedDetailId(id)}
              onCompleteSubmission={(req) => setSelectedCompleteRequest(req)}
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
              onAssignInspector={(id) => setSelectedAssignId(id)}
              onReview={(req) => setSelectedReviewRequest(req)}
            />
          ) : (
            <div className="op-table-wrap">
              <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid var(--border-subtle)' }}>
                <h3 style={{ fontSize: '1rem', color: 'var(--ink-strong)' }}>Expedientes asignados</h3>
              </div>
              {loading ? (
                <p style={{ padding: '1.25rem', color: 'var(--ink-muted)' }}>Cargando datos...</p>
              ) : requests.length === 0 ? (
                <p style={{ padding: '1.25rem', color: 'var(--ink-muted)', fontSize: '0.9rem' }}>
                  No hay inspecciones asignadas por el momento.
                </p>
              ) : (
                <table className="op-table">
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
                        <td className="mono" style={{ fontWeight: 600 }}>#{req.id}</td>
                        <td><strong style={{ color: 'var(--ink-strong)' }}>{req.title}</strong></td>
                        <td>
                          <StatusBadge status={req.status} />
                        </td>
                        <td className="tnum">
                          {req.dueAt ? (
                            <>
                              {formatShortDate(req.dueAt)}
                              {isRequestOverdue(req) && <span className="deadline-list-alert">Vencido</span>}
                            </>
                          ) : (
                            'Sin fecha'
                          )}
                        </td>
                        <td className="tnum">{req.documents?.length ?? 0}</td>
                        <td>
                          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-subtle btn-sm"
                              onClick={() => setSelectedDetailId(req.id)}
                            >
                              Ver detalle
                            </button>
                            {user?.role === Role.INSPECTOR &&
                              req.status === 'EN_REVISION' &&
                              !req.inspectionRespondedAt && (
                                <button
                                  type="button"
                                  className="btn-primary btn-sm"
                                  onClick={() => setSelectedInspectionResultId(req.id)}
                                >
                                  Registrar resultado
                                </button>
                              )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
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
      <ReviewModal
        key={selectedReviewRequest?.id ?? 'review-closed'}
        request={selectedReviewRequest}
        isOpen={!!selectedReviewRequest}
        onClose={() => setSelectedReviewRequest(null)}
        onSuccess={() => fetchRequests('Dictamen registrado correctamente.')}
      />
      <SubsanationModal
        key={selectedSubsanateRequest?.id ?? 'subsanate-closed'}
        request={selectedSubsanateRequest}
        isOpen={!!selectedSubsanateRequest}
        onClose={() => setSelectedSubsanateRequest(null)}
        onSuccess={() => fetchRequests('Subsanación enviada para revisión municipal.')}
      />
      <InspectionResultModal
        key={selectedInspectionResultId ?? 'inspection-closed'}
        requestId={selectedInspectionResultId}
        isOpen={!!selectedInspectionResultId}
        onClose={() => setSelectedInspectionResultId(null)}
        onSuccess={() => fetchRequests('Resultado de inspección (Anexo 6a) registrado.')}
      />
      <AssignInspectorModal
        key={selectedAssignId ?? 'assign-closed'}
        requestId={selectedAssignId}
        isOpen={!!selectedAssignId}
        onClose={() => setSelectedAssignId(null)}
        onSuccess={fetchRequests}
      />
      <RequestDetailModal
        key={selectedDetailId ?? 'closed'}
        requestId={selectedDetailId}
        onClose={() => setSelectedDetailId(null)}
      />
    </div>
  );
};
