import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  LifeBuoy,
  LogOut,
  MessageCircle,
  Moon,
  RefreshCw,
  Send,
  Sun,
  Ticket,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ROLE_LABELS } from '../legalRules';
import { KEYS, idbGet, idbSet } from '../storage';
import { getServerUrl, saveSupportTicketToCloud, setServerUrl } from '../syncService';
import type { AppSession, SupportTicket, ThemeMode } from '../types';
import { SUPPORT_TECH_NUMBER } from '../usersDb';

interface Props {
  session: AppSession;
  theme: ThemeMode;
  isOnline: boolean;
  pendingSyncCount: number;
  onToggleTheme: (next: ThemeMode) => void;
  onSyncPending: () => void;
  onLogout: () => void;
}

const CATEGORY_LABELS: Record<SupportTicket['category'], string> = {
  error_app: 'Error en la aplicación',
  gps_mapa: 'Problema con GPS o mapa',
  cuenta_permisos: 'Cuenta o permisos',
  otro: 'Otro reporte',
};

export function SettingsTab({
  session,
  theme,
  isOnline,
  pendingSyncCount,
  onToggleTheme,
  onSyncPending,
  onLogout,
}: Props) {
  const [subTab, setSubTab] = useState<'ajustes' | 'ticket'>('ajustes');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [category, setCategory] = useState<SupportTicket['category']>('error_app');
  const [description, setDescription] = useState('');
  const [ticketMsg, setTicketMsg] = useState('');
  const [serverUrlInput, setServerUrlInput] = useState(() => getServerUrl());
  const [serverSavedMsg, setServerSavedMsg] = useState('');

  useEffect(() => {
    idbGet<SupportTicket[]>(KEYS.TICKETS).then((saved) => {
      if (saved) setTickets(saved);
    });
  }, []);

  const handleSubmitTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) return;
    const newTicket: SupportTicket = {
      id: `t-${Date.now()}`,
      category,
      description: description.trim(),
      createdAt: new Date().toISOString(),
      userName: session.userName,
      role: session.role,
      status: 'enviado',
    };
    const next = [newTicket, ...tickets];
    setTickets(next);
    void idbSet(KEYS.TICKETS, next);
    if (isOnline) void saveSupportTicketToCloud(newTicket);
    setDescription('');
    setTicketMsg('Ticket enviado correctamente al equipo de soporte.');
    setTimeout(() => setTicketMsg(''), 4000);
  };

  const supportMsg = encodeURIComponent(
    `Hola soporte técnico, soy ${session.userName} (${ROLE_LABELS[session.role]}). Necesito ayuda con la app.`
  );

  return (
    <>
      {subTab === 'ajustes' ? (
        <>
          <div className="card">
            <div className="card-title">Apariencia de la App</div>
            <div className="grid-2">
              <button
                type="button"
                className={`btn ${theme === 'light' ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => onToggleTheme('light')}
              >
                <Sun size={16} />
                Modo claro
              </button>
              <button
                type="button"
                className={`btn ${theme === 'dark' ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => onToggleTheme('dark')}
              >
                <Moon size={16} />
                Modo oscuro
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-title">Conexión y Sincronización</div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13,
                marginBottom: 10,
              }}
            >
              {isOnline ? (
                <Wifi size={16} color="var(--success)" />
              ) : (
                <WifiOff size={16} color="var(--warning)" />
              )}
              <span>
                {isOnline
                  ? 'Conectado a internet'
                  : 'Modo sin conexión (datos guardados en teléfono)'}
              </span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>
              Registros pendientes de sincronizar: <strong>{pendingSyncCount}</strong>
            </div>
            <div className="field" style={{ marginBottom: 8 }}>
              <label>Dirección del servidor en PC</label>
              <input
                className="input"
                placeholder="http://localhost:3001 o https://..."
                value={serverUrlInput}
                onChange={(e) => setServerUrlInput(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm btn-block"
              style={{ marginBottom: 8 }}
              onClick={() => {
                setServerUrl(serverUrlInput);
                setServerSavedMsg('Dirección de servidor guardada.');
                setTimeout(() => setServerSavedMsg(''), 3000);
              }}
            >
              Guardar dirección del servidor
            </button>
            {serverSavedMsg && (
              <div style={{ fontSize: 12, color: 'var(--success)', marginBottom: 8 }}>
                {serverSavedMsg}
              </div>
            )}
            {isOnline && pendingSyncCount > 0 && (
              <button className="btn btn-primary btn-block" onClick={onSyncPending}>
                <RefreshCw size={16} />
                Sincronizar ahora
              </button>
            )}
          </div>

          <div className="card">
            <div className="card-title">
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <LifeBuoy size={18} color="var(--primary)" />
                Soporte Técnico
              </span>
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 0, marginBottom: 10 }}>
              Envía un mensaje directo al técnico o levanta un ticket si detectas alguna falla.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <a
                className="btn btn-primary btn-block"
                href={`https://wa.me/${SUPPORT_TECH_NUMBER}?text=${supportMsg}`}
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: 'none' }}
              >
                <MessageCircle size={16} />
                Mensaje directo a soporte ({SUPPORT_TECH_NUMBER})
              </a>
              <button
                type="button"
                className="btn btn-outline btn-block"
                onClick={() => setSubTab('ticket')}
              >
                <Ticket size={16} />
                Levantar ticket de reporte
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-title">Cuenta de Campo</div>
            <div className="kv-grid" style={{ marginBottom: 12 }}>
              <div>
                <div className="kv-label">Usuario</div>
                <div className="kv-value">{session.userName}</div>
              </div>
              <div>
                <div className="kv-label">Rol</div>
                <div className="kv-value">{ROLE_LABELS[session.role]}</div>
              </div>
            </div>
            <button className="btn btn-danger btn-block" onClick={onLogout}>
              <LogOut size={16} />
              Cerrar sesión
            </button>
          </div>
        </>
      ) : (
        <>
          <div>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setSubTab('ajustes')}
            >
              <ArrowLeft size={16} />
              Regresar a Ajustes
            </button>
          </div>
          {ticketMsg && (
            <div className="alert-box alert-success">
              <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
              <span>{ticketMsg}</span>
            </div>
          )}

          <form className="card" onSubmit={handleSubmitTicket}>
            <div className="card-title">
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Ticket size={18} color="var(--primary)" />
                Nuevo Ticket de Soporte
              </span>
            </div>

            <div className="field">
              <label>Tipo de problema</label>
              <select
                className="select"
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportTicket['category'])}
              >
                {(Object.keys(CATEGORY_LABELS) as SupportTicket['category'][]).map((k) => (
                  <option key={k} value={k}>
                    {CATEGORY_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>¿Qué está pasando? *</label>
              <textarea
                className="textarea"
                placeholder="Describe el problema o falla que encontraste..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <button type="submit" className="btn btn-primary btn-block">
              <Send size={16} />
              Enviar ticket
            </button>
          </form>

          {tickets.length > 0 && (
            <div className="card">
              <div className="card-title">Tickets enviados ({tickets.length})</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {tickets.map((t) => (
                  <div
                    key={t.id}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      background: 'var(--surface-muted)',
                      fontSize: 13,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 4,
                      }}
                    >
                      <strong>{CATEGORY_LABELS[t.category]}</strong>
                      <span className="badge badge-success">Enviado</span>
                    </div>
                    <div style={{ marginBottom: 4 }}>{t.description}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {new Date(t.createdAt).toLocaleString('es-MX')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
