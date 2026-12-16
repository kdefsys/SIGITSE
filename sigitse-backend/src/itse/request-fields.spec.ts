import { BadRequestException } from '@nestjs/common';
import {
  normalizeRequestFields,
  validateRequestFields,
} from './request-fields';
import { RISK_CRITERIA_BY_FUNCTION } from './risk-declaration';

function buildRiskDeclaration(overrides?: {
  criteria?: Record<string, unknown>;
  additionalFactors?: { glpOrFuel: unknown; boiler: unknown };
  declarationAccepted?: unknown;
}) {
  const criteria = Object.fromEntries(
    Object.values(RISK_CRITERIA_BY_FUNCTION)
      .flat()
      .map((code) => [code, 'NO_CORRESPONDE']),
  );
  return {
    version: 'ANITSE_20250528_200' as const,
    criteria: { ...criteria, ...overrides?.criteria },
    additionalFactors: overrides?.additionalFactors ?? {
      glpOrFuel: false,
      boiler: false,
    },
    declarationAccepted:
      overrides && 'declarationAccepted' in overrides
        ? overrides.declarationAccepted
        : true,
  };
}

const complete = {
  applicationCase: 'NO_REQUIERE_LICENCIA',
  establishmentFunctions: ['COMERCIO', 'ALMACEN'],
  title: 'Local de prueba',
  description: 'Solicitud ITSE',
  applicantName: 'María Pérez',
  applicantCondition: 'PROPIETARIO',
  applicantAddress: 'Av. Prueba 123, Miraflores',
  applicantDocumentType: 'DNI',
  applicantDocumentNumber: '00123456',
  applicantEmail: 'maria@example.com',
  applicantPhone: '+51999111222',
  applicantPhoneCountry: 'PE',
  establishmentBusinessName: 'Comercio de prueba',
  establishmentAddress: 'Av. Ejemplo 123',
  establishmentDistrict: 'San Miguel',
  establishmentActivity: 'Venta de abarrotes',
  establishmentOpeningHours: 'Lunes a sábado, 08:00 a 20:00',
  establishmentArea: 85.75,
  establishmentFloorCount: 3,
  establishmentOperatingFloors: 'Sótano, 1, 2',
  establishmentRiskDeclaration: buildRiskDeclaration(),
};

