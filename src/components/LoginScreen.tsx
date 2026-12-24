import { useState } from 'react';
import {
  ArrowLeft,
  CheckSquare,
  HelpCircle,
  Lock,
  MessageCircle,
  Package,
  ShieldCheck,
  Square,
} from 'lucide-react';
import { TYPE_LABELS } from '../legalRules';
import { loginWithServer } from '../syncService';
import type { AppSession, PropagandaType, UserRole } from '../types';
import { SUPPORT_TECH_NUMBER } from '../usersDb';
import { InstallBanner } from './InstallBanner';

export interface BasicUser {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
}

interface Props {
  campaignName: string;
  initialUser?: BasicUser | null;
  onLogin: (session: AppSession) => void;
  onFullLogout?: () => void;
}

const BRIGADISTA_MATERIAL_OPTIONS: Array<{ type: PropagandaType; label: string; hint: string }> = [
  { type: 'lona', label: 'Lonas / Banners', hint: 'Colocación en bardas o rejas autorizadas' },
  { type: 'barda', label: 'Bardas pintadas', hint: 'Pinta con permiso de propietario' },
  { type: 'mampara', label: 'Mamparas / Bastidores', hint: 'Instalación en espacios permitidos' },
  { type: 'microperforado', label: 'Microperforados', hint: 'Vehículos o cristales autorizados' },
  { type: 'volanteo', label: 'Volanteo', hint: 'Entrega de volantes por zona (con conteo)' },
  { type: 'otro', label: 'Otro material', hint: 'Otro tipo de propaganda en campo' },
];

