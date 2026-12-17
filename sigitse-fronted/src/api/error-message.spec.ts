import { AxiosError } from 'axios';
import { describe, expect, it } from 'vitest';
import { errorMessage } from './error-message';

function makeAxiosError(message?: string | string[]): AxiosError {
  return new AxiosError(
    'Request failed',
    'ERR_BAD_REQUEST',
    undefined,
    undefined,
    {
      status: 400,
      statusText: 'Bad Request',
      headers: {},
      config: {} as never,
      data: message === undefined ? {} : { message },
    },
  );
}

describe('errorMessage', () => {
  it('joins NestJS ValidationPipe array messages', () => {
    expect(
      errorMessage(
        makeAxiosError(['El RUC debe tener 11 dígitos', 'El área debe ser mayor a 0']),
        'Error genérico',
      ),
    ).toBe('El RUC debe tener 11 dígitos. El área debe ser mayor a 0');
  });

  it('returns single string API error messages directly', () => {
    expect(
      errorMessage(makeAxiosError('Solicitud no encontrada.'), 'Error genérico'),
    ).toBe('Solicitud no encontrada.');
  });

  it('falls back when Axios response lacks message or error is not AxiosError', () => {
    expect(errorMessage(makeAxiosError(), 'No se pudo guardar.')).toBe('No se pudo guardar.');
    expect(errorMessage(makeAxiosError(''), 'No se pudo guardar.')).toBe('No se pudo guardar.');
    expect(errorMessage(new Error('Network down'), 'Sin conexión.')).toBe('Sin conexión.');
  });
});
