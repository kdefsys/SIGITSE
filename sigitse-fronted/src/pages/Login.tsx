import React, { useState } from 'react';
import { isAxiosError } from 'axios';
import {
  getCountries,
  getCountryCallingCode,
  isSupportedCountry,
  parsePhoneNumberFromString,
} from 'libphonenumber-js/max';
import { useAuth } from '../context/auth-context';
import { ACADEMIC_PRIVACY_NOTICE, ACADEMIC_WATERMARK } from '../academic-notice';
import api from '../api/axios';
import { AlertCircleIcon, ChevronLeftIcon, ShieldIcon } from '../components/ui/Icons';
import type { AuthResponse } from '../types';

type AuthMode = 'home' | 'login' | 'register';

const regionNames = new Intl.DisplayNames(['es'], { type: 'region' });
const phoneCountries = getCountries()
  .map((code) => ({ code, label: `${regionNames.of(code) ?? code} (+${getCountryCallingCode(code)})` }))
  .sort((a, b) => (a.code === 'PE' ? -1 : b.code === 'PE' ? 1 : a.label.localeCompare(b.label, 'es')));

const PROCESS_STAGES = [
  {
    code: '01',
    title: 'Registro y Anexo 2',
    description: 'Completa los datos del solicitante, establecimiento y funciones económicas.',
  },
  {
    code: '02',
    title: 'Clasificación de riesgo',
    description: 'La municipalidad evalúa el Anexo 3 y determina la tasa aplicable.',
  },
  {
    code: '03',
    title: 'Pago y Anexo 4',
    description: 'Para riesgo Bajo o Medio, adjunta el Anexo 4 y registra el pago.',
  },
  {
    code: '04',
    title: 'Inspección y dictamen',
    description: 'Un inspector verifica seguridad y el funcionario emite la resolución.',
  },
] as const;

const getErrorMessage = (error: unknown) => {
  if (isAxiosError<{ message?: string | string[] }>(error)) {
    const message = error.response?.data?.message;
    if (Array.isArray(message)) return message.join('. ');
    if (message) return message;
  }

  return 'No se pudo completar la solicitud. Verifica tu conexión e inténtalo nuevamente.';
};