export function LoginScreen({
  campaignName,
  initialUser = null,
  onLogin,
  onFullLogout,
}: Props) {
  const [step, setStep] = useState<'credentials' | 'material'>(
    initialUser ? 'material' : 'credentials'
  );
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [matchedUser, setMatchedUser] = useState<BasicUser | null>(initialUser);
  const [selectedMaterials, setSelectedMaterials] = useState<PropagandaType[]>(['lona']);
  const [volantesInitial, setVolantesInitial] = useState('500');
  const [error, setError] = useState('');
  const [showForgotHelp, setShowForgotHelp] = useState(false);

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Ingresa tu usuario y contraseña.');
      return;
    }
    setLoading(true);
    setError('');
    const result = await loginWithServer(username.trim(), password, 'app');
    setLoading(false);

    if (!result.ok || !result.user) {
      setError(result.error || 'Usuario o contraseña incorrectos.');
      return;
    }

    const mappedRole: UserRole =
      result.user.role === 'brigadista' ? 'brigadista' : 'coordinacion';

    if (mappedRole === 'brigadista') {
      setMatchedUser({
        id: result.user.id,
        username: result.user.username,
        fullName: result.user.fullName,
        role: 'brigadista',
      });
      setStep('material');
      return;
    }

    onLogin({
      authenticated: true,
      role: 'coordinacion',
      userName: result.user.fullName,
      username: result.user.username,
      sessionStartedAt: new Date().toISOString(),
    });
  };

  const toggleMaterial = (type: PropagandaType) => {
    setSelectedMaterials((prev) =>
      prev.includes(type) ? prev.filter((item) => item !== type) : [...prev, type]
    );
  };

  const hasVolanteo = selectedMaterials.includes('volanteo');

  const handleStartBrigadista = () => {
    if (!matchedUser) return;
    if (selectedMaterials.length === 0) {
      setError('Selecciona al menos un material para iniciar.');
      return;
    }
    const initialCount = hasVolanteo ? Math.max(0, Number(volantesInitial) || 0) : undefined;
    if (hasVolanteo && (!initialCount || initialCount <= 0)) {
      setError('Indica con cuántos volantes inicias (mayor a 0).');
      return;
    }
    setError('');
    onLogin({
      authenticated: true,
      role: matchedUser.role,
      userName: matchedUser.fullName,
      username: matchedUser.username,
      activeMaterials: selectedMaterials,
      volantesInitial: initialCount,
      sessionStartedAt: new Date().toISOString(),
    });
  };

  if (step === 'material' && matchedUser) {
    return (
      <div className="app-shell" style={{ justifyContent: 'center', padding: 16 }}>
        <div className="card" style={{ padding: 20 }}>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ marginBottom: 12 }}
            onClick={() => {
              setError('');
              if (initialUser && onFullLogout) {
                onFullLogout();
              } else {
                setStep('credentials');
              }
            }}
          >
            <ArrowLeft size={16} />
            {initialUser ? 'Cerrar sesión' : 'Regresar'}
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 10,
                background: 'var(--primary-soft)',
                color: 'var(--primary)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <Package size={22} />
            </div>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--primary)' }}>
                HOLA, {matchedUser.fullName.toUpperCase()}
              </div>
              <h1 style={{ fontSize: 17, margin: 0 }}>¿Con qué materiales vas a trabajar?</h1>
            </div>
          </div>

          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 14 }}>
            Puedes elegir uno o más materiales. Quedarán fijados para toda tu sesión.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
            {BRIGADISTA_MATERIAL_OPTIONS.map((opt) => {
              const active = selectedMaterials.includes(opt.type);
              return (
                <button
                  key={opt.type}
                  type="button"
                  onClick={() => toggleMaterial(opt.type)}
                  style={{
                    textAlign: 'left',
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: active ? '2px solid var(--primary)' : '1px solid var(--border)',
                    background: active ? 'var(--primary-soft)' : 'var(--surface-muted)',
                    color: 'var(--text)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{opt.label}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{opt.hint}</div>
                  </div>
                  {active ? (
                    <CheckSquare size={20} color="var(--primary)" />
                  ) : (
                    <Square size={20} color="var(--text-muted)" />
                  )}
                </button>
              );
            })}
          </div>

          {hasVolanteo && (
            <div className="field" style={{ marginBottom: 14 }}>
              <label>¿Con cuántos volantes cuentas al iniciar? *</label>
              <input
                className="input"
                type="number"
                inputMode="numeric"
                min={1}
                placeholder="Ej. 500"
                value={volantesInitial}
                onChange={(e) => setVolantesInitial(e.target.value)}
              />
            </div>
          )}

          {error && (
            <div className="alert-box alert-danger" style={{ marginBottom: 12 }}>
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            className="btn btn-primary btn-block"
            disabled={selectedMaterials.length === 0}
            onClick={handleStartBrigadista}
          >
            Empezar con{' '}
            {selectedMaterials.length > 0
              ? selectedMaterials.map((m) => TYPE_LABELS[m]).join(', ')
              : 'material'}
          </button>
        </div>
      </div>
    );
  }

  const supportMsg = encodeURIComponent(
    `Hola soporte técnico, olvidé mi contraseña de acceso (${campaignName}). Mi usuario es: ${username || '(sin especificar)'}.`
  );

  return (
    <div className="app-shell" style={{ justifyContent: 'center', padding: 16, gap: 12 }}>
      <InstallBanner />
      <div className="card" style={{ padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              background: 'var(--primary-soft)',
              color: 'var(--primary)',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <ShieldCheck size={24} />
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--primary)' }}>
              ACCESO PRIVADO
            </div>
            <h1 style={{ fontSize: 18, margin: 0 }}>{campaignName}</h1>
          </div>
        </div>

        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
          Inicia sesión con tu usuario y contraseña asignados por el Administrador.
        </p>

        <form onSubmit={(e) => void handleCredentialsSubmit(e)}>
          <div className="field">
            <label>Usuario</label>
            <input
              className="input"
              autoCapitalize="none"
              autoComplete="username"
              placeholder="Ingresa tu usuario"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>

          <div className="field">
            <label>Contraseña</label>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              placeholder="Ingresa tu contraseña"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && (
            <div className="alert-box alert-danger" style={{ marginBottom: 12 }}>
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary btn-block"
            style={{ marginBottom: 10 }}
            disabled={loading}
          >
            <Lock size={16} />
            {loading ? 'Verificando...' : 'Iniciar sesión'}
          </button>
        </form>

        <button
          type="button"
          className="btn btn-outline btn-block btn-sm"
          onClick={() => setShowForgotHelp((v) => !v)}
        >
          <HelpCircle size={15} />
          Olvidé mi contraseña
        </button>

        {showForgotHelp && (
          <div
            className="alert-box alert-info"
            style={{ marginTop: 10, flexDirection: 'column', gap: 8 }}
          >
            <div>
              Para restablecer tu contraseña, envía un mensaje al técnico de soporte al número{' '}
              <strong>{SUPPORT_TECH_NUMBER}</strong>.
            </div>
            <a
              className="btn btn-primary btn-sm btn-block"
              href={`https://wa.me/${SUPPORT_TECH_NUMBER}?text=${supportMsg}`}
              target="_blank"
              rel="noreferrer"
              style={{ textDecoration: 'none' }}
            >
              <MessageCircle size={15} />
              Enviar mensaje al técnico ({SUPPORT_TECH_NUMBER})
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
