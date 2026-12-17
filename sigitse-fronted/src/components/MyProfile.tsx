import React, { useState } from 'react';
import {
  getCountries,
  getCountryCallingCode,
  isSupportedCountry,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js/max';
import api from '../api/axios';
import type { ApplicantProfile } from '../types';
import { errorMessage } from '../api/error-message';
import { AlertCircleIcon } from './ui/Icons';

const names = new Intl.DisplayNames(['es'], { type: 'region' });
const countries = getCountries()
  .map((code) => ({ code, label: `${names.of(code) ?? code} (+${getCountryCallingCode(code)})` }))
  .sort((a, b) => (a.code === 'PE' ? -1 : b.code === 'PE' ? 1 : a.label.localeCompare(b.label, 'es')));

interface Props {
  profile: ApplicantProfile | null;
  onSaved: (profile: ApplicantProfile) => void;
}

export const MyProfile: React.FC<Props> = ({ profile, onSaved }) => {
  const storedPhone = profile?.phone ?? '';
  const country = profile?.phoneCountry || 'PE';
  const parsed = parsePhoneNumberFromString(storedPhone, { defaultCountry: country as CountryCode, extract: false });
  const [name, setName] = useState(profile?.name ?? '');
  const [documentType, setDocumentType] = useState(profile?.documentType ?? 'DNI');
  const [documentNumber, setDocumentNumber] = useState(profile?.documentNumber ?? '');
  const [address, setAddress] = useState(profile?.address ?? '');
  const [phoneCountry, setPhoneCountry] = useState(country);
  const [phone, setPhone] = useState(parsed?.nationalNumber ?? storedPhone.replace(/^\+\d{1,3}/, ''));
  const [error, setError] = useState('');
  const [phoneInvalid, setPhoneInvalid] = useState(false);
  const [saving, setSaving] = useState(false);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setPhoneInvalid(false);

    const parsedPhone = isSupportedCountry(phoneCountry)
      ? parsePhoneNumberFromString(phone.replace(/[\s()-]/g, ''), { defaultCountry: phoneCountry, extract: false })
      : undefined;
    if (!parsedPhone?.isValid() || parsedPhone.country !== phoneCountry || parsedPhone.ext) {
      setPhoneInvalid(true);
      setError('Ingresa un teléfono válido para el país seleccionado.');
      return;
    }

    setSaving(true);
    try {
      const response = await api.patch<ApplicantProfile>('/users/me', {
        name,
        documentType,
        documentNumber,
        address,
        phoneCountry,
        phone: parsedPhone.number,
      });
      onSaved(response.data);
    } catch (requestError) {
      setError(errorMessage(requestError, 'No se pudo guardar el perfil.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="ds-panel" style={{ maxWidth: '680px' }} aria-labelledby="profile-panel-title">
      <div className="ds-panel-header">
        <h2 id="profile-panel-title" className="ds-panel-title">
          Datos de contacto e identificación
        </h2>
        <p className="ds-panel-subtitle">
          Mantén actualizados tus datos personales. Si eres administrado, se prellenarán en tus nuevas solicitudes.
        </p>
      </div>

      <div className="ds-panel-body">
        {error && (
          <div className="ds-banner ds-banner-danger" role="alert">
            <AlertCircleIcon size={16} className="ds-banner-icon" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={save}>
          <div className="ds-field">
            <label htmlFor="profile-name" className="ds-label">
              Nombre completo <span className="ds-required" aria-hidden="true">*</span>
            </label>
            <input
              id="profile-name"
              className="ds-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </div>

          <div className="ds-field-grid">
            <div className="ds-field">
              <label htmlFor="profile-document-type" className="ds-label">
                Tipo de documento <span className="ds-required" aria-hidden="true">*</span>
              </label>
              <select
                id="profile-document-type"
                className="ds-select"
                value={documentType}
                onChange={(event) => setDocumentType(event.target.value as 'DNI' | 'CE')}
              >
                <option value="DNI">DNI</option>
                <option value="CE">Carné de extranjería</option>
              </select>
            </div>

            <div className="ds-field">
              <label htmlFor="profile-document-number" className="ds-label">
                Número de documento <span className="ds-required" aria-hidden="true">*</span>
              </label>
              <input
                id="profile-document-number"
                className="ds-input"
                value={documentNumber}
                onChange={(event) => setDocumentNumber(event.target.value)}
                required
              />
            </div>
          </div>

          <div className="ds-field">
            <label htmlFor="profile-address" className="ds-label">
              Domicilio <span className="ds-required" aria-hidden="true">*</span>
            </label>
            <input
              id="profile-address"
              className="ds-input"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              required
            />
          </div>

          <div className="ds-field-grid">
            <div className="ds-field">
              <label htmlFor="profile-phone-country" className="ds-label">
                País del teléfono <span className="ds-required" aria-hidden="true">*</span>
              </label>
              <select
                id="profile-phone-country"
                className="ds-select"
                value={phoneCountry}
                onChange={(event) => {
                  setPhoneCountry(event.target.value);
                  setPhoneInvalid(false);
                }}
              >
                {countries.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="ds-field">
              <label htmlFor="profile-phone" className="ds-label">
                Teléfono <span className="ds-required" aria-hidden="true">*</span>
              </label>
              <input
                id="profile-phone"
                className="ds-input"
                type="tel"
                value={phone}
                onChange={(event) => {
                  setPhone(event.target.value);
                  setPhoneInvalid(false);
                }}
                aria-invalid={phoneInvalid}
                required
              />
            </div>
          </div>

          <div className="ds-field">
            <label htmlFor="profile-email" className="ds-label">
              Correo electrónico
            </label>
            <input id="profile-email" className="ds-input" value={profile?.email ?? ''} readOnly />
            <span className="ds-helper">El correo de inicio de sesión es administrado por el sistema.</span>
          </div>

          <button
            className="ds-btn ds-btn-md ds-btn-primary"
            type="submit"
            disabled={saving}
            aria-busy={saving}
          >
            {saving ? 'Guardando...' : 'Guardar perfil'}
          </button>
        </form>
      </div>
    </section>
  );
};
