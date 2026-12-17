import React from 'react';
import {
  clearLegacyLocalSession,
  clearStoredSession,
  getSessionStorage,
} from '../../context/auth-storage';
import { AlertCircleIcon } from './Icons';

interface AppErrorBoundaryProps {
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    const message =
      error instanceof Error && error.message.trim()
        ? error.message
        : 'Error inesperado al renderizar la interfaz.';
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('Error capturado por AppErrorBoundary:', error, info.componentStack);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleResetSession = (): void => {
    clearStoredSession(getSessionStorage());
    clearLegacyLocalSession();
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        className="ds-workspace"
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          padding: 'var(--ds-space-300)',
        }}
      >
        <section
          className="ds-panel"
          style={{ width: 'min(560px, 100%)' }}
          role="alert"
        >
          <div className="ds-panel-header">
            <h1 className="ds-panel-title">Ocurrió un problema al cargar SIGITSE</h1>
            <p className="ds-panel-subtitle">
              La vista encontró un estado inesperado o datos incompatibles en caché. Puedes recargar o reiniciar la sesión local.
            </p>
          </div>
          <div className="ds-panel-body" style={{ display: 'grid', gap: 'var(--ds-space-200)' }}>
            <div className="ds-banner ds-banner-danger" style={{ marginBottom: 0 }}>
              <AlertCircleIcon size={16} className="ds-banner-icon" />
              <span className="mono" style={{ overflowWrap: 'anywhere' }}>
                {this.state.errorMessage}
              </span>
            </div>
            <div className="ds-table-actions">
              <button
                type="button"
                className="ds-btn ds-btn-md ds-btn-primary"
                onClick={this.handleReload}
              >
                Recargar página
              </button>
              <button
                type="button"
                className="ds-btn ds-btn-md ds-btn-secondary"
                onClick={this.handleResetSession}
              >
                Cerrar sesión y volver al inicio
              </button>
            </div>
          </div>
        </section>
      </div>
    );
  }
}
