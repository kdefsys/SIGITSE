import React, { useState } from 'react';
import axios from 'axios';
import { getCountryCallingCode, isSupportedCountry, parsePhoneNumberFromString } from 'libphonenumber-js/max';
import api from '../api/axios';
import type { ApplicantProfile, ItseRequest } from '../types';
import {
  applicationCaseOptions,
  establishmentFunctionOptions,
  itseProcedureLabel,
} from '../itse-options';
import { riskCriterionOptions, type EstablishmentRiskDeclaration } from '../risk-declaration-options';
import { isValidEmail } from '../utils/request-workflow';
import { Modal } from './ui/Modal';
import { AlertCircleIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon } from './ui/Icons';

interface DraftFields {
  applicationCase: string;
  title: string;
  description: string;
  applicantName: string;
  applicantCondition: string;
  applicantAddress: string;
  applicantDocumentType: string;
  applicantDocumentNumber: string;
  applicantEmail: string;
  applicantPhone: string;
  applicantPhoneCountry: string;
  establishmentBusinessName: string;
  establishmentRuc: string;
  establishmentAddress: string;
  establishmentReference: string;
  establishmentLocality: string;
  establishmentDistrict: string;
  establishmentActivity: string;
  establishmentOpeningHours: string;
  establishmentArea: string;
  establishmentFloorCount: string;
  establishmentOperatingFloors: string;
}

type FieldName = keyof DraftFields;
type FieldErrors = Partial<Record<FieldName, string>>;
type WizardStep = 1 | 2 | 3;

const optionalFields: FieldName[] = ['description', 'establishmentRuc', 'establishmentReference', 'establishmentLocality'];

const stepOneFields: FieldName[] = ['applicationCase', 'applicantCondition'];
const stepTwoFields: FieldName[] = [
  'establishmentBusinessName',
  'title',
  'establishmentRuc',
  'establishmentActivity',
  'establishmentOpeningHours',
  'establishmentArea',
  'establishmentFloorCount',
  'establishmentOperatingFloors',
  'establishmentAddress',
  'establishmentReference',
  'establishmentLocality',
  'establishmentDistrict',
  'description',
];

const fieldLimits: Partial<Record<FieldName, number>> = {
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
};

const WIZARD_STEPS: ReadonlyArray<{ id: WizardStep; label: string }> = [
  { id: 1, label: 'Procedimiento y solicitante' },
  { id: 2, label: 'Datos del establecimiento' },
  { id: 3, label: 'Declaración Anexo 2' },
];

interface Props {
  isOpen: boolean;
  draft: ItseRequest | null;
  profile: ApplicantProfile | null;
  onClose: () => void;
  onSuccess: (notice?: string) => void | Promise<void>;
}

