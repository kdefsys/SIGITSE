import { BadRequestException } from '@nestjs/common';
import { EstablishmentFunction } from '@prisma/client';
import { validateRiskDeclaration } from './risk-declaration';
import {
  ApplicantCondition,
  ItseApplicationCase,
} from '@prisma/client';
import { isEmail } from 'class-validator';
import {
  isSupportedCountry,
  parsePhoneNumberFromString,
} from 'libphonenumber-js/max';

const FIELD_LIMITS = {
  applicationCase: 32,
  title: 200,
  description: 2000,
  applicantName: 200,
  applicantCondition: 32,
  applicantAddress: 300,
  applicantDocumentType: 3,
  applicantDocumentNumber: 20,
  applicantEmail: 254,
  applicantPhone: 16,
  applicantPhoneCountry: 2,
  establishmentBusinessName: 200,
  establishmentRuc: 11,
  establishmentAddress: 300,
  establishmentReference: 300,
  establishmentLocality: 100,
  establishmentDistrict: 100,
  establishmentActivity: 500,
  establishmentOpeningHours: 200,
  establishmentOperatingFloors: 200,
} as const;

type TextField = keyof typeof FIELD_LIMITS;
const OPTIONAL_FIELDS = new Set<TextField>([
  'description',
  'applicantPhoneCountry',
  'establishmentRuc',
  'establishmentReference',
  'establishmentLocality',
]);
type RequestFields = Partial<Record<TextField, string | null>> & {
  establishmentFunctions?: string[] | null;
  establishmentArea?: number | null;
  establishmentFloorCount?: number | null;
  establishmentRiskDeclaration?: unknown;
};

export function normalizeRequestFields<T extends RequestFields>(fields: T): T {
  const normalized = Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [
      key,
      typeof value === 'string' ? value.trim() : value,
    ]),
  ) as T;
  if (normalized.applicantEmail != null) {
    normalized.applicantEmail = normalized.applicantEmail.toLowerCase();
  }
  if (normalized.applicantDocumentType != null) {
    normalized.applicantDocumentType =
      normalized.applicantDocumentType.toUpperCase();
  }
  if (normalized.applicantDocumentNumber != null) {
    normalized.applicantDocumentNumber =
      normalized.applicantDocumentNumber.toUpperCase();
  }
  if (normalized.applicantPhoneCountry != null) {
    normalized.applicantPhoneCountry =
      normalized.applicantPhoneCountry.toUpperCase();
  }
  if (normalized.applicantPhone) {
    normalized.applicantPhone = normalized.applicantPhone.replace(
      /[\s()-]/g,
      '',
    );
    if (!normalized.applicantPhoneCountry) {
      const inferred = parsePhoneNumberFromString(normalized.applicantPhone, {
        defaultCountry: 'PE',
        extract: false,
      });
      normalized.applicantPhoneCountry = inferred?.country ?? 'PE';
    }
    const country = normalized.applicantPhoneCountry;
    if (isSupportedCountry(country)) {
      const phone = parsePhoneNumberFromString(normalized.applicantPhone, {
        defaultCountry: country,
        extract: false,
      });
      if (phone?.isValid() && phone.country === country && !phone.ext) {
        normalized.applicantPhone = phone.number;
      }
    }
  }
  if (normalized.establishmentDistrict?.toLowerCase() === 'san miguel') {
    normalized.establishmentDistrict = 'San Miguel';
  }
  if (normalized.establishmentOperatingFloors) {
    normalized.establishmentOperatingFloors =
      normalized.establishmentOperatingFloors
        .split(',')
        .map((floor) => floor.trim())
        .join(', ');
  }
  return normalized;
}

