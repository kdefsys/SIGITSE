import React, { useState } from 'react';
import axios from 'axios';
import { getCountries, getCountryCallingCode, isSupportedCountry, parsePhoneNumberFromString } from 'libphonenumber-js/max';
import api from '../api/axios';
import type { ApplicantProfile, ItseDocument, ItseProcedureCode, ItseRequest, Payment } from '../types';
import { ACADEMIC_WATERMARK } from '../academic-notice';
import {
  applicationCaseOptions,
  establishmentFunctionOptions,
  itseProcedureLabel,
  procedureCodeOptions,
  SIMULATED_PAYMENT_NOTICE,
} from '../itse-options';
import { riskCriterionOptions, type EstablishmentRiskDeclaration } from '../risk-declaration-options';

interface DraftFields {
  procedureCode: string;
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
const optionalFields: FieldName[] = ['description', 'establishmentRuc', 'establishmentReference', 'establishmentLocality'];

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

const regionNames = new Intl.DisplayNames(['es'], { type: 'region' });
const phoneCountries = getCountries()
  .map((code) => ({ code, name: regionNames.of(code) ?? code, prefix: `+${getCountryCallingCode(code)}` }))
  .sort((a, b) => a.code === 'PE' ? -1 : b.code === 'PE' ? 1 : a.name.localeCompare(b.name, 'es'));

interface Props {
  isOpen: boolean;
  draft: ItseRequest | null;
  profile: ApplicantProfile | null;
  onClose: () => void;
  onSuccess: () => void | Promise<void>;
}

export const CreateRequestModal: React.FC<Props> = ({ isOpen, draft, profile, onClose, onSuccess }) => {
  const [fields, setFields] = useState<DraftFields>(() => {
    const storedPhone = profile?.phone ?? draft?.applicantPhone ?? '';
    const parsedPhone = parsePhoneNumberFromString(storedPhone, { defaultCountry: 'PE', extract: false });
    const country = profile?.phoneCountry || draft?.applicantPhoneCountry || parsedPhone?.country || 'PE';
    const prefix = isSupportedCountry(country) ? `+${getCountryCallingCode(country)}` : '';
    return {
    procedureCode: draft?.procedureCode ?? '',
    applicationCase: draft?.applicationCase ?? '',
    title: draft?.title ?? '',
    description: draft?.description ?? '',
    applicantName: profile?.name ?? draft?.applicantName ?? '',
    applicantCondition: draft?.applicantCondition ?? '',
    applicantAddress: profile?.address ?? draft?.applicantAddress ?? '',
    applicantDocumentType: profile?.documentType ?? draft?.applicantDocumentType ?? '',
    applicantDocumentNumber: profile?.documentNumber ?? draft?.applicantDocumentNumber ?? '',
    applicantEmail: profile?.email ?? draft?.applicantEmail ?? '',
    applicantPhone: parsedPhone?.country === country && !parsedPhone.ext
      ? parsedPhone.nationalNumber
      : prefix && storedPhone.startsWith(prefix) ? storedPhone.slice(prefix.length) : storedPhone,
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
  const [establishmentFunctions, setEstablishmentFunctions] = useState<ItseRequest['establishmentFunctions']>(() => draft?.establishmentFunctions ?? []);
  const [riskDeclaration, setRiskDeclaration] = useState<EstablishmentRiskDeclaration>(() => draft?.establishmentRiskDeclaration ?? ({
    version: 'ANITSE_20250528_200' as const, criteria: {}, additionalFactors: { glpOrFuel: null, boiler: null }, declarationAccepted: false,
  } satisfies EstablishmentRiskDeclaration));
  const [riskDeclarationError, setRiskDeclarationError] = useState('');
  const [functionsError, setFunctionsError] = useState('');
  const [swornFile, setSwornFile] = useState<File | null>(null);
  const [swornError, setSwornError] = useState('');
  const [downloadingFormat, setDownloadingFormat] = useState(false);
  const [downloadingDocId, setDownloadingDocId] = useState<number | null>(null);
  const [uploadedSwornDeclarations, setUploadedSwornDeclarations] = useState<ItseDocument[]>(
    () => draft?.documents?.filter((doc) => doc.documentType === 'DECLARACION_JURADA') ?? [],
  );
  const [payments, setPayments] = useState<Payment[]>(() => draft?.payments ?? (draft?.payment ? [draft.payment] : []));
  const [paymentReceipt, setPaymentReceipt] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentError, setPaymentError] = useState('');
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [annullingPaymentId, setAnnullingPaymentId] = useState<number | null>(null);
  const [annulReason, setAnnulReason] = useState('');
  const [savedDraftId, setSavedDraftId] = useState(draft?.id);
  const [action, setAction] = useState<'draft' | 'present' | null>(null);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const loading = action !== null || paymentLoading;
  const activePayment = payments.find((item) => (item.status ?? 'REGISTRADO') === 'REGISTRADO') ?? null;
  const annulledPayments = payments.filter((item) => item.status === 'ANULADO');
  const selectedFee = procedureCodeOptions.find((option) => option.value === fields.procedureCode);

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

  const downloadAnnex4 = async () => {
    setDownloadingFormat(true);
    setSwornError('');
    try {
      const { data } = await api.get<Blob>('/itse/formats/anexo-4/download', { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'anexo-4-declaracion-jurada.pdf';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setSwornError('No se pudo descargar el formato oficial del Anexo 4.');
    } finally {
      setDownloadingFormat(false);
    }
  };

  const downloadExistingDocument = async (documentId: number, filename: string) => {
    if (!savedDraftId) return;
    setDownloadingDocId(documentId);
    setSwornError('');
    try {
      const { data } = await api.get<Blob>(`/itse/${savedDraftId}/documents/${documentId}/download`, {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setSwornError('No se pudo descargar la declaración jurada adjunta.');
    } finally {
      setDownloadingDocId(null);
    }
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

  const registerSimulatedPayment = async () => {
    if (loading) return;
    setPaymentError('');
    setError('');
    const receipt = paymentReceipt.trim();
    if (!fields.procedureCode) {
      setFieldErrors((current) => ({ ...current, procedureCode: 'Selecciona el procedimiento antes de registrar el pago.' }));
      document.getElementById('request-procedureCode')?.focus();
      return;
    }
    if (!receipt) {
      setPaymentError('Ingresa el número de comprobante u operación.');
      document.getElementById('request-payment-receipt')?.focus();
      return;
    }
    setPaymentLoading(true);
    try {
      let id = savedDraftId;
      if (!id) {
        const { values, numericValues } = buildDraftPayload();
        const draftResponse = await api.post<ItseRequest>('/itse/drafts', {
          ...values,
          ...numericValues,
          procedureCode: (values.procedureCode || null) as ItseProcedureCode | null,
          applicantCondition: values.applicantCondition || null,
          applicationCase: values.applicationCase || null,
          establishmentFunctions,
          establishmentRiskDeclaration: riskDeclaration,
        });
        id = draftResponse.data.id;
        setSavedDraftId(id);
      }
      const response = await api.post<Payment>(
        `/itse/${id}/payment`,
        {
          receiptNumber: receipt,
          paymentDate: paymentDate || undefined,
          procedureCode: fields.procedureCode,
        },
        { headers: { 'Idempotency-Key': crypto.randomUUID() } },
      );
      setPayments((current) => [response.data, ...current]);
      setPaymentReceipt('');
      await onSuccess();
    } catch (err: unknown) {
      const msg = axios.isAxiosError<{ message?: string | string[] }>(err)
        ? err.response?.data?.message
        : undefined;
      setPaymentError(Array.isArray(msg) ? msg.join(', ') : msg || 'No se pudo registrar el pago simulado.');
    } finally {
      setPaymentLoading(false);
    }
  };

  const confirmAnnulPayment = async (paymentId: number) => {
    if (loading || !savedDraftId) return;
    const reason = annulReason.trim();
    if (!reason) {
      setPaymentError('Indica el motivo de la anulación.');
      return;
    }
    setPaymentLoading(true);
    setPaymentError('');
    try {
      const response = await api.post<Payment>(
        `/itse/${savedDraftId}/payment/${paymentId}/annul`,
        { reason },
        { headers: { 'Idempotency-Key': crypto.randomUUID() } },
      );
      setPayments((current) =>
        current.map((item) => (item.id === response.data.id ? response.data : item)),
      );
      setAnnullingPaymentId(null);
      setAnnulReason('');
      await onSuccess();
    } catch (err: unknown) {
      const msg = axios.isAxiosError<{ message?: string | string[] }>(err)
        ? err.response?.data?.message
        : undefined;
      setPaymentError(Array.isArray(msg) ? msg.join(', ') : msg || 'No se pudo anular el pago.');
    } finally {
      setPaymentLoading(false);
    }
  };

  const save = async (present: boolean) => {
    if (loading) return;
    setError('');
    setPaymentError('');
    const { values, numericValues, country, validPhone } = buildDraftPayload();
    const errors: FieldErrors = {};
    const selectedFunctionsError = present && !establishmentFunctions.length ? 'Selecciona al menos una función del establecimiento.' : '';
    setFunctionsError(selectedFunctionsError);
    const selectedCriteria = riskCriterionOptions
      .filter(({ function: functionValue }) => establishmentFunctions.includes(functionValue))
      .flatMap(({ criteria }) => criteria.map(([code]) => code));
    const allCriteria = riskCriterionOptions.flatMap(({ function: functionValue, criteria }) =>
      criteria.map(([code]) => [code, establishmentFunctions.includes(functionValue)] as const),
    );
    const declarationError = present && (
      !selectedCriteria.every((code) => riskDeclaration.criteria[code])
        ? 'Indica si cada característica aplica o no corresponde.'
        : riskDeclaration.additionalFactors.glpOrFuel === null || riskDeclaration.additionalFactors.boiler === null
          ? 'Responde los dos factores adicionales del Anexo 2.'
          : !riskDeclaration.declarationAccepted
            ? 'Confirma que la información declarada es correcta.'
          : ''
    );
    setRiskDeclarationError(declarationError || '');
    for (const name of Object.keys(values) as FieldName[]) {
      const limit = fieldLimits[name];
      if (limit !== undefined && values[name].length > limit) errors[name] = `Máximo ${limit} caracteres.`;
    }
    for (const name of ['establishmentArea', 'establishmentFloorCount'] as const) {
      const value = numericValues[name];
      if (value != null && (!Number.isFinite(value) || (present && value <= 0))) {
        errors[name] = name === 'establishmentArea' ? 'Ingresa un área mayor que cero.' : 'Ingresa un número entero mayor que cero.';
      }
      if (name === 'establishmentFloorCount' && value != null &&
        (!Number.isInteger(value) || value < -2147483648 || value > 2147483647)) {
        errors[name] = 'Ingresa un número entero de pisos válido.';
      }
    }
    if (present) {
      if (values.applicationCase && !applicationCaseOptions.some((option) => option.value === values.applicationCase)) {
        errors.applicationCase = 'Selecciona un supuesto de aplicación válido.';
      }
      for (const name of Object.keys(values) as FieldName[]) {
        if (!values[name] && !optionalFields.includes(name)) errors[name] = 'Completa este campo.';
      }
      if (values.applicantCondition && !['PROPIETARIO', 'REPRESENTANTE_LEGAL', 'CONDUCTOR_ADMINISTRADOR'].includes(values.applicantCondition)) {
        errors.applicantCondition = 'Selecciona una condición válida del solicitante.';
      }
      if (values.establishmentRuc && !/^\d{11}$/.test(values.establishmentRuc)) {
        errors.establishmentRuc = 'El RUC debe tener 11 dígitos.';
      }
      if (values.applicantDocumentType && !['DNI', 'CE'].includes(values.applicantDocumentType)) {
        errors.applicantDocumentType = 'Selecciona DNI o carné de extranjería.';
      }
      if (values.applicantDocumentNumber) {
        if (values.applicantDocumentType === 'DNI' && !/^\d{8}$/.test(values.applicantDocumentNumber)) {
          errors.applicantDocumentNumber = 'El DNI debe tener 8 dígitos.';
        }
        if (values.applicantDocumentType === 'CE' && !/^[A-Z0-9]{1,20}$/.test(values.applicantDocumentNumber)) {
          errors.applicantDocumentNumber = 'El CE admite hasta 20 letras o dígitos.';
        }
      }
      if (values.applicantEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.applicantEmail)) {
        errors.applicantEmail = 'Ingresa un correo electrónico válido.';
      }
      if (!isSupportedCountry(country)) errors.applicantPhoneCountry = 'Selecciona un país válido.';
      if (values.applicantPhone && !validPhone) {
        errors.applicantPhone = 'Ingresa un teléfono válido para el país seleccionado.';
      }
      if (values.establishmentDistrict !== 'San Miguel') errors.establishmentDistrict = 'Confirma que el establecimiento está en San Miguel, Lima.';
      if (values.establishmentOperatingFloors && !values.establishmentOperatingFloors.split(',').every(
        (floor) => /^(?:[1-9]\d*|planta baja|s[oó]tano(?: [1-9]\d*)?|semis[oó]tano(?: [1-9]\d*)?)$/i.test(floor.trim()),
      )) {
        errors.establishmentOperatingFloors = 'Separa con comas los pisos: sótano, semisótano, planta baja o números de piso.';
      }
    }
    setFieldErrors(errors);
    const firstError = Object.keys(errors)[0];
    if (firstError) {
      setError('Revisa los campos marcados.');
      document.getElementById(`request-${firstError}`)?.focus();
      return;
    }
    if (selectedFunctionsError) {
      setError('Revisa los campos marcados.');
      document.getElementById('request-functions-ALMACEN')?.focus();
      return;
    }
    if (declarationError) {
      setError('Revisa la declaración del Anexo 2.');
      document.getElementById('request-risk-declaration')?.focus();
      return;
    }
    if (swornFile) {
      if (!swornFile.name.toLowerCase().endsWith('.pdf') || (swornFile.type && swornFile.type !== 'application/pdf')) {
        setSwornError('La declaración jurada debe ser un archivo PDF.');
        document.getElementById('request-sworn-declaration')?.focus();
        return;
      }
      if (swornFile.size > 10 * 1024 * 1024) {
        setSwornError('La declaración jurada en PDF no debe superar los 10 MB.');
        document.getElementById('request-sworn-declaration')?.focus();
        return;
      }
    }
    if (present && !swornFile && uploadedSwornDeclarations.length === 0) {
      setSwornError('Adjunta la Declaración Jurada (Anexo 4) en PDF antes de presentar la solicitud.');
      setError('Adjunta la Declaración Jurada (Anexo 4) en PDF.');
      document.getElementById('request-sworn-declaration')?.focus();
      return;
    }

    if (present && !activePayment) {
      setPaymentError('Registra el pago simulado vigente antes de presentar la solicitud.');
      setError('Registra el pago simulado vigente antes de presentar.');
      document.getElementById('request-payment-receipt')?.focus();
      return;
    }

    setAction(present ? 'present' : 'draft');
    let id = savedDraftId;
    let saved = false;
    try {
      const declarationToSave = present ? {
        ...riskDeclaration,
        criteria: Object.fromEntries(allCriteria.map(([code, appliesToSelectedFunction]) => [
          code,
          appliesToSelectedFunction ? riskDeclaration.criteria[code] : 'NO_CORRESPONDE',
        ])),
      } : riskDeclaration;
      const payload = { ...values, ...numericValues,
        procedureCode: (values.procedureCode || null) as ItseProcedureCode | null,
        applicantCondition: values.applicantCondition || null,
        applicationCase: values.applicationCase || null, establishmentFunctions,
        establishmentRiskDeclaration: declarationToSave };
      if (id) {
        await api.patch(`/itse/${id}/draft`, payload);
      } else {
        const response = await api.post<ItseRequest>('/itse/drafts', payload);
        id = response.data.id;
        setSavedDraftId(id);
      }
      saved = true;

      if (swornFile) {
        const formData = new FormData();
        formData.append('file', swornFile);
        const uploadResponse = await api.post<ItseDocument>(`/itse/${id}/sworn-declaration`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        setUploadedSwornDeclarations((current) => [uploadResponse.data, ...current]);
        setSwornFile(null);
        setSwornError('');
      }

      if (present) await api.post(`/itse/${id}/submit`);
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      const response = axios.isAxiosError<{ message?: string | string[]; errors?: FieldErrors & { establishmentFunctions?: string; establishmentRiskDeclaration?: string; swornDeclaration?: string; payment?: string } }>(err)
        ? err.response?.data
        : undefined;
      const message = response?.message;
      if (response?.errors) {
        if (response.errors.establishmentFunctions) setFunctionsError(response.errors.establishmentFunctions);
        if (response.errors.establishmentRiskDeclaration) setRiskDeclarationError(response.errors.establishmentRiskDeclaration);
        if (response.errors.swornDeclaration) {
          setSwornError(response.errors.swornDeclaration);
          document.getElementById('request-sworn-declaration')?.focus();
        }
        if (response.errors.payment) {
          setPaymentError(response.errors.payment);
          document.getElementById('request-payment-receipt')?.focus();
        }
        const firstField = Object.keys(response.errors).find((key): key is FieldName => key in fields);
        if (firstField) {
          setFieldErrors(response.errors);
          document.getElementById(`request-${firstField}`)?.focus();
        }
      }
      setError(Array.isArray(message) ? message.join(', ') : message || 'No se pudo completar la operación. Inténtalo nuevamente.');
      // Keep the saved ID and entered values so retrying does not create another draft.
      if (saved) await onSuccess();
    } finally {
      setAction(null);
    }
  };

  const field = (name: FieldName, label: string, type = 'text', placeholder?: string) => {
    const profileField = ['applicantName', 'applicantAddress', 'applicantDocumentType', 'applicantDocumentNumber', 'applicantEmail', 'applicantPhone', 'applicantPhoneCountry'].includes(name);
    const props = {
      id: `request-${name}`,
      name,
      value: fields[name],
      required: !optionalFields.includes(name),
      'aria-invalid': Boolean(fieldErrors[name]),
      'aria-describedby': fieldErrors[name] ? `request-${name}-error` : undefined,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => changeField(name, e.target.value),
      readOnly: profileField,
      disabled: (profileField && (name === 'applicantDocumentType' || name === 'applicantPhoneCountry')) || (name === 'procedureCode' && Boolean(activePayment)),
      style: { ...inputStyle, border: fieldErrors[name] ? '1px solid #dc2626' : inputStyle.border },
    };
    return (
      <div style={{ marginBottom: '1rem', flex: 1, minWidth: 0 }}>
        <label htmlFor={props.id} style={labelStyle}>{label} {props.required && <span aria-hidden="true" style={{ color: '#dc2626' }}>*</span>}</label>
        {name === 'procedureCode'
          ? <select {...props}>
              <option value="">Selecciona una opción</option>
              {procedureCodeOptions.map(({ value, label: optionLabel }) => <option key={value} value={value}>{optionLabel}</option>)}
            </select>
          : name === 'applicationCase'
          ? <select {...props}>
              <option value="">Selecciona una opción</option>
              {applicationCaseOptions.map(({ value, label: optionLabel }) => <option key={value} value={value}>{optionLabel}</option>)}
            </select>
          : name === 'applicantCondition'
          ? <select {...props}>
              <option value="">Selecciona una opción</option>
              <option value="PROPIETARIO">Propietario</option>
              <option value="REPRESENTANTE_LEGAL">Representante legal</option>
              <option value="CONDUCTOR_ADMINISTRADOR">Conductor / administrador</option>
            </select>
          : name === 'applicantPhoneCountry'
          ? <select {...props}>
              {!isSupportedCountry(fields.applicantPhoneCountry) && <option value={fields.applicantPhoneCountry}>Selecciona un país</option>}
              {phoneCountries.map(({ code, name: countryName, prefix }) => <option key={code} value={code}>{countryName} ({prefix})</option>)}
            </select>
          : name === 'applicantDocumentType'
          ? <select {...props}>
              <option value="">Selecciona una opción</option>
              <option value="DNI">DNI</option>
              <option value="CE">Carné de extranjería</option>
            </select>
          : name === 'description'
          ? <textarea {...props} placeholder={placeholder} style={{ ...props.style, minHeight: '90px', fontFamily: 'inherit' }} />
          : <input {...props} type={type}
              step={type === 'number' ? name === 'establishmentArea' ? 'any' : '1' : undefined}
              inputMode={name === 'establishmentArea' ? 'decimal' : name === 'establishmentRuc' || name === 'establishmentFloorCount' ? 'numeric' : undefined}
              placeholder={placeholder} />}
        {fieldErrors[name] && <p id={`request-${name}-error`} style={{ color: '#b91c1c', fontSize: '0.85rem', marginTop: '0.25rem' }}>{fieldErrors[name]}</p>}
        {name === 'applicationCase' && <p style={{ color: '#64748b', fontSize: '0.85rem' }}>
          {applicationCaseOptions.find((option) => option.value === fields.applicationCase)?.description}
        </p>}
      </div>
    );
  };

  return (
    <div style={overlayStyle}>
      <div className="card" role="dialog" aria-modal="true" aria-labelledby="request-form-title"
        style={{ width: '520px', maxWidth: 'calc(100vw - 2rem)', maxHeight: '90vh', overflowY: 'auto', background: '#fff' }}>
        <h3 id="request-form-title" style={{ marginBottom: '1rem' }}>{draft ? 'Editar solicitud ITSE' : 'Nueva solicitud ITSE'}</h3>
        {error && <p role="alert" style={{ color: '#b91c1c', fontSize: '0.85rem' }}>{error}</p>}
        <p style={{ color: '#64748b', fontSize: '0.85rem' }}>
          * Campos obligatorios para presentar. Puedes guardar un borrador incompleto.
          Al presentar comenzará el plazo de 9 días hábiles.
        </p>
        <form noValidate onSubmit={(e) => { e.preventDefault(); void save(true); }}>
          <fieldset disabled={loading} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <h4>Datos del procedimiento</h4>
            <label htmlFor="request-procedure-type" style={labelStyle}>Tipo de ITSE</label>
            <input id="request-procedure-type" value={itseProcedureLabel} readOnly style={{ ...inputStyle, background: '#f1f5f9', marginBottom: '1rem' }} />
            {field('procedureCode', 'Procedimiento y tasa referencial')}
            {activePayment && <p style={{ color: '#64748b', fontSize: '0.82rem', marginTop: '-0.6rem', marginBottom: '0.8rem' }}>Anula el pago registrado para cambiar el procedimiento.</p>}
            {field('applicationCase', 'Supuesto de aplicación')}
            <h4>Datos del solicitante</h4>
            <p style={{ color: '#64748b', fontSize: '0.85rem' }}>Tus datos personales provienen de tu cuenta. Puedes actualizarlos desde “Mi cuenta”.</p>
            {field('applicantCondition', 'Condición del solicitante')}
            {field('applicantName', 'Nombre completo')}
            {field('applicantAddress', 'Domicilio del solicitante', 'text', 'Dirección completa, incluido el distrito')}
            <p style={{ color: '#64748b', fontSize: '0.85rem' }}>El domicilio del solicitante puede estar fuera de San Miguel.</p>
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              {field('applicantDocumentType', 'Tipo de documento')}
              {field('applicantDocumentNumber', 'Número de documento')}
            </div>
            {field('applicantEmail', 'Correo electrónico', 'email')}
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              {field('applicantPhoneCountry', 'País del teléfono')}
              {field('applicantPhone', 'Número de teléfono', 'tel')}
            </div>
            <h4>Datos del establecimiento</h4>
            <fieldset id="request-establishmentFunctions" aria-invalid={Boolean(functionsError)}
              aria-describedby={functionsError ? 'request-functions-error' : undefined}
              style={{ border: functionsError ? '1px solid #dc2626' : '1px solid #cbd5e1', borderRadius: '6px', marginBottom: '1rem', padding: '0.75rem' }}>
              <legend style={labelStyle}>Función del establecimiento <span aria-hidden="true" style={{ color: '#dc2626' }}>*</span></legend>
              <p style={{ color: '#64748b', fontSize: '0.85rem' }}>Puedes elegir más de una.</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.5rem' }}>
                {establishmentFunctionOptions.map(({ value, label }) => <label key={value} htmlFor={`request-functions-${value}`}>
                  <input id={`request-functions-${value}`} type="checkbox" checked={establishmentFunctions.includes(value)}
                    onChange={(event) => {
                      setEstablishmentFunctions((current) => event.target.checked ? [...current, value] : current.filter((item) => item !== value));
                      if (!event.target.checked) {
                        const removedCodes: string[] = riskCriterionOptions.find((item) => item.function === value)?.criteria.map(([code]) => code) ?? [];
                        setRiskDeclaration((current) => ({ ...current, criteria: Object.fromEntries(Object.entries(current.criteria).filter(([code]) => !removedCodes.includes(code))) }));
                      }
                      setFunctionsError('');
                      setRiskDeclarationError('');
                    }} /> {label}
                </label>)}
              </div>
              {functionsError && <p id="request-functions-error" style={{ color: '#b91c1c', fontSize: '0.85rem' }}>{functionsError}</p>}
            </fieldset>
            <fieldset id="request-risk-declaration" style={{ border: riskDeclarationError ? '1px solid #dc2626' : '1px solid #cbd5e1', borderRadius: '6px', marginBottom: '1rem', padding: '0.75rem' }}>
              <legend style={labelStyle}>Características declaradas del establecimiento (Anexo 2)</legend>
              <p style={{ color: '#64748b', fontSize: '0.85rem' }}>Órgano ejecutante: Municipalidad Distrital de San Miguel.</p>
              <p style={{ color: '#64748b', fontSize: '0.85rem' }}>Para cada característica de las funciones elegidas, indica si aplica o no corresponde. Las funciones no seleccionadas se declaran automáticamente como “No corresponde”. Esto no calcula el nivel de riesgo.</p>
              {riskCriterionOptions.filter(({ function: functionValue }) => establishmentFunctions.includes(functionValue)).map(({ function: functionValue, label, criteria }) => (
                <details key={functionValue} style={{ margin: '0.5rem 0' }}>
                  <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{label}</summary>
                  {criteria.map(([code, criterionLabel]) => (
                    <div key={code} style={{ borderTop: '1px solid #e2e8f0', padding: '0.65rem 0' }}>
                      <p style={{ margin: '0 0 0.35rem' }}><strong>{code}</strong> {criterionLabel}</p>
                      {(['APLICA', 'NO_CORRESPONDE'] as const).map((answer) => (
                        <label key={answer} style={{ marginRight: '1rem' }}>
                          <input type="radio" name={`request-risk-${code}`} checked={riskDeclaration.criteria[code] === answer}
                            onChange={() => {
                              setRiskDeclaration((current) => ({ ...current, criteria: { ...current.criteria, [code]: answer } }));
                              setRiskDeclarationError('');
                            }} /> {answer === 'APLICA' ? 'Aplica' : 'No corresponde'}
                        </label>
                      ))}
                    </div>
                  ))}
                </details>
              ))}
              <div style={{ borderTop: '1px solid #cbd5e1', paddingTop: '0.75rem' }}>
                <strong>Factores adicionales para todas las funciones</strong>
                {([
                  ['glpOrFuel', 'Tanque de GLP en cantidad superior a 0.45 m³ y/o combustible líquido en cantidad superior a 1 m³.'],
                  ['boiler', 'El establecimiento usa caldero.'],
                ] as const).map(([name, label]) => (
                  <div key={name} style={{ marginTop: '0.5rem' }}>
                    <p style={{ margin: '0 0 0.25rem' }}>{label}</p>
                    {([true, false] as const).map((answer) => <label key={String(answer)} style={{ marginRight: '1rem' }}>
                      <input type="radio" name={`request-risk-factor-${name}`} checked={riskDeclaration.additionalFactors[name] === answer}
                        onChange={() => {
                          setRiskDeclaration((current) => ({ ...current, additionalFactors: { ...current.additionalFactors, [name]: answer } }));
                          setRiskDeclarationError('');
                        }} /> {answer ? 'Sí' : 'No'}
                    </label>)}
                  </div>
                ))}
              </div>
              <label style={{ display: 'block', marginTop: '1rem' }}>
                <input type="checkbox" checked={riskDeclaration.declarationAccepted}
                  onChange={(event) => {
                    setRiskDeclaration((current) => ({ ...current, declarationAccepted: event.target.checked }));
                    setRiskDeclarationError('');
                  }} /> Confirmo que la información declarada es correcta.
              </label>
              {riskDeclarationError && <p role="alert" style={{ color: '#b91c1c', fontSize: '0.85rem' }}>{riskDeclarationError}</p>}
            </fieldset>
            {field('establishmentBusinessName', 'Razón social o nombre del titular')}
            {field('title', 'Nombre comercial', 'text', 'Ej: Local Comercial A-102')}
            {field('establishmentRuc', 'RUC (si corresponde)', 'text', '11 dígitos')}
            {field('establishmentActivity', 'Giro o actividades', 'text', 'Ej: Venta de abarrotes')}
            {field('establishmentOpeningHours', 'Horario de atención', 'text', 'Ej: Lunes a sábado, 08:00 a 20:00')}
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              {field('establishmentArea', 'Área ocupada total (m²)', 'number', 'Ej: 85.5')}
              {field('establishmentFloorCount', 'Número de pisos de la edificación', 'number', 'Ej: 3')}
            </div>
            {field('establishmentOperatingFloors', 'Pisos o niveles donde funciona', 'text', 'Ej: Sótano, semisótano, planta baja, 1, 2')}
            {field('establishmentAddress', 'Dirección')}
            {field('establishmentReference', 'Referencia de dirección (opcional)', 'text', 'Ej: Frente al parque, puerta azul')}
            {field('establishmentLocality', 'Localidad (opcional)', 'text', 'Ej: Urbanización Maranga')}
            <div style={{ marginBottom: '1rem' }}>
              <h4>Ubicación del establecimiento</h4>
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                {[
                  ['department', 'Departamento', 'Lima'],
                  ['province', 'Provincia', 'Lima'],
                  ['district', 'Distrito', 'San Miguel'],
                ].map(([id, label, value]) => (
                  <div key={id} style={{ flex: 1, minWidth: '120px' }}>
                    <label htmlFor={`request-location-${id}`} style={labelStyle}>{label}</label>
                    <input id={`request-location-${id}`} value={value} readOnly
                      aria-describedby="request-location-note"
                      style={{ ...inputStyle, background: '#f1f5f9', color: '#475569' }} />
                  </div>
                ))}
              </div>
              <p id="request-location-note" style={{ color: '#64748b', fontSize: '0.85rem', marginTop: '0.5rem' }}>
                Por ahora, solo atendemos establecimientos de San Miguel.
              </p>
              {fields.establishmentDistrict !== 'San Miguel' && <div>
                <p>Este borrador indica: {fields.establishmentDistrict || 'distrito sin completar'}. Confirma la ubicación antes de presentar.</p>
                <button id="request-establishmentDistrict" type="button" style={btnSecondaryStyle}
                  aria-invalid={Boolean(fieldErrors.establishmentDistrict)}
                  aria-describedby={fieldErrors.establishmentDistrict ? 'request-establishmentDistrict-error' : undefined}
                  onClick={() => changeField('establishmentDistrict', 'San Miguel')}>Confirmar San Miguel</button>
                {fieldErrors.establishmentDistrict && <p id="request-establishmentDistrict-error" role="alert" style={{ color: '#b91c1c' }}>{fieldErrors.establishmentDistrict}</p>}
              </div>}
            </div>
            {field('description', 'Detalle u observaciones adicionales (opcional)', 'text', 'Información adicional relevante para la revisión')}
            <div style={{ marginBottom: '1.5rem', padding: '0.9rem', border: '1px solid #e2e8f0', borderRadius: '8px', background: '#f8fafc' }}>
              <h4 style={{ marginBottom: '0.4rem' }}>Declaración Jurada de Cumplimiento de Condiciones de Seguridad (Anexo 4)</h4>
              <p style={{ color: '#475569', fontSize: '0.85rem', marginBottom: '0.75rem' }}>
                Descarga el formato oficial, complétalo, fírmalo y adjúntalo en PDF (máximo 10 MB). Es obligatorio para presentar la solicitud.
              </p>
              <div style={{ marginBottom: '0.75rem' }}>
                <button type="button" onClick={() => void downloadAnnex4()} disabled={downloadingFormat} style={btnSecondaryStyle}>
                  {downloadingFormat ? 'Descargando formato...' : 'Descargar formato oficial (Anexo 4 · PDF)'}
                </button>
              </div>
              {uploadedSwornDeclarations.length > 0 && (
                <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 0.75rem' }}>
                  {uploadedSwornDeclarations.map((doc) => (
                    <li key={doc.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', padding: '0.4rem 0', fontSize: '0.85rem' }}>
                      <span>Adjunta: <strong>{doc.originalName}</strong> ({(doc.size / 1024).toFixed(1)} KB)</span>
                      <button type="button" disabled={downloadingDocId !== null} onClick={() => void downloadExistingDocument(doc.id, doc.originalName)} style={btnSecondaryStyle}>
                        {downloadingDocId === doc.id ? 'Descargando...' : 'Descargar'}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <label htmlFor="request-sworn-declaration" style={labelStyle}>
                Adjuntar Declaración Jurada firmada (PDF) <span aria-hidden="true" style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                id="request-sworn-declaration"
                type="file"
                accept=".pdf,application/pdf"
                onChange={(event) => {
                  setSwornFile(event.target.files?.[0] ?? null);
                  setSwornError('');
                }}
                style={inputStyle}
              />
              {swornFile && <p style={{ fontSize: '0.8rem', color: '#0f766e', marginTop: '0.35rem' }}>Archivo seleccionado: {swornFile.name}</p>}
              {swornError && <p role="alert" style={{ color: '#b91c1c', fontSize: '0.85rem', marginTop: '0.4rem' }}>{swornError}</p>}
              <p style={{ color: '#64748b', fontSize: '0.78rem', marginTop: '0.5rem' }}>{ACADEMIC_WATERMARK}</p>
            </div>
            <div style={{ marginBottom: '1.5rem', padding: '0.9rem', border: '1px solid #e2e8f0', borderRadius: '8px', background: '#f8fafc' }}>
              <h4 style={{ marginBottom: '0.4rem' }}>Pago simulado por derecho de trámite</h4>
              <p style={{ color: '#0f766e', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.6rem' }}>
                {SIMULATED_PAYMENT_NOTICE}
              </p>
              {activePayment ? (
                <div style={{ fontSize: '0.88rem' }}>
                  <p style={{ marginBottom: '0.35rem' }}>
                    <strong>Pago registrado:</strong> Comprobante <strong>{activePayment.receiptNumber}</strong> · Tasa S/ {activePayment.amount.toFixed(2)} · Fecha {new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(activePayment.paymentDate))}
                  </p>
                  {annullingPaymentId === activePayment.id ? (
                    <div style={{ marginTop: '0.6rem' }}>
                      <label htmlFor="request-payment-annul-reason" style={labelStyle}>Motivo de anulación</label>
                      <input
                        id="request-payment-annul-reason"
                        value={annulReason}
                        onChange={(event) => setAnnulReason(event.target.value)}
                        placeholder="Ej: Corrección del número de comprobante o procedimiento"
                        style={inputStyle}
                      />
                      <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                        <button type="button" onClick={() => { setAnnullingPaymentId(null); setAnnulReason(''); setPaymentError(''); }} style={btnSecondaryStyle}>
                          Cancelar
                        </button>
                        <button type="button" onClick={() => void confirmAnnulPayment(activePayment.id)} style={{ ...btnSecondaryStyle, background: '#fee2e2', color: '#991b1b' }}>
                          Confirmar anulación
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" onClick={() => { setAnnullingPaymentId(activePayment.id); setPaymentError(''); }} style={{ ...btnSecondaryStyle, marginTop: '0.4rem' }}>
                      Anular pago
                    </button>
                  )}
                </div>
              ) : (
                <div>
                  <p style={{ fontSize: '0.85rem', color: '#475569', marginBottom: '0.65rem' }}>
                    {selectedFee
                      ? `Importe calculado por el sistema (${selectedFee.displayCode}): S/ ${selectedFee.amount.toFixed(2)}`
                      : 'Selecciona el procedimiento arriba para ver la tasa aplicable.'}
                  </p>
                  <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.65rem' }}>
                    <div style={{ flex: 1, minWidth: '180px' }}>
                      <label htmlFor="request-payment-receipt" style={labelStyle}>Número de recibo / operación</label>
                      <input
                        id="request-payment-receipt"
                        value={paymentReceipt}
                        onChange={(event) => { setPaymentReceipt(event.target.value); setPaymentError(''); }}
                        placeholder="REC-2026-0001"
                        style={inputStyle}
                      />
                    </div>
                    <div style={{ width: '165px' }}>
                      <label htmlFor="request-payment-date" style={labelStyle}>Fecha de pago</label>
                      <input
                        id="request-payment-date"
                        type="date"
                        value={paymentDate}
                        onChange={(event) => setPaymentDate(event.target.value)}
                        style={inputStyle}
                      />
                    </div>
                  </div>
                  <button type="button" onClick={() => void registerSimulatedPayment()} disabled={paymentLoading} style={btnSecondaryStyle}>
                    {paymentLoading ? 'Registrando pago...' : 'Registrar pago simulado'}
                  </button>
                </div>
              )}
              {paymentError && <p role="alert" style={{ color: '#b91c1c', fontSize: '0.85rem', marginTop: '0.5rem' }}>{paymentError}</p>}
              {annulledPayments.length > 0 && (
                <div style={{ marginTop: '0.75rem', borderTop: '1px solid #cbd5e1', paddingTop: '0.5rem', fontSize: '0.82rem', color: '#475569' }}>
                  <strong>Pagos anulados ({annulledPayments.length}):</strong>
                  <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.1rem' }}>
                    {annulledPayments.map((item) => (
                      <li key={item.id}>
                        {item.receiptNumber} · S/ {item.amount.toFixed(2)} — Anulado: {item.annulmentReason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button type="button" onClick={onClose} style={btnSecondaryStyle}>Cancelar</button>
              <button type="button" onClick={() => void save(false)} style={btnSecondaryStyle}>
                {action === 'draft' ? 'Guardando...' : 'Guardar borrador'}
              </button>
              <button type="submit" className="btn-primary">{action === 'present' ? 'Presentando...' : 'Presentar solicitud'}</button>
            </div>
          </fieldset>
        </form>
      </div>
    </div>
  );
};

const overlayStyle: React.CSSProperties = {
  position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
  backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
};
const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.85rem', color: '#475569', marginBottom: '0.4rem' };
const inputStyle: React.CSSProperties = { width: '100%', padding: '0.6rem', borderRadius: '6px', border: '1px solid #cbd5e1' };
const btnSecondaryStyle: React.CSSProperties = { padding: '0.6rem 1rem', background: '#f1f5f9', border: 'none', borderRadius: '4px', cursor: 'pointer' };