export const CreateRequestModal: React.FC<Props> = ({ isOpen, draft, profile, onClose, onSuccess }) => {
  const [fields, setFields] = useState<DraftFields>(() => {
    const storedPhone = profile?.phone ?? draft?.applicantPhone ?? '';
    const parsedPhone = parsePhoneNumberFromString(storedPhone, { defaultCountry: 'PE', extract: false });
    const country = profile?.phoneCountry || draft?.applicantPhoneCountry || parsedPhone?.country || 'PE';
    const prefix = isSupportedCountry(country) ? `+${getCountryCallingCode(country)}` : '';
    return {
      applicationCase: draft?.applicationCase ?? '',
      title: draft?.title ?? '',
      description: draft?.description ?? '',
      applicantName: profile?.name ?? draft?.applicantName ?? '',
      applicantCondition: draft?.applicantCondition ?? '',
      applicantAddress: profile?.address ?? draft?.applicantAddress ?? '',
      applicantDocumentType: profile?.documentType ?? draft?.applicantDocumentType ?? '',
      applicantDocumentNumber: profile?.documentNumber ?? draft?.applicantDocumentNumber ?? '',
      applicantEmail: profile?.email ?? draft?.applicantEmail ?? '',
      applicantPhone:
        parsedPhone?.country === country && !parsedPhone.ext
          ? parsedPhone.nationalNumber
          : prefix && storedPhone.startsWith(prefix)
            ? storedPhone.slice(prefix.length)
            : storedPhone,
      applicantPhoneCountry: profile?.phoneCountry ?? country,
      establishmentBusinessName: draft?.establishmentBusinessName ?? '',
      establishmentRuc: draft?.establishmentRuc ?? '',
      establishmentAddress: draft?.establishmentAddress ?? '',
      establishmentReference: draft?.establishmentReference ?? '',
      establishmentLocality: draft?.establishmentLocality ?? '',
      establishmentDistrict: draft ? draft.establishmentDistrict ?? '' : 'San Miguel',
      establishmentActivity: draft?.establishmentActivity ?? '',
      establishmentOpeningHours: draft?.establishmentOpeningHours ?? '',
      establishmentArea: draft?.establishmentArea == null ? '' : String(draft.establishmentArea),
      establishmentFloorCount: draft?.establishmentFloorCount == null ? '' : String(draft.establishmentFloorCount),
      establishmentOperatingFloors: draft?.establishmentOperatingFloors ?? '',
    };
  });
  const [step, setStep] = useState<WizardStep>(1);
  const [establishmentFunctions, setEstablishmentFunctions] = useState<ItseRequest['establishmentFunctions']>(
    () => draft?.establishmentFunctions ?? [],
  );
  const [riskDeclaration, setRiskDeclaration] = useState<EstablishmentRiskDeclaration>(() =>
    draft?.establishmentRiskDeclaration ?? {
      version: 'ANITSE_20250528_200' as const,
      criteria: {},
      additionalFactors: { glpOrFuel: null, boiler: null },
      declarationAccepted: false,
    },
  );
  const [riskDeclarationError, setRiskDeclarationError] = useState('');
  const [functionsError, setFunctionsError] = useState('');
  const [savedDraftId, setSavedDraftId] = useState(draft?.id);
  const [action, setAction] = useState<'draft' | 'present' | null>(null);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const loading = action !== null;
  if (!isOpen) return null;

  const changeField = (name: FieldName, value: string) => {
    setFields((current) => ({ ...current, [name]: value }));
    setFieldErrors((current) => ({
      ...current,
      [name]: undefined,
      ...(name === 'applicantDocumentType' ? { applicantDocumentNumber: undefined } : {}),
      ...(name === 'applicantPhoneCountry' ? { applicantPhone: undefined } : {}),
    }));
  };

  const buildDraftPayload = () => {
    const values = Object.fromEntries(
      Object.entries(fields).map(([name, value]) => [name, value.trim()]),
    ) as unknown as DraftFields;
    values.applicantEmail = values.applicantEmail.toLowerCase();
    values.applicantDocumentType = values.applicantDocumentType.toUpperCase();
    values.applicantDocumentNumber = values.applicantDocumentNumber.toUpperCase();
    values.applicantPhone = values.applicantPhone.replace(/[\s()-]/g, '');
    const country = values.applicantPhoneCountry;
    const phone = isSupportedCountry(country)
      ? parsePhoneNumberFromString(values.applicantPhone, { defaultCountry: country, extract: false })
      : undefined;
    const validPhone = phone?.isValid() && phone.country === country && !phone.ext;
    if (values.applicantPhone) {
      if (validPhone && phone) values.applicantPhone = phone.number;
      else if (isSupportedCountry(country) && !values.applicantPhone.startsWith('+')) {
        values.applicantPhone = `+${getCountryCallingCode(country)}${values.applicantPhone}`;
      }
    }
    const numericValues = {
      establishmentArea: values.establishmentArea === '' ? null : Number(values.establishmentArea),
      establishmentFloorCount: values.establishmentFloorCount === '' ? null : Number(values.establishmentFloorCount),
    };
    return { values, numericValues, country, validPhone };
  };

  const validateFieldsFor = (
    targetNames: readonly FieldName[],
    requireAll: boolean,
  ): FieldErrors => {
    const { values, numericValues, country, validPhone } = buildDraftPayload();
    const errors: FieldErrors = {};

    for (const name of targetNames) {
      const limit = fieldLimits[name];
      if (limit !== undefined && values[name].length > limit) {
        errors[name] = `Máximo ${limit} caracteres.`;
      }
    }

    if (targetNames.includes('establishmentArea')) {
      const area = numericValues.establishmentArea;
      if (area != null && (!Number.isFinite(area) || (requireAll && area <= 0))) {
        errors.establishmentArea = 'Ingresa un área mayor que cero.';
      }
    }
    if (targetNames.includes('establishmentFloorCount')) {
      const floors = numericValues.establishmentFloorCount;
      if (
        floors != null &&
        (!Number.isFinite(floors) ||
          !Number.isInteger(floors) ||
          floors < -2147483648 ||
          floors > 2147483647 ||
          (requireAll && floors <= 0))
      ) {
        errors.establishmentFloorCount = 'Ingresa un número entero de pisos mayor que cero.';
      }
    }

    if (requireAll) {
      for (const name of targetNames) {
        if (!values[name] && !optionalFields.includes(name)) {
          errors[name] = 'Completa este campo.';
        }
      }
      if (
        targetNames.includes('applicationCase') &&
        values.applicationCase &&
        !applicationCaseOptions.some((option) => option.value === values.applicationCase)
      ) {
        errors.applicationCase = 'Selecciona un supuesto de aplicación válido.';
      }
      if (
        targetNames.includes('applicantCondition') &&
        values.applicantCondition &&
        !['PROPIETARIO', 'REPRESENTANTE_LEGAL', 'CONDUCTOR_ADMINISTRADOR'].includes(values.applicantCondition)
      ) {
        errors.applicantCondition = 'Selecciona una condición válida del solicitante.';
      }
      if (targetNames.includes('establishmentRuc') && values.establishmentRuc && !/^\d{11}$/.test(values.establishmentRuc)) {
        errors.establishmentRuc = 'El RUC debe tener 11 dígitos.';
      }
      if (targetNames.includes('applicantEmail') && values.applicantEmail && !isValidEmail(values.applicantEmail)) {
        errors.applicantEmail = 'Ingresa un correo electrónico válido.';
      }
      if (targetNames.includes('applicantPhone') && (!isSupportedCountry(country) || (values.applicantPhone && !validPhone))) {
        errors.applicantPhone = 'Actualiza tu teléfono desde «Mi cuenta» con un número válido.';
      }
      if (targetNames.includes('establishmentDistrict') && values.establishmentDistrict !== 'San Miguel') {
        errors.establishmentDistrict = 'Confirma que el establecimiento está en San Miguel, Lima.';
      }
      if (
        targetNames.includes('establishmentOperatingFloors') &&
        values.establishmentOperatingFloors &&
        !values.establishmentOperatingFloors
          .split(',')
          .every((floor) => /^(?:[1-9]\d*|planta baja|s[oó]tano(?: [1-9]\d*)?|semis[oó]tano(?: [1-9]\d*)?)$/i.test(floor.trim()))
      ) {
        errors.establishmentOperatingFloors =
          'Separa con comas los pisos: sótano, semisótano, planta baja o números de piso.';
      }
    }

    return errors;
  };

  const focusStepField = (targetStep: WizardStep, fieldName?: string) => {
    setStep(targetStep);
    if (!fieldName) return;
    window.requestAnimationFrame(() => {
      document.getElementById(`request-${fieldName}`)?.focus();
    });
  };

  const goNextStep = () => {
    setError('');
    if (step === 1) {
      const errors = validateFieldsFor([...stepOneFields, 'applicantName', 'applicantAddress', 'applicantDocumentType', 'applicantDocumentNumber', 'applicantEmail', 'applicantPhone'], true);
      setFieldErrors(errors);
      const first = Object.keys(errors)[0];
      if (first) {
        setError('Completa los campos obligatorios del Paso 1 para continuar.');
        focusStepField(1, first);
        return;
      }
      setStep(2);
      return;
    }

    if (step === 2) {
      const errors = validateFieldsFor(stepTwoFields, true);
      setFieldErrors(errors);
      const first = Object.keys(errors)[0];
      if (first) {
        setError('Revisa los datos del establecimiento antes de pasar al Anexo 2.');
        focusStepField(2, first);
        return;
      }
      setStep(3);
    }
  };

  const selectedCriteria = riskCriterionOptions
    .filter(({ function: functionValue }) => establishmentFunctions.includes(functionValue))
    .flatMap(({ criteria }) => criteria.map(([code]) => code));
  const answeredCriteriaCount = selectedCriteria.filter((code) => Boolean(riskDeclaration.criteria[code])).length;

  const save = async (present: boolean) => {
    if (loading) return;
    setError('');

    const allTargetNames = Object.keys(fields) as FieldName[];
    const errors = validateFieldsFor(allTargetNames, present);
    setFieldErrors(errors);

    const firstError = Object.keys(errors)[0] as FieldName | undefined;
    if (firstError) {
      const targetStep: WizardStep = stepOneFields.includes(firstError) ? 1 : 2;
      setError('Revisa los campos marcados antes de continuar.');
      focusStepField(targetStep, firstError);
      return;
    }

    const selectedFunctionsError =
      present && !establishmentFunctions.length ? 'Selecciona al menos una función del establecimiento.' : '';
    setFunctionsError(selectedFunctionsError);

    const declarationError =
      present &&
      (!selectedCriteria.every((code) => riskDeclaration.criteria[code])
        ? 'Indica si cada característica de las funciones elegidas aplica o no corresponde.'
        : riskDeclaration.additionalFactors.glpOrFuel === null || riskDeclaration.additionalFactors.boiler === null
          ? 'Responde los dos factores adicionales del Anexo 2.'
          : !riskDeclaration.declarationAccepted
            ? 'Confirma que la información declarada es correcta.'
            : '');
    setRiskDeclarationError(declarationError || '');

    if (present && (selectedFunctionsError || declarationError)) {
      setError(selectedFunctionsError || declarationError || 'Revisa la declaración del Anexo 2.');
      setStep(3);
      return;
    }

    setAction(present ? 'present' : 'draft');
    const { values, numericValues } = buildDraftPayload();
    const allCriteria = riskCriterionOptions.flatMap(({ function: functionValue, criteria }) =>
      criteria.map(([code]) => [code, establishmentFunctions.includes(functionValue)] as const),
    );
    let id = savedDraftId;
    let saved = false;
    try {
      const declarationToSave = present
        ? {
            ...riskDeclaration,
            criteria: Object.fromEntries(
              allCriteria.map(([code, appliesToSelectedFunction]) => [
                code,
                appliesToSelectedFunction ? riskDeclaration.criteria[code] : 'NO_CORRESPONDE',
              ]),
            ),
          }
        : riskDeclaration;

      const payload = {
        ...values,
        ...numericValues,
        applicantCondition: values.applicantCondition || null,
        applicationCase: values.applicationCase || null,
        establishmentFunctions,
        establishmentRiskDeclaration: declarationToSave,
      };

      if (id) {
        await api.patch(`/itse/${id}/draft`, payload);
      } else {
        const response = await api.post<ItseRequest>('/itse/drafts', payload);
        id = response.data.id;
        setSavedDraftId(id);
      }
      saved = true;

      if (present) {
        await api.post(`/itse/${id}/request-classification`);
      }
      await onSuccess(
        present
          ? `Expediente #${id} enviado para clasificación de riesgo (Anexo 3).`
          : `Borrador #${id} guardado correctamente.`,
      );
      onClose();
    } catch (err: unknown) {
      const response = axios.isAxiosError<{
        message?: string | string[];
        errors?: FieldErrors & { establishmentFunctions?: string; establishmentRiskDeclaration?: string };
      }>(err)
        ? err.response?.data
        : undefined;
      const message = response?.message;
      if (response?.errors) {
        if (response.errors.establishmentFunctions) setFunctionsError(response.errors.establishmentFunctions);
        if (response.errors.establishmentRiskDeclaration) {
          setRiskDeclarationError(response.errors.establishmentRiskDeclaration);
        }
        const firstField = Object.keys(response.errors).find((key): key is FieldName => key in fields);
        if (firstField) {
          setFieldErrors(response.errors);
          const targetStep: WizardStep = stepOneFields.includes(firstField) ? 1 : 2;
          focusStepField(targetStep, firstField);
        } else if (response.errors.establishmentFunctions || response.errors.establishmentRiskDeclaration) {
          setStep(3);
        }
      }
      setError(Array.isArray(message) ? message.join(', ') : message || 'No se pudo completar la operación. Inténtalo nuevamente.');
      if (saved) await onSuccess();
    } finally {
      setAction(null);
    }
  };

  const renderField = (name: FieldName, label: string, type = 'text', placeholder?: string) => {
    const required = !optionalFields.includes(name);
    const props = {
      id: `request-${name}`,
      name,
      value: fields[name],
      required,
      'aria-invalid': Boolean(fieldErrors[name]),
      'aria-describedby': fieldErrors[name] ? `request-${name}-error` : undefined,
      className: 'field-control',
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
        changeField(name, e.target.value),
    };

    return (
      <div className="field">
        <label htmlFor={props.id} className="field-label">
          {label} {required && <span aria-hidden="true" className="field-required">*</span>}
        </label>
        {name === 'applicationCase' ? (
          <select {...props}>
            <option value="">Selecciona una opción</option>
            {applicationCaseOptions.map(({ value, label: optionLabel }) => (
              <option key={value} value={value}>
                {optionLabel}
              </option>
            ))}
          </select>
        ) : name === 'applicantCondition' ? (
          <select {...props}>
            <option value="">Selecciona una opción</option>
            <option value="PROPIETARIO">Propietario</option>
            <option value="REPRESENTANTE_LEGAL">Representante legal</option>
            <option value="CONDUCTOR_ADMINISTRADOR">Conductor / administrador</option>
          </select>
        ) : name === 'description' ? (
          <textarea
            {...props}
            rows={3}
            placeholder={placeholder}
            style={{ minHeight: '78px' }}
          />
        ) : (
          <input
            {...props}
            type={type}
            step={type === 'number' ? (name === 'establishmentArea' ? 'any' : '1') : undefined}
            inputMode={
              name === 'establishmentArea'
                ? 'decimal'
                : name === 'establishmentRuc' || name === 'establishmentFloorCount'
                  ? 'numeric'
                  : undefined
            }
            placeholder={placeholder}
          />
        )}
        {fieldErrors[name] && (
          <p id={`request-${name}-error`} className="field-error">
            {fieldErrors[name]}
          </p>
        )}
        {name === 'applicationCase' && fields.applicationCase && (
          <p className="field-hint">
            {applicationCaseOptions.find((option) => option.value === fields.applicationCase)?.description}
          </p>
        )}
      </div>
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      busy={loading}
      title={draft ? `Editar borrador #${draft.id}` : 'Nueva solicitud ITSE'}
      subtitle="Completa los 3 pasos para que la municipalidad clasifique el nivel de riesgo (Anexo 3)."
      footer={
        <>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" className="ds-btn ds-btn-md ds-btn-secondary" onClick={onClose} disabled={loading}>
              Cancelar
            </button>
            <button type="button" className="ds-btn ds-btn-md ds-btn-subtle" onClick={() => void save(false)} disabled={loading}>
              {action === 'draft' ? 'Guardando...' : 'Guardar borrador'}
            </button>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {step > 1 && (
              <button
                key="wizard-prev"
                type="button"
                className="ds-btn ds-btn-md ds-btn-secondary"
                disabled={loading}
                onClick={() => {
                  setError('');
                  setStep((current) => (current === 3 ? 2 : 1));
                }}
              >
                <ChevronLeftIcon size={15} /> Anterior
              </button>
            )}
            {step < 3 ? (
              <button
                key="wizard-next"
                type="button"
                className="ds-btn ds-btn-md ds-btn-primary"
                disabled={loading}
                onClick={goNextStep}
              >
                Siguiente <ChevronRightIcon size={15} />
              </button>
            ) : (
              <button
                key="wizard-submit"
                type="submit"
                form="create-request-wizard-form"
                className="ds-btn ds-btn-md ds-btn-primary"
                disabled={loading}
                aria-busy={loading}
              >
                {action === 'present' ? 'Enviando...' : 'Enviar para clasificación de riesgo'}
              </button>
            )}
          </div>
        </>
      }
    >
      <nav aria-label="Pasos del formulario">
        <div className="wizard-steps">
          {WIZARD_STEPS.map((item) => {
            const isActive = step === item.id;
            const isDone = item.id < step;
            return (
              <button
                key={item.id}
                type="button"
                disabled={loading || item.id > step}
                onClick={() => {
                  if (item.id < step) {
                    setError('');
                    setStep(item.id);
                  }
                }}
                className={`wizard-step ${isActive ? 'wizard-step-active' : isDone ? 'wizard-step-done' : ''}`}
              >
                <span className="wizard-step-num">
                  {isDone ? <CheckIcon size={13} /> : item.id}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {error && (
        <div className="ds-banner ds-banner-danger" role="alert">
          <AlertCircleIcon size={16} className="ds-banner-icon" />
          <span>{error}</span>
        </div>
      )}

      <form
        id="create-request-wizard-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save(true);
        }}
      >
        <fieldset disabled={loading} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          {step === 1 && (
            <>
              <div className="field">
                <label htmlFor="request-procedure-type" className="field-label">
                  Tipo de ITSE
                </label>
                <input
                  id="request-procedure-type"
                  value={itseProcedureLabel}
                  readOnly
                  className="field-control field-readonly"
                />
              </div>
              {renderField('applicationCase', 'Supuesto de aplicación')}
              {renderField('applicantCondition', 'Condición del solicitante')}

              <section
                aria-label="Datos del solicitante"
                style={{
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  padding: '0.85rem',
                  background: 'var(--bg-canvas)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                  <h4 style={{ fontSize: '0.88rem', color: 'var(--ink-strong)' }}>Datos del solicitante</h4>
                  <span style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
                    Provenientes de «Mi cuenta»
                  </span>
                </div>
                <dl className="request-detail-grid" style={{ gap: '0.6rem', fontSize: '0.83rem' }}>
                  <div>
                    <dt>Nombre completo</dt>
                    <dd>{fields.applicantName || 'Sin completar'}</dd>
                  </div>
                  <div>
                    <dt>Documento</dt>
                    <dd className="tnum">
                      {fields.applicantDocumentType && fields.applicantDocumentNumber
                        ? `${fields.applicantDocumentType} ${fields.applicantDocumentNumber}`
                        : 'Sin completar'}
                    </dd>
                  </div>
                  <div>
                    <dt>Correo electrónico</dt>
                    <dd>{fields.applicantEmail || 'Sin completar'}</dd>
                  </div>
                  <div>
                    <dt>Teléfono</dt>
                    <dd className="tnum">{fields.applicantPhone || 'Sin completar'}</dd>
                  </div>
                  <div className="request-detail-description">
                    <dt>Domicilio del solicitante</dt>
                    <dd>{fields.applicantAddress || 'Sin completar'}</dd>
                  </div>
                </dl>
              </section>
            </>
          )}

          {step === 2 && (
            <>
              <div className="field-row">
                {renderField('establishmentBusinessName', 'Razón social o titular')}
                {renderField('title', 'Nombre comercial', 'text', 'Ej: Local Comercial A-102')}
              </div>
              <div className="field-row">
                {renderField('establishmentRuc', 'RUC (si corresponde)', 'text', '11 dígitos')}
                {renderField('establishmentActivity', 'Giro o actividades', 'text', 'Ej: Venta de abarrotes')}
              </div>
              {renderField('establishmentOpeningHours', 'Horario de atención', 'text', 'Ej: Lunes a sábado, 08:00 a 20:00')}
              <div className="field-row">
                {renderField('establishmentArea', 'Área ocupada total (m²)', 'number', 'Ej: 85.5')}
                {renderField('establishmentFloorCount', 'Número de pisos de la edificación', 'number', 'Ej: 3')}
              </div>
              {renderField('establishmentOperatingFloors', 'Pisos o niveles donde funciona', 'text', 'Ej: Sótano, planta baja, 1, 2')}
              {renderField('establishmentAddress', 'Dirección del establecimiento', 'text', 'Av. / Jr. / Calle y número')}
              <div className="field-row">
                {renderField('establishmentReference', 'Referencia de dirección (opcional)', 'text', 'Ej: Frente al parque')}
                {renderField('establishmentLocality', 'Localidad (opcional)', 'text', 'Ej: Urbanización Maranga')}
              </div>

              <div className="fieldset-box" style={{ background: 'var(--bg-canvas)' }}>
                <h4 style={{ fontSize: '0.86rem', marginBottom: '0.55rem' }}>Ubicación del establecimiento</h4>
                <div className="field-row">
                  {[
                    ['department', 'Departamento', 'Lima'],
                    ['province', 'Provincia', 'Lima'],
                    ['district', 'Distrito', 'San Miguel'],
                  ].map(([id, label, value]) => (
                    <div key={id} className="field" style={{ marginBottom: 0 }}>
                      <label htmlFor={`request-location-${id}`} className="field-label">
                        {label}
                      </label>
                      <input
                        id={`request-location-${id}`}
                        value={value}
                        readOnly
                        aria-describedby="request-location-note"
                        className="field-control field-readonly"
                      />
                    </div>
                  ))}
                </div>
                <p id="request-location-note" className="field-hint">
                  Atención exclusiva para establecimientos ubicados en el distrito de San Miguel.
                </p>
                {fields.establishmentDistrict !== 'San Miguel' && (
                  <div style={{ marginTop: '0.5rem' }}>
                    <p className="field-error">
                      Este borrador indica: {fields.establishmentDistrict || 'distrito sin completar'}.
                    </p>
                    <button
                      id="request-establishmentDistrict"
                      type="button"
                      className="ds-btn ds-btn-sm ds-btn-secondary"
                      style={{ marginTop: '0.35rem' }}
                      aria-invalid={Boolean(fieldErrors.establishmentDistrict)}
                      onClick={() => changeField('establishmentDistrict', 'San Miguel')}
                    >
                      Confirmar San Miguel
                    </button>
                  </div>
                )}
              </div>

              {renderField('description', 'Observaciones adicionales (opcional)', 'text', 'Información adicional relevante para la revisión')}
            </>
          )}

          {step === 3 && (
            <>
              <fieldset
                id="request-establishmentFunctions"
                aria-invalid={Boolean(functionsError)}
                aria-describedby={functionsError ? 'request-functions-error' : undefined}
                className={`fieldset-box ${functionsError ? 'fieldset-box-error' : ''}`}
              >
                <legend className="field-label" style={{ padding: '0 0.35rem' }}>
                  Función del establecimiento <span aria-hidden="true" className="field-required">*</span>
                </legend>
                <p className="field-hint" style={{ marginTop: 0, marginBottom: '0.65rem' }}>
                  Selecciona una o más funciones económicas; sus características del Anexo 2 se mostrarán desplegadas debajo.
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '0.45rem' }}>
                  {establishmentFunctionOptions.map(({ value, label }) => (
                    <label
                      key={value}
                      htmlFor={`request-functions-${value}`}
                      style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.86rem', cursor: 'pointer' }}
                    >
                      <input
                        id={`request-functions-${value}`}
                        type="checkbox"
                        checked={establishmentFunctions.includes(value)}
                        onChange={(event) => {
                          setEstablishmentFunctions((current) =>
                            event.target.checked ? [...current, value] : current.filter((item) => item !== value),
                          );
                          if (!event.target.checked) {
                            const removedCodes: string[] =
                              riskCriterionOptions.find((item) => item.function === value)?.criteria.map(([code]) => code) ?? [];
                            setRiskDeclaration((current) => ({
                              ...current,
                              criteria: Object.fromEntries(
                                Object.entries(current.criteria).filter(([code]) => !removedCodes.includes(code)),
                              ),
                            }));
                          }
                          setError('');
                          setFunctionsError('');
                          setRiskDeclarationError('');
                        }}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
                {functionsError && (
                  <p id="request-functions-error" className="field-error">
                    {functionsError}
                  </p>
                )}
              </fieldset>

              <fieldset
                id="request-risk-declaration"
                className={`fieldset-box ${riskDeclarationError ? 'fieldset-box-error' : ''}`}
              >
                <legend className="field-label" style={{ padding: '0 0.35rem' }}>
                  Características declaradas (Anexo 2)
                </legend>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.65rem' }}>
                  <p className="field-hint" style={{ margin: 0 }}>
                    Indica si cada característica de tus funciones aplica o no corresponde. El funcionario clasificará el riesgo oficial.
                  </p>
                  {selectedCriteria.length > 0 && (
                    <span className="ds-lozenge ds-lozenge-info tnum">
                      Respondidos: {answeredCriteriaCount} de {selectedCriteria.length}
                    </span>
                  )}
                </div>

                {establishmentFunctions.length === 0 ? (
                  <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', padding: '0.5rem 0' }}>
                    Marca al menos una función arriba para responder sus criterios técnicos.
                  </p>
                ) : (
                  riskCriterionOptions
                    .filter(({ function: functionValue }) => establishmentFunctions.includes(functionValue))
                    .map(({ function: functionValue, label, criteria }) => (
                      <section
                        key={functionValue}
                        style={{
                          marginBottom: '0.85rem',
                          padding: '0.75rem',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-canvas)',
                        }}
                      >
                        <h4 style={{ fontSize: '0.88rem', color: 'var(--brand-primary)', marginBottom: '0.45rem' }}>
                          {label}
                        </h4>
                        {criteria.map(([code, criterionLabel]) => (
                          <div
                            key={code}
                            style={{ borderTop: '1px solid var(--border-subtle)', padding: '0.55rem 0', fontSize: '0.83rem' }}
                          >
                            <p style={{ marginBottom: '0.35rem', color: 'var(--ink-strong)' }}>
                              <strong className="mono">{code}</strong> · {criterionLabel}
                            </p>
                            <div style={{ display: 'flex', gap: '1.15rem', flexWrap: 'wrap' }}>
                              {(['APLICA', 'NO_CORRESPONDE'] as const).map((answer) => (
                                <label key={answer} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer' }}>
                                  <input
                                    type="radio"
                                    name={`request-risk-${code}`}
                                    checked={riskDeclaration.criteria[code] === answer}
                                    onChange={() => {
                                      setRiskDeclaration((current) => ({
                                        ...current,
                                        criteria: { ...current.criteria, [code]: answer },
                                      }));
                                      setError('');
                                      setRiskDeclarationError('');
                                    }}
                                  />
                                  <span>{answer === 'APLICA' ? 'Aplica' : 'No corresponde'}</span>
                                </label>
                              ))}
                            </div>
                          </div>
                        ))}
                      </section>
                    ))
                )}

                <div style={{ borderTop: '1px solid var(--border-default)', paddingTop: '0.75rem', marginTop: '0.5rem', fontSize: '0.84rem' }}>
                  <strong style={{ color: 'var(--ink-strong)' }}>Factores adicionales para todas las funciones</strong>
                  {([
                    ['glpOrFuel', 'Tanque de GLP en cantidad superior a 0.45 m³ y/o combustible líquido en cantidad superior a 1 m³.'],
                    ['boiler', 'El establecimiento usa caldero.'],
                  ] as const).map(([name, label]) => (
                    <div key={name} style={{ marginTop: '0.55rem' }}>
                      <p style={{ marginBottom: '0.25rem', color: 'var(--ink-body)' }}>{label}</p>
                      <div style={{ display: 'flex', gap: '1.15rem' }}>
                        {([true, false] as const).map((answer) => (
                          <label key={String(answer)} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer' }}>
                            <input
                              type="radio"
                              name={`request-risk-factor-${name}`}
                              checked={riskDeclaration.additionalFactors[name] === answer}
                              onChange={() => {
                                setRiskDeclaration((current) => ({
                                  ...current,
                                  additionalFactors: { ...current.additionalFactors, [name]: answer },
                                }));
                                setError('');
                                setRiskDeclarationError('');
                              }}
                            />
                            <span>{answer ? 'Sí' : 'No'}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <label
                  htmlFor="request-declaration-accepted"
                  style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', marginTop: '0.9rem', fontSize: '0.85rem', fontWeight: 500, cursor: 'pointer' }}
                >
                  <input
                    id="request-declaration-accepted"
                    type="checkbox"
                    checked={riskDeclaration.declarationAccepted}
                    onChange={(event) => {
                      setRiskDeclaration((current) => ({ ...current, declarationAccepted: event.target.checked }));
                      setError('');
                      setRiskDeclarationError('');
                    }}
                    style={{ marginTop: '0.2rem' }}
                  />
                  <span>Confirmo bajo carácter de declaración jurada que la información consignada es veraz.</span>
                </label>
                {riskDeclarationError && (
                  <p role="alert" className="field-error" style={{ marginTop: '0.45rem' }}>
                    {riskDeclarationError}
                  </p>
                )}
              </fieldset>
            </>
          )}
        </fieldset>
      </form>
    </Modal>
  );
};
