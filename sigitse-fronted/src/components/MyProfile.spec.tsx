// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api/axios';
import { MyProfile } from './MyProfile';

vi.mock('../api/axios', () => ({
  default: {
    patch: vi.fn(),
  },
}));

describe('MyProfile', () => {
  const patchMock = vi.mocked(api.patch);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('rejects invalid phone numbers locally and saves valid profile updates via PATCH /users/me', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();

    render(
      <MyProfile
        profile={{
          id: 4,
          name: 'Ana Pérez',
          email: 'ana@sigitse.pe',
          documentType: 'DNI',
          documentNumber: '44556677',
          address: 'Av. Perú 120',
          phoneCountry: 'PE',
          phone: '+51999111222',
        }}
        onSaved={onSaved}
      />,
    );

    const phoneInput = screen.getByLabelText(/^Teléfono/i);
    await user.clear(phoneInput);
    await user.type(phoneInput, '12');

    const form = phoneInput.closest('form') as HTMLFormElement;
    fireEvent.submit(form);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Ingresa un teléfono válido para el país seleccionado.',
    );
    expect(patchMock).not.toHaveBeenCalled();

    await user.clear(phoneInput);
    await user.type(phoneInput, '987654321');
    patchMock.mockResolvedValueOnce({
      data: {
        id: 4,
        name: 'Ana Pérez',
        email: 'ana@sigitse.pe',
        documentType: 'DNI',
        documentNumber: '44556677',
        address: 'Av. Perú 120',
        phoneCountry: 'PE',
        phone: '+51987654321',
      },
    });

    fireEvent.submit(form);
    await waitFor(() => {
      expect(patchMock).toHaveBeenCalledWith('/users/me', {
        name: 'Ana Pérez',
        documentType: 'DNI',
        documentNumber: '44556677',
        address: 'Av. Perú 120',
        phoneCountry: 'PE',
        phone: '+51987654321',
      });
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
  });
});