export const Login: React.FC = () => {
  const [mode, setMode] = useState<AuthMode>('home');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [documentType, setDocumentType] = useState<'DNI' | 'CE'>('DNI');
  const [documentNumber, setDocumentNumber] = useState('');
  const [address, setAddress] = useState('');
  const [phoneCountry, setPhoneCountry] = useState('PE');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [passwordMismatch, setPasswordMismatch] = useState(false);
  const [phoneInvalid, setPhoneInvalid] = useState(false);
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();

  const changeMode = (nextMode: AuthMode) => {
    setError('');
    setPasswordMismatch(false);
    setPhoneInvalid(false);
    setMode(nextMode);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setPasswordMismatch(false);
    setPhoneInvalid(false);

    if (mode === 'register' && password !== confirmPassword) {
      setPasswordMismatch(true);
      setError('Las contraseñas no coinciden.');
      return;
    }

    const parsedPhone =
      mode === 'register' && isSupportedCountry(phoneCountry)
        ? parsePhoneNumberFromString(phone.replace(/[\s()-]/g, ''), { defaultCountry: phoneCountry, extract: false })
        : undefined;

    if (mode === 'register' && (!parsedPhone?.isValid() || parsedPhone.country !== phoneCountry || parsedPhone.ext)) {
      setPhoneInvalid(true);
      setError('Ingresa un teléfono válido para el país seleccionado.');
      return;
    }

    setLoading(true);
    try {
      const response =
        mode === 'register'
          ? await api.post<AuthResponse>('/auth/register', {
              name,
              email,
              password,
              documentType,
              documentNumber,
              address,
              phoneCountry,
              phone: parsedPhone?.number,
            })
          : await api.post<AuthResponse>('/auth/login', { email, password });

      login(response.data.token.access_token, response.data.user);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  };

  const isRegister = mode === 'register';

  return (
    <div className="ds-portal-page">
      <header className="ds-shell-header">
        <div className="ds-shell-inner">
          <div className="ds-shell-left">
            <button
              className="ds-shell-brand"
              type="button"
              onClick={() => changeMode('home')}
              aria-label="SIGITSE - Ir al inicio"
            >
              <ShieldIcon size={18} className="ds-shell-brand-icon" />
              <span>SIGITSE</span>
            </button>
            <span className="ds-shell-divider" aria-hidden="true" />
            <span className="ds-shell-context">Municipalidad Distrital de San Miguel</span>
          </div>

          <div className="ds-shell-meta">
            {mode === 'home' ? (
              <div className="ds-shell-actions">
                <button
                  id="header-login-btn"
                  type="button"
                  className="ds-shell-btn"
                  onClick={() => changeMode('login')}
                >
                  Iniciar sesión
                </button>
                <button
                  id="header-register-btn"
                  type="button"
                  className="ds-shell-btn-primary ds-shell-btn-secondary-hide"
                  onClick={() => changeMode('register')}
                >
                  Crear cuenta
                </button>
              </div>
            ) : (
              <span className="ds-shell-tag">Entorno académico</span>
            )}
          </div>
        </div>
      </header>

      <main className="ds-portal-body">
        {mode === 'home' ? (
          <>
            <section className="ds-landing-hero" aria-labelledby="portal-heading">
              <div className="ds-landing-hero-inner">
                <h1 id="portal-heading" className="ds-portal-heading">
                  Inspección Técnica de Seguridad en Edificaciones (ITSE)
                </h1>
                <p className="ds-portal-lead">
                  Plataforma municipal en línea para registrar y hacer seguimiento a solicitudes ITSE en el distrito de
                  San Miguel, conforme al D.S. N.° 002-2018-PCM y al Manual R.J. N.° 016-2018-CENEPRED/J.
                </p>
                <div className="ds-landing-actions">
                  <button
                    id="hero-login-btn"
                    type="button"
                    className="ds-btn ds-btn-lg ds-btn-primary"
                    onClick={() => changeMode('login')}
                  >
                    Iniciar sesión
                  </button>
                  <button
                    id="hero-register-btn"
                    type="button"
                    className="ds-btn ds-btn-lg ds-btn-secondary"
                    onClick={() => changeMode('register')}
                  >
                    Crear cuenta
                  </button>
                </div>
              </div>
            </section>

            <section className="ds-landing-content" aria-labelledby="stages-heading">
              <h2 id="stages-heading" className="ds-portal-section-title">
                Etapas del trámite
              </h2>
              <ol className="ds-steps-band">
                {PROCESS_STAGES.map((stage) => (
                  <li key={stage.code} className="ds-steps-band-item">
                    <span className="ds-structured-num">{stage.code}</span>
                    <span className="ds-structured-title">{stage.title}</span>
                    <p className="ds-structured-desc">{stage.description}</p>
                  </li>
                ))}
              </ol>

              <dl className="ds-meta-list" aria-label="Referencia del procedimiento">
                <div className="ds-meta-item">
                  <dt>Jurisdicción</dt>
                  <dd>Distrito de San Miguel, Lima</dd>
                </div>
                <div className="ds-meta-item">
                  <dt>Base legal</dt>
                  <dd>D.S. N.° 002-2018-PCM · R.J. N.° 016-2018-CENEPRED/J</dd>
                </div>
                <div className="ds-meta-item">
                  <dt>Requisitos para iniciar</dt>
                  <dd>DNI o Carné de Extranjería vigente y datos del establecimiento</dd>
                </div>
              </dl>
            </section>
          </>
        ) : (
          <div className={`ds-auth-stage ${isRegister ? 'ds-auth-stage-wide' : ''}`}>
            <button
              id="auth-back-home"
              type="button"
              className="ds-back-btn"
              onClick={() => changeMode('home')}
            >
              <ChevronLeftIcon size={15} />
              <span>Volver al inicio</span>
            </button>

            <section className="ds-panel" aria-labelledby="auth-panel-title">
              <div className="ds-panel-header">
                <h1 id="auth-panel-title" className="ds-panel-title">
                  {isRegister ? 'Crear cuenta de administrado' : 'Iniciar sesión'}
                </h1>
                <p className="ds-panel-subtitle">
                  {isRegister
                    ? 'Completa tus datos de identificación para iniciar solicitudes ITSE.'
                    : 'Ingresa con tu correo electrónico y contraseña institucional o ciudadana.'}
                </p>
              </div>

              <div className="ds-panel-body">
                {error && (
                  <div className="ds-banner ds-banner-danger" role="alert">
                    <AlertCircleIcon size={16} className="ds-banner-icon" />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit}>
                  {isRegister && (
                    <>
                      <div className="ds-field">
                        <label htmlFor="register-name" className="ds-label">
                          Nombre completo <span className="ds-required" aria-hidden="true">*</span>
                        </label>
                        <input
                          id="register-name"
                          className="ds-input"
                          type="text"
                          value={name}
                          onChange={(event) => setName(event.target.value)}
                          autoComplete="name"
                          required
                          placeholder="Nombres y apellidos"
                        />
                      </div>

                      <div className="ds-field-grid">
                        <div className="ds-field">
                          <label htmlFor="register-document-type" className="ds-label">
                            Tipo de documento <span className="ds-required" aria-hidden="true">*</span>
                          </label>
                          <select
                            id="register-document-type"
                            className="ds-select"
                            value={documentType}
                            onChange={(event) => setDocumentType(event.target.value as 'DNI' | 'CE')}
                          >
                            <option value="DNI">DNI</option>
                            <option value="CE">Carné de extranjería</option>
                          </select>
                        </div>

                        <div className="ds-field">
                          <label htmlFor="register-document-number" className="ds-label">
                            N.° de documento <span className="ds-required" aria-hidden="true">*</span>
                          </label>
                          <input
                            id="register-document-number"
                            className="ds-input"
                            value={documentNumber}
                            onChange={(event) => setDocumentNumber(event.target.value)}
                            required
                            placeholder={documentType === 'DNI' ? '8 dígitos' : 'Número de CE'}
                          />
                        </div>
                      </div>

                      <div className="ds-field">
                        <label htmlFor="register-address" className="ds-label">
                          Domicilio <span className="ds-required" aria-hidden="true">*</span>
                        </label>
                        <input
                          id="register-address"
                          className="ds-input"
                          value={address}
                          onChange={(event) => setAddress(event.target.value)}
                          required
                          placeholder="Av. / Jr. / Calle y número"
                        />
                      </div>

                      <div className="ds-field-grid">
                        <div className="ds-field">
                          <label htmlFor="register-phone-country" className="ds-label">
                            País del teléfono <span className="ds-required" aria-hidden="true">*</span>
                          </label>
                          <select
                            id="register-phone-country"
                            className="ds-select"
                            value={phoneCountry}
                            onChange={(event) => {
                              setPhoneCountry(event.target.value);
                              setPhoneInvalid(false);
                            }}
                          >
                            {phoneCountries.map((country) => (
                              <option key={country.code} value={country.code}>
                                {country.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="ds-field">
                          <label htmlFor="register-phone" className="ds-label">
                            Teléfono <span className="ds-required" aria-hidden="true">*</span>
                          </label>
                          <input
                            id="register-phone"
                            className="ds-input"
                            type="tel"
                            value={phone}
                            onChange={(event) => {
                              setPhone(event.target.value);
                              setPhoneInvalid(false);
                            }}
                            aria-invalid={phoneInvalid}
                            required
                            placeholder="Número sin código de país"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  <div className="ds-field">
                    <label htmlFor="auth-email" className="ds-label">
                      Correo electrónico <span className="ds-required" aria-hidden="true">*</span>
                    </label>
                    <input
                      id="auth-email"
                      className="ds-input"
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      autoComplete="email"
                      required
                      placeholder="usuario@correo.com"
                    />
                  </div>

                  {isRegister ? (
                    <>
                      <div className="ds-field-grid">
                        <div className="ds-field">
                          <label htmlFor="auth-password" className="ds-label">
                            Contraseña <span className="ds-required" aria-hidden="true">*</span>
                          </label>
                          <input
                            id="auth-password"
                            className="ds-input"
                            type="password"
                            value={password}
                            onChange={(event) => {
                              setPassword(event.target.value);
                              setPasswordMismatch(false);
                            }}
                            autoComplete="new-password"
                            minLength={12}
                            maxLength={72}
                            required
                            placeholder="Mínimo 12 caracteres"
                          />
                        </div>

                        <div className="ds-field">
                          <label htmlFor="confirm-password" className="ds-label">
                            Confirmar contraseña <span className="ds-required" aria-hidden="true">*</span>
                          </label>
                          <input
                            id="confirm-password"
                            className="ds-input"
                            type="password"
                            value={confirmPassword}
                            onChange={(event) => {
                              setConfirmPassword(event.target.value);
                              setPasswordMismatch(false);
                            }}
                            autoComplete="new-password"
                            minLength={12}
                            maxLength={72}
                            aria-invalid={passwordMismatch}
                            required
                            placeholder="Repite tu contraseña"
                          />
                        </div>
                      </div>

                      <div className="ds-banner ds-banner-info">
                        <span>{ACADEMIC_PRIVACY_NOTICE}</span>
                      </div>
                    </>
                  ) : (
                    <div className="ds-field">
                      <label htmlFor="auth-password" className="ds-label">
                        Contraseña <span className="ds-required" aria-hidden="true">*</span>
                      </label>
                      <input
                        id="auth-password"
                        className="ds-input"
                        type="password"
                        value={password}
                        onChange={(event) => {
                          setPassword(event.target.value);
                          setPasswordMismatch(false);
                        }}
                        autoComplete="current-password"
                        required
                        placeholder="Ingresa tu contraseña"
                      />
                    </div>
                  )}

                  <button
                    className="ds-btn ds-btn-md ds-btn-primary ds-btn-block"
                    type="submit"
                    disabled={loading}
                    aria-busy={loading}
                  >
                    {loading ? 'Procesando...' : isRegister ? 'Crear cuenta' : 'Iniciar sesión'}
                  </button>
                </form>
              </div>

              <div className="ds-panel-footer">
                {isRegister ? '¿Ya tienes una cuenta registrada? ' : '¿Primera vez realizando un trámite? '}
                <button
                  type="button"
                  className="ds-btn-link"
                  onClick={() => changeMode(isRegister ? 'login' : 'register')}
                >
                  {isRegister ? 'Iniciar sesión' : 'Crear una cuenta'}
                </button>
              </div>
            </section>
          </div>
        )}
      </main>

      <footer className="ds-portal-footer">
        <div className="ds-portal-footer-inner">
          <span>Municipalidad Distrital de San Miguel · SIGITSE</span>
          <span>{ACADEMIC_WATERMARK}</span>
        </div>
      </footer>
    </div>
  );
};
