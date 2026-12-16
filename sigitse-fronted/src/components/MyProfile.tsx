import React, { useState } from 'react';
import { getCountries, getCountryCallingCode, isSupportedCountry, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';
import api from '../api/axios';
import type { ApplicantProfile } from '../types';
import { errorMessage } from '../api/error-message';

const names = new Intl.DisplayNames(['es'], { type: 'region' });
const countries = getCountries()
  .map((code) => ({ code, label: `${names.of(code) ?? code} (+${getCountryCallingCode(code)})` }))
  .sort((a, b) => a.code === 'PE' ? -1 : b.code === 'PE' ? 1 : a.label.localeCompare(b.label, 'es'));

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
  const [saving, setSaving] = useState(false);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    const parsedPhone = isSupportedCountry(phoneCountry)
      ? parsePhoneNumberFromString(phone.replace(/[\s()-]/g, ''), { defaultCountry: phoneCountry, extract: false })
      : undefined;
    if (!parsedPhone?.isValid() || parsedPhone.country !== phoneCountry || parsedPhone.ext) {
      setError('Ingresa un teléfono válido para el país seleccionado.');
      return;
    }
    setSaving(true);
    try {
      const response = await api.patch<ApplicantProfile>('/users/me', {
        name, documentType, documentNumber, address, phoneCountry, phone: parsedPhone.number,
      });
      onSaved(response.data);
    } catch (requestError) {
      setError(errorMessage(requestError, 'No se pudo guardar el perfil.'));
    } finally {
      setSaving(false);
    }
  };

  return <section className="card" style={{ maxWidth: '680px' }}>
    <h2>Mi cuenta</h2>
    <p style={{ color: '#64748b' }}>Mantén actualizados tus datos personales. Si eres administrado, se usarán en tus nuevas solicitudes.</p>
    {error && <p role="alert" style={{ color: '#b91c1c' }}>{error}</p>}
    <form onSubmit={save}>
      <label style={labelStyle}>Nombre completo<input value={name} onChange={(event) => setName(event.target.value)} required style={inputStyle} /></label>
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <label style={{ ...labelStyle, flex: 1 }}>Tipo de documento<select value={documentType} onChange={(event) => setDocumentType(event.target.value as 'DNI' | 'CE')} style={inputStyle}><option value="DNI">DNI</option><option value="CE">Carné de extranjería</option></select></label>
        <label style={{ ...labelStyle, flex: 1 }}>Número de documento<input value={documentNumber} onChange={(event) => setDocumentNumber(event.target.value)} required style={inputStyle} /></label>
      </div>
      <label style={labelStyle}>Domicilio<input value={address} onChange={(event) => setAddress(event.target.value)} required style={inputStyle} /></label>
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <label style={{ ...labelStyle, flex: 1 }}>País del teléfono<select value={phoneCountry} onChange={(event) => setPhoneCountry(event.target.value)} style={inputStyle}>{countries.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}</select></label>
        <label style={{ ...labelStyle, flex: 1 }}>Teléfono<input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} required style={inputStyle} /></label>
      </div>
      <label style={labelStyle}>Correo electrónico<input value={profile?.email ?? ''} readOnly style={{ ...inputStyle, background: '#f1f5f9' }} /></label>
      <button className="btn-primary" type="submit" disabled={saving}>{saving ? 'Guardando...' : 'Guardar perfil'}</button>
    </form>
  </section>;
};

const labelStyle: React.CSSProperties = { display: 'block', marginBottom: '1rem', color: '#475569', fontSize: '0.9rem' };
const inputStyle: React.CSSProperties = { display: 'block', width: '100%', marginTop: '0.35rem', padding: '0.6rem', border: '1px solid #cbd5e1', borderRadius: '6px' };
