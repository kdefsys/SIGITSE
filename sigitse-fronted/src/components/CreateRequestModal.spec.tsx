// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api/axios';
import { CreateRequestModal } from './CreateRequestModal';

vi.mock('../api/axios', () => ({
  default: {
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

describe('CreateRequestModal wizard', () => {
  const postMock = vi.mocked(api.post);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  const profile = {
    id: 3,
    name: 'Ana Pérez',
    email: 'ana@sigitse.pe',
    documentType: 'DNI' as const,
    documentNumber: '44556677',
    address: 'Av. La Marina 100',
    phoneCountry: 'PE',
    phone: '+51999111222',
  };

  it('validates step 1 required fields, advances through 3 steps without Annex 4 upload, and submits draft + request-classification', async () => {
    const user = userEvent.setup();
    const onSuccess = vi.fn();
    const onClose = vi.fn();
    postMock
      .mockResolvedValueOnce({ data: { id: 88 } })
      .mockResolvedValueOnce({ data: { id: 88 } });

    render(
      <CreateRequestModal
        isOpen
        draft={null}
        profile={profile}
        onClose={onClose}
        onSuccess={onSuccess}
      />,
    );

    // Step 1 validation rejects advancing until required selects are filled
    await user.click(screen.getByRole('button', { name: /Siguiente/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Completa los campos obligatorios del Paso 1 para continuar.',
    );

    await user.selectOptions(
      screen.getByLabelText(/Supuesto de aplicación/i),
      'MODIFICACION_AMPLIACION',
    );
    await user.selectOptions(
      screen.getByLabelText(/Condición del solicitante/i),
      'PROPIETARIO',
    );
    await user.click(screen.getByRole('button', { name: /Siguiente/i }));

    // Step 2: Establishment details
    await user.type(screen.getByLabelText(/Razón social/i), 'Cafetería Sol SAC');
    await user.type(screen.getByLabelText(/Nombre comercial/i), 'Cafetería Sol');
    await user.type(screen.getByLabelText(/Giro o actividades/i), 'Cafetería');
    await user.type(screen.getByLabelText(/Horario de atención/i), '08:00 a 20:00');
    await user.type(screen.getByLabelText(/Área ocupada/i), '85');
    await user.type(screen.getByLabelText(/Número de pisos de la edificación/i), '1');
    await user.type(screen.getByLabelText(/Pisos o niveles donde funciona/i), '1');
    await user.type(screen.getByLabelText(/Dirección del establecimiento/i), 'Av. La Marina 450');

    await user.click(screen.getByRole('button', { name: /Siguiente/i }));

    // Step 3: Annex 2 declaration — verify NO Annex 4 file upload control exists here
    expect(screen.queryByText(/Adjuntar Declaración Jurada/i)).not.toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).toBeNull();

    await user.click(screen.getByLabelText(/Comercio/i));

    // Answer all displayed Annex 2 criteria as "No corresponde" and factors as "No"
    const noCorrespondeRadios = screen.getAllByLabelText('No corresponde');
    for (const radio of noCorrespondeRadios) {
      await user.click(radio);
    }
    const factorNoRadios = screen.getAllByLabelText('No');
    for (const radio of factorNoRadios) {
      await user.click(radio);
    }
    await user.click(
      screen.getByLabelText(/Confirmo bajo carácter de declaración jurada/i),
    );

    await user.click(
      screen.getByRole('button', { name: 'Enviar para clasificación de riesgo' }),
    );

    await waitFor(() => {
      expect(postMock).toHaveBeenCalledWith(
        '/itse/drafts',
        expect.objectContaining({
          applicationCase: 'MODIFICACION_AMPLIACION',
          establishmentBusinessName: 'Cafetería Sol SAC',
        }),
      );
      expect(postMock).toHaveBeenCalledWith('/itse/88/request-classification');
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