describe('Request fields', () => {
  it('allows submitting without a locality or address reference', () => {
    expect(() => validateRequestFields(complete, true)).not.toThrow();
    expect(() =>
      validateRequestFields(
        { ...complete, establishmentReference: '', establishmentLocality: '' },
        true,
      ),
    ).not.toThrow();
    expect(() =>
      validateRequestFields(
        {
          ...complete,
          establishmentReference: null,
          establishmentLocality: null,
        },
        true,
      ),
    ).not.toThrow();
  });

  it('trims optional location details without changing accents or punctuation', () => {
    const fields = normalizeRequestFields({
      ...complete,
      establishmentReference:
        '  Frente al parque José de San Martín, puerta azul.  ',
      establishmentLocality: '  Urbanización Maranga  ',
    });
    expect(fields.establishmentReference).toBe(
      'Frente al parque José de San Martín, puerta azul.',
    );
    expect(fields.establishmentLocality).toBe('Urbanización Maranga');
    expect(() => validateRequestFields(fields, true)).not.toThrow();
  });

  it.each([
    ['establishmentReference', 301],
    ['establishmentLocality', 101],
  ])(
    'rejects an excessive length in %s for drafts and submissions',
    (field, length) => {
      const fields = { ...complete, [field]: 'a'.repeat(length as number) };
      expect(() => validateRequestFields(fields, false)).toThrow(
        BadRequestException,
      );
      expect(() => validateRequestFields(fields, true)).toThrow(
        BadRequestException,
      );
    },
  );

  it.each([
    'NO_REQUIERE_LICENCIA',
    'CERTIFICADO_NO_RENOVADO',
    'MODIFICACION_AMPLIACION',
  ])('allows application case %s', (applicationCase) => {
    expect(() =>
      validateRequestFields({ ...complete, applicationCase }, true),
    ).not.toThrow();
  });

  it('keeps an empty application case and function selection in a draft', () => {
    const fields = {
      ...complete,
      applicationCase: null,
      establishmentFunctions: [],
    };
    expect(() => validateRequestFields(fields, false)).not.toThrow();
    expect(() => validateRequestFields(fields, true)).toThrow(
      BadRequestException,
    );
  });

  it('allows all eight functions together', () => {
    expect(() =>
      validateRequestFields(
        {
          ...complete,
          establishmentFunctions: [
            'ALMACEN',
            'COMERCIO',
            'EDUCACION',
            'ENCUENTRO',
            'HOSPEDAJE',
            'INDUSTRIAL',
            'OFICINAS_ADMINISTRATIVAS',
            'SALUD',
          ],
        },
        true,
      ),
    ).not.toThrow();
  });

  it.each([[], ['COMERCIO', 'COMERCIO'], ['DESCONOCIDA'], ['comercio']])(
    'rejects invalid function selection %j',
    (...functions) => {
      expect(() =>
        validateRequestFields(
          { ...complete, establishmentFunctions: functions as string[] },
          true,
        ),
      ).toThrow(BadRequestException);
    },
  );

  it.each(['PROPIETARIO', 'REPRESENTANTE_LEGAL', 'CONDUCTOR_ADMINISTRADOR'])(
    'accepts applicant condition %s',
    (condition) => {
      expect(() =>
        validateRequestFields(
          { ...complete, applicantCondition: condition },
          true,
        ),
      ).not.toThrow();
    },
  );

  it('allows an incomplete applicant in a draft and requires condition and address on submission', () => {
    const fields = {
      ...complete,
      applicantCondition: null,
      applicantAddress: '',
    };
    expect(() => validateRequestFields(fields, false)).not.toThrow();
    expect(() => validateRequestFields(fields, true)).toThrow(
      BadRequestException,
    );
  });

  it('trims the applicant address and allows a district outside San Miguel', () => {
    const fields = normalizeRequestFields({
      ...complete,
      applicantAddress: '  Av. Ejemplo 45, Miraflores  ',
    });
    expect(fields.applicantAddress).toBe('Av. Ejemplo 45, Miraflores');
    expect(fields.establishmentDistrict).toBe('San Miguel');
    expect(() => validateRequestFields(fields, true)).not.toThrow();
  });

  it('keeps numeric fields empty in an incomplete draft and requires them on submission', () => {
    const fields = {
      ...complete,
      establishmentArea: null,
      establishmentFloorCount: null,
    };
    expect(() => validateRequestFields(fields, false)).not.toThrow();
    expect(() => validateRequestFields(fields, true)).toThrow(
      BadRequestException,
    );
  });

  it('trims text and structures levels without changing a decimal area', () => {
    const fields = normalizeRequestFields({
      ...complete,
      establishmentActivity: '  Venta de abarrotes  ',
      establishmentOpeningHours: '  Horario variable: 08:00 a 20:00  ',
      establishmentOperatingFloors: ' Sótano , 1,2 ',
    });
    expect(fields.establishmentActivity).toBe('Venta de abarrotes');
    expect(fields.establishmentOpeningHours).toBe(
      'Horario variable: 08:00 a 20:00',
    );
    expect(fields.establishmentOperatingFloors).toBe('Sótano, 1, 2');
    expect(fields.establishmentArea).toBe(85.75);
    expect(() => validateRequestFields(fields, true)).not.toThrow();
  });

  it.each([
    'Sótano',
    'Semisótano, planta baja, 1, 2',
    'Sótano 2, Sótano 1, 1',
    '1, 2',
  ])('allows the levels %s', (levels) => {
    expect(() =>
      validateRequestFields(
        { ...complete, establishmentOperatingFloors: levels },
        true,
      ),
    ).not.toThrow();
  });

  it.each([
    ['establishmentArea', 0],
    ['establishmentArea', -1],
    ['establishmentArea', NaN],
    ['establishmentArea', Infinity],
    ['establishmentFloorCount', 0],
    ['establishmentFloorCount', -1],
    ['establishmentFloorCount', 1.5],
    ['establishmentFloorCount', 2147483648],
  ])('rejects invalid numeric field %s on submission', (field, value) => {
    expect(() =>
      validateRequestFields({ ...complete, [field]: value }, true),
    ).toThrow(BadRequestException);
  });

  it.each(['1,,2', '0', '-1', '1.5', 'primer piso'])(
    'rejects invalid level notation %s',
    (levels) => {
      expect(() =>
        validateRequestFields(
          { ...complete, establishmentOperatingFloors: levels },
          true,
        ),
      ).toThrow(BadRequestException);
    },
  );

  it('allows submitting without a RUC when it does not apply', () => {
    expect(() => validateRequestFields(complete, true)).not.toThrow();
    expect(() =>
      validateRequestFields({ ...complete, establishmentRuc: '' }, true),
    ).not.toThrow();
  });

  it('trims the business name and preserves leading zeroes in the RUC', () => {
    const fields = normalizeRequestFields({
      ...complete,
      establishmentBusinessName: '  María y José S.A.C.  ',
      establishmentRuc: ' 00123456789 ',
    });
    expect(fields.establishmentBusinessName).toBe('María y José S.A.C.');
    expect(fields.establishmentRuc).toBe('00123456789');
    expect(() => validateRequestFields(fields, true)).not.toThrow();
  });

  it('allows a partial RUC in a draft but requires its full format on submission', () => {
    const fields = { ...complete, establishmentRuc: '001' };
    expect(() => validateRequestFields(fields, false)).not.toThrow();
    expect(() => validateRequestFields(fields, true)).toThrow(
      BadRequestException,
    );
  });

  it('normalizes contact data while preserving accents and leading zeroes', () => {
    const values = normalizeRequestFields({
      ...complete,
      applicantName: '  María Pérez  ',
      applicantEmail: '  MARIA@EXAMPLE.COM  ',
      applicantDocumentType: ' dni ',
      applicantDocumentNumber: ' 00123456 ',
      applicantPhone: ' +51 (999) 111-222 ',
    });
    expect(values).toEqual(complete);
    expect(() => validateRequestFields(values, true)).not.toThrow();
  });

  it('allows incomplete drafts, including partially entered contact data', () => {
    expect(() => validateRequestFields({}, false)).not.toThrow();
    expect(() =>
      validateRequestFields(
        { applicantEmail: 'maria@', applicantDocumentNumber: '001' },
        false,
      ),
    ).not.toThrow();
  });

  it.each([
    ['PE', '999111222', '+51999111222'],
    ['US', '(202) 555-0123', '+12025550123'],
    ['CA', '4165550123', '+14165550123'],
  ])(
    'validates and formats a national number from %s',
    (country, number, expected) => {
      const values = normalizeRequestFields({
        ...complete,
        applicantPhoneCountry: country,
        applicantPhone: number,
      });
      expect(values.applicantPhone).toBe(expected);
      expect(values.applicantPhoneCountry).toBe(country);
      expect(() => validateRequestFields(values, true)).not.toThrow();
    },
  );

  it.each([
    ['PE', '99911122'],
    ['PE', '+12025550123'],
    ['CA', '+12025550123'],
    ['US', '+14165550123'],
    ['PE', '+51999111222 ext. 123'],
    ['PE', 'llamar al +51999111222'],
  ])(
    'rejects a phone incompatible with %s without extracting or discarding data',
    (country, number) => {
      const values = normalizeRequestFields({
        ...complete,
        applicantPhoneCountry: country,
        applicantPhone: number,
      });
      expect(() => validateRequestFields(values, true)).toThrow(
        BadRequestException,
      );
    },
  );

  it('infers the country for an existing international phone without a stored country', () => {
    const values = normalizeRequestFields({ applicantPhone: '+12025550123' });
    expect(values).toEqual({
      applicantPhone: '+12025550123',
      applicantPhoneCountry: 'US',
    });
  });

  it('keeps the selected country when saving an incomplete draft', () => {
    const values = normalizeRequestFields({
      applicantPhone: '',
      applicantPhoneCountry: 'CA',
    });
    expect(values).toEqual({ applicantPhone: '', applicantPhoneCountry: 'CA' });
    expect(() => validateRequestFields(values, false)).not.toThrow();
  });

  it('preserves a different district in a draft and rejects it on submission', () => {
    const values = normalizeRequestFields({
      ...complete,
      establishmentDistrict: 'Miraflores',
    });
    expect(values.establishmentDistrict).toBe('Miraflores');
    expect(() => validateRequestFields(values, false)).not.toThrow();
    expect(() => validateRequestFields(values, true)).toThrow(
      BadRequestException,
    );
  });

  it('allows an alphanumeric CE without applying the DNI length rule', () => {
    expect(() =>
      validateRequestFields(
        {
          ...complete,
          applicantDocumentType: 'CE',
          applicantDocumentNumber: 'AB001234567',
        },
        true,
      ),
    ).not.toThrow();
  });

  it.each([
    ['applicantDocumentType', 'RUC'],
    ['applicantDocumentNumber', '1234567'],
    ['applicantDocumentNumber', '123456789'],
    ['applicantDocumentNumber', '1234567A'],
    ['applicantEmail', 'invalid'],
    ['applicantPhone', '999ABC222'],
    ['applicantPhone', '123456'],
    ['applicantPhone', '+1234567890123456'],
    ['applicantPhoneCountry', 'ZZ'],
    ['establishmentDistrict', 'Miraflores'],
    ['establishmentBusinessName', '   '],
    ['establishmentBusinessName', 'a'.repeat(201)],
    ['establishmentRuc', '1234567890'],
    ['establishmentRuc', '123456789012'],
    ['establishmentRuc', '1234567890A'],
    ['applicantName', '   '],
    ['applicantCondition', 'ORGANIZADOR'],
    ['applicationCase', 'OTRO'],
    ['applicantAddress', '   '],
    ['applicantAddress', 'a'.repeat(301)],
    ['title', 'a'.repeat(201)],
  ])('rejects invalid %s with an error for that field', (field, value) => {
    try {
      validateRequestFields({ ...complete, [field]: value }, true);
      throw new Error('Expected validation to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toEqual({
        message: 'Revisa los campos marcados.',
        errors: { [field]: expect.any(String) },
      });
    }
  });

  it('limits draft field lengths too', () => {
    expect(() =>
      validateRequestFields({ description: 'a'.repeat(2001) }, false),
    ).toThrow(BadRequestException);
  });

  it('allows submitting without description while enforcing its maximum length', () => {
    expect(() =>
      validateRequestFields({ ...complete, description: '' }, true),
    ).not.toThrow();
    expect(() =>
      validateRequestFields({ ...complete, description: undefined }, true),
    ).not.toThrow();
    expect(() =>
      validateRequestFields(
        { ...complete, description: 'a'.repeat(2001) },
        true,
      ),
    ).toThrow(BadRequestException);
  });

  it('allows omitting the Annex 2 declaration in drafts and requires it on submission', () => {
    const withoutDeclaration = {
      ...complete,
      establishmentRiskDeclaration: undefined,
    };
    expect(() => validateRequestFields(withoutDeclaration, false)).not.toThrow();
    expect(() => validateRequestFields(withoutDeclaration, true)).toThrow(
      BadRequestException,
    );
  });

  it('rejects criteria marked APLICA for functions that were not selected', () => {
    const invalidDeclaration = buildRiskDeclaration({
      criteria: { '1.1': 'APLICA' },
    });
    expect(() =>
      validateRequestFields(
        {
          ...complete,
          establishmentFunctions: ['COMERCIO'],
          establishmentRiskDeclaration: invalidDeclaration,
        },
        true,
      ),
    ).toThrow(BadRequestException);
  });

  it('requires boolean additional factors and accepted declaration on submission', () => {
    expect(() =>
      validateRequestFields(
        {
          ...complete,
          establishmentRiskDeclaration: buildRiskDeclaration({
            additionalFactors: { glpOrFuel: null, boiler: false },
          }),
        },
        true,
      ),
    ).toThrow(BadRequestException);

    expect(() =>
      validateRequestFields(
        {
          ...complete,
          establishmentRiskDeclaration: buildRiskDeclaration({
            declarationAccepted: false,
          }),
        },
        true,
      ),
    ).toThrow(BadRequestException);
  });
});
