// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestStatus } from '../../types';
import { AppErrorBoundary } from './AppErrorBoundary';
import { Modal } from './Modal';
import { RequestStepper } from './RequestStepper';
import { RiskBadge, StatusBadge } from './StatusBadge';

function BoomComponent(): React.ReactElement {
  throw new Error('Fallo simulado de renderizado');
}

describe('UI primitives accessibility and state rendering', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders Modal dialog when open, closes on Escape and backdrop click unless busy', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <Modal isOpen title="Confirmación ITSE" subtitle="Detalle del trámite" onClose={onClose}>
        <p>Contenido del modal</p>
      </Modal>,
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText('Confirmación ITSE')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    const backdrop = dialog.parentElement as HTMLElement;
    fireEvent.mouseDown(backdrop);
    expect(onClose).toHaveBeenCalledTimes(2);

    rerender(
      <Modal isOpen busy title="Confirmación ITSE" onClose={onClose}>
        <p>Ocupado</p>
      </Modal>,
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('catches render errors in AppErrorBoundary and renders recovery controls', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <AppErrorBoundary>
        <BoomComponent />
      </AppErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Ocurrió un problema al cargar SIGITSE')).toBeInTheDocument();
    expect(screen.getByText('Fallo simulado de renderizado')).toBeInTheDocument();
  });

  it('renders StatusBadge, RiskBadge, and RequestStepper workflow states cleanly', () => {
    render(
      <div>
        <StatusBadge status={RequestStatus.EN_REVISION} />
        <StatusBadge status={RequestStatus.OBSERVADO} />
        <RiskBadge riskLevel="MEDIO" />
        <RiskBadge riskLevel={null} />
        <RequestStepper status={RequestStatus.OBSERVADO} />
      </div>,
    );

    expect(screen.getByText('En inspección')).toBeInTheDocument();
    expect(screen.getByText('Observado')).toBeInTheDocument();
    expect(screen.getByText('Riesgo Medio')).toBeInTheDocument();
    expect(screen.getByText('Sin clasificar')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Etapas del trámite ITSE' })).toBeInTheDocument();
  });
});