export function validateRequestFields(
  fields: RequestFields,
  complete: boolean,
) {
  const errors: Partial<Record<keyof RequestFields, string>> = {};
  for (const [name, limit] of Object.entries(FIELD_LIMITS)) {
    const key = name as TextField;
    const value = fields[key];
    if (complete && !value?.trim() && !OPTIONAL_FIELDS.has(key))
      errors[key] = 'Completa este campo.';
    if (value && value.length > limit)
      errors[key] = `Máximo ${limit} caracteres.`;
  }
  for (const name of [
    'establishmentArea',
    'establishmentFloorCount',
  ] as const) {
    const value = fields[name];
    if (complete && value == null) errors[name] = 'Completa este campo.';
    if (
      value != null &&
      (!Number.isFinite(value) || (complete && value <= 0))
    ) {
      errors[name] =
        name === 'establishmentArea'
          ? 'Ingresa un área mayor que cero.'
          : 'Ingresa un número entero mayor que cero.';
    }
    if (
      name === 'establishmentFloorCount' &&
      value != null &&
      (!Number.isInteger(value) || value < -2147483648 || value > 2147483647)
    ) {
      errors[name] = 'Ingresa un número entero de pisos válido.';
    }
  }
  if (complete) {
    if (
      fields.applicationCase &&
      !Object.values(ItseApplicationCase).some(
        (value) => value === fields.applicationCase,
      )
    ) {
      errors.applicationCase = 'Selecciona un supuesto de aplicación válido.';
    }
    const functions = fields.establishmentFunctions;
    if (!functions?.length) {
      errors.establishmentFunctions =
        'Selecciona al menos una función del establecimiento.';
    } else if (
      !Array.isArray(functions) ||
      new Set(functions).size !== functions.length ||
      !functions.every((value) =>
        Object.values(EstablishmentFunction).some(
          (allowed) => allowed === value,
        ),
      )
    ) {
      errors.establishmentFunctions =
        'Selecciona funciones válidas sin repetir.';
    }
    if (
      fields.applicantCondition &&
      !Object.values(ApplicantCondition).some(
        (condition) => condition === fields.applicantCondition,
      )
    ) {
      errors.applicantCondition =
        'Selecciona una condición válida del solicitante.';
    }
    if (
      fields.establishmentOperatingFloors &&
      !fields.establishmentOperatingFloors
        .split(',')
        .every((floor) =>
          /^(?:[1-9]\d*|planta baja|s[oó]tano(?: [1-9]\d*)?|semis[oó]tano(?: [1-9]\d*)?)$/i.test(
            floor.trim(),
          ),
        )
    ) {
      errors.establishmentOperatingFloors =
        'Separa con comas los pisos: sótano, semisótano, planta baja o números de piso.';
    }
    if (fields.establishmentRuc && !/^\d{11}$/.test(fields.establishmentRuc)) {
      errors.establishmentRuc = 'El RUC debe tener 11 dígitos.';
    }
    if (
      fields.applicantDocumentType &&
      !['DNI', 'CE'].includes(fields.applicantDocumentType)
    ) {
      errors.applicantDocumentType = 'Selecciona DNI o carné de extranjería.';
    }
    if (fields.applicantDocumentNumber) {
      if (
        fields.applicantDocumentType === 'DNI' &&
        !/^\d{8}$/.test(fields.applicantDocumentNumber)
      ) {
        errors.applicantDocumentNumber = 'El DNI debe tener 8 dígitos.';
      }
      if (
        fields.applicantDocumentType === 'CE' &&
        !/^[A-Z0-9]{1,20}$/.test(fields.applicantDocumentNumber)
      ) {
        errors.applicantDocumentNumber =
          'El CE admite hasta 20 letras o dígitos.';
      }
    }
    if (fields.applicantEmail && !isEmail(fields.applicantEmail)) {
      errors.applicantEmail = 'Ingresa un correo electrónico válido.';
    }
    const country = fields.applicantPhoneCountry || 'PE';
    if (!isSupportedCountry(country)) {
      errors.applicantPhoneCountry = 'Selecciona un país válido.';
    } else if (fields.applicantPhone) {
      const phone = parsePhoneNumberFromString(fields.applicantPhone, {
        defaultCountry: country,
        extract: false,
      });
      if (!phone?.isValid() || phone.country !== country || phone.ext) {
        errors.applicantPhone =
          'Ingresa un teléfono válido para el país seleccionado.';
      }
    }
    if (
      fields.establishmentDistrict &&
      fields.establishmentDistrict !== 'San Miguel'
    ) {
      errors.establishmentDistrict =
        'Solo se admiten establecimientos de San Miguel, Lima.';
    }
  }
  const riskDeclarationError = validateRiskDeclaration(
    fields.establishmentRiskDeclaration,
    fields.establishmentFunctions as EstablishmentFunction[] | null | undefined,
    complete,
  );
  if (riskDeclarationError) {
    errors.establishmentRiskDeclaration = riskDeclarationError;
  }
  if (Object.keys(errors).length) {
    throw new BadRequestException({
      message: 'Revisa los campos marcados.',
      errors,
    });
  }
}
