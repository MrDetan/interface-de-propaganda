import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  CalendarClock,
  Database,
  Download,
  FolderArchive,
  Lock,
  LogOut,
  MapPin,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Ticket,
  Trash2,
  Unlink,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { LeafletMap } from './components/LeafletMap';
import { CountUp } from './components/MotionPrimitives';
import { STAGE_LABELS, STATUS_LABELS, TYPE_LABELS, evaluateLegalCompliance, getElectoralStatus } from './legalRules';
import { SEED_CONFIG, SEED_PIECES } from './seedData';
import {
  allowAdditionalDevice,
  clearAuthToken,
  deleteRemoteAccount,
  downloadFinanzasZip,
  fetchRemoteAccounts,
  fetchRemoteConfig,
  fetchRemotePieces,
  fetchRemoteTickets,
  fetchRemoteUsers,
  getAuthToken,
  isServerConfigured,
  loginWithServer,
  resolveActiveServerUrl,
  saveRemoteAccount,
  saveRemoteConfig,
  subscribeToServerEvents,
  triggerRemoteBackup,
  unlinkAccountDevice,
} from './syncService';
import type { CampaignConfig, PropagandaPiece, SupportTicket, UserAccount, UserPresence, UserRole } from './types';

type AdminTab = 'resumen' | 'usuarios' | 'datos' | 'alertas';

export function AdminApp() {
  const [auth, setAuth] = useState<boolean>(() => Boolean(getAuthToken('admin')));
  const [userInput, setUserInput] = useState('');
  const [passInput, setPassInput] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [tab, setTab] = useState<AdminTab>('resumen');
  const [pieces, setPieces] = useState<PropagandaPiece[]>(SEED_PIECES);
  const [users, setUsers] = useState<UserPresence[]>([]);
  const [accounts, setAccounts] = useState<Omit<UserAccount, 'password'>[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [config, setConfig] = useState<CampaignConfig>(SEED_CONFIG);
  const [lastSync, setLastSync] = useState('Al día');
  const [refreshing, setRefreshing] = useState(false);
  const [backupMsg, setBackupMsg] = useState('');
  const [zipBusy, setZipBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedPiece, setSelectedPiece] = useState<PropagandaPiece | null>(null);

  // Formulario de nueva cuenta
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('brigadista');

  const loadAll = useCallback(async () => {
    if (!isServerConfigured()) return;
    setRefreshing(true);
    await resolveActiveServerUrl();
    const [p, u, t, acc] = await Promise.all([
      fetchRemotePieces('admin'),
      fetchRemoteUsers('admin'),
      fetchRemoteTickets('admin'),
      fetchRemoteAccounts('admin'),
    ]);
    if (p) setPieces(p);
    if (u) setUsers(u);
    if (t) setTickets(t);
    if (acc) setAccounts(acc);
    setLastSync(new Date().toLocaleTimeString('es-MX'));
    setRefreshing(false);
  }, []);

  useEffect(() => {
    if (!auth) return;
    let unsubscribe = () => {};
    let timer: ReturnType<typeof setInterval> | undefined;

    const pullAll = () => {
      if (!isServerConfigured()) return;
      void Promise.all([
        fetchRemotePieces('admin'),
        fetchRemoteUsers('admin'),
        fetchRemoteTickets('admin'),
        fetchRemoteAccounts('admin'),
      ]).then(([p, u, t, acc]) => {
        if (p) setPieces(p);
        if (u) setUsers(u);
        if (t) setTickets(t);
        if (acc) setAccounts(acc);
        setLastSync(new Date().toLocaleTimeString('es-MX'));
      });
      void fetchRemoteConfig('admin').then((cfg) => {
        if (cfg) setConfig((prev) => ({ ...prev, ...cfg }));
      });
    };

    void resolveActiveServerUrl().then(() => {
      pullAll();
      unsubscribe = subscribeToServerEvents(
        {
          onPieces: (p) => {
            setPieces(p);
            setLastSync(new Date().toLocaleTimeString('es-MX'));
          },
          onUsers: (u) => {
            setUsers(u);
            setLastSync(new Date().toLocaleTimeString('es-MX'));
          },
          onTickets: (t) => {
            setTickets(t);
            setLastSync(new Date().toLocaleTimeString('es-MX'));
          },
          onAccounts: (acc) => {
            setAccounts(acc);
            setLastSync(new Date().toLocaleTimeString('es-MX'));
          },
          onConfig: (cfg) => {
            setConfig((prev) => ({ ...prev, ...cfg }));
            setLastSync(new Date().toLocaleTimeString('es-MX'));
          },
        },
        'admin'
      );
      timer = setInterval(pullAll, 5000);
    });

    return () => {
      if (timer) clearInterval(timer);
      unsubscribe();
    };
  }, [auth]);

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() || !newPassword.trim() || !newFullName.trim()) return;
    const saved = await saveRemoteAccount({
      username: newUsername.trim().toLowerCase(),
      password: newPassword.trim(),
      fullName: newFullName.trim(),
      role: newRole,
    });
    if (saved) {
      setNewUsername('');
      setNewPassword('');
      setNewFullName('');
      void loadAll();
    }
  };

  const handleDeleteAccount = async (id: string) => {
    await deleteRemoteAccount(id);
    void loadAll();
  };

  const handleAllowDevice = async (id: string) => {
    await allowAdditionalDevice(id, 'admin');
    void loadAll();
  };

  const handleUnlinkDevice = async (id: string) => {
    await unlinkAccountDevice(id, 'admin');
    void loadAll();
  };

  const handleBackupNow = async () => {
    setBackupMsg('Generando ZIP...');
    const r = await triggerRemoteBackup();
    setBackupMsg(r.ok ? 'Respaldo ZIP guardado en Propuestas' : `Error: ${r.error}`);
    setTimeout(() => setBackupMsg(''), 4000);
  };

  const handleDownloadFinanzasZip = async () => {
    setZipBusy(true);
    await downloadFinanzasZip('admin');
    setZipBusy(false);
  };

  const handleSaveConfig = async (next: CampaignConfig) => {
    setConfig(next);
    await saveRemoteConfig(next, 'admin');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userInput.trim() || !passInput) {
      setLoginError('Ingresa usuario y contraseña de administrador.');
      return;
    }
    setLoginLoading(true);
    setLoginError('');
    const result = await loginWithServer(userInput.trim(), passInput, 'admin');
    setLoginLoading(false);
    if (!result.ok || !result.user) {
      setLoginError(result.error || 'Credenciales incorrectas.');
      return;
    }
    if (result.user.role !== 'admin') {
      clearAuthToken('admin');
      setLoginError('Esta cuenta no tiene permisos de Administrador.');
      return;
    }
    setAuth(true);
    setPassInput('');
  };

  const handleLogout = () => {
    clearAuthToken('admin');
    setAuth(false);
  };

  const onlineUsers = useMemo(() => users.filter((u) => u.isOnline), [users]);

  const filteredPieces = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pieces;
    return pieces.filter((p) =>
      `${p.code} ${p.type} ${p.status} ${p.street} ${p.neighborhood} ${p.electoralSection}`.toLowerCase().includes(
        q
      )
    );
  }, [pieces, query]);

  const alertsList = useMemo(
    () => pieces.filter((p) => evaluateLegalCompliance(p).length > 0),
    [pieces]
  );

  const handleExportCsv = () => {
    const headers = [
      'Codigo',
      'Tipo',
      'Estado',
      'Calle',
      'Colonia_Fracc',
      'Seccion',
      'Lat',
      'Lng',
      'Fotos',
      'Ultima_Actualizacion',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`;
    const rows = pieces.map((p) =>
      [
        p.code,
        TYPE_LABELS[p.type],
        STATUS_LABELS[p.status],
        p.street,
        p.neighborhood,
        p.electoralSection,
        p.lat,
        p.lng,
        p.photos.length,
        p.updatedAt,
      ]
        .map(esc)
        .join(',')
    );
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `monitor_admin_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!auth) {
    return (
      <div
        style={{
          minHeight: '100dvh',
          display: 'grid',
          placeItems: 'center',
          padding: 20,
          width: '100%',
        }}
      >
        <div className="card" style={{ width: '100%', maxWidth: 420, padding: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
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
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--primary)' }}>
                EXCLUSIVO NAVEGADOR WEB
              </div>
              <h1 style={{ fontSize: 18, margin: 0 }}>Monitor Administrador</h1>
            </div>
          </div>

          <form onSubmit={(e) => void handleLogin(e)}>
            <div className="field">
              <label>Usuario Administrador</label>
              <input
                className="input"
                autoComplete="username"
                placeholder="admin"
                value={userInput}
                onChange={(e) => setUserInput(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Contraseña</label>
              <input
                className="input"
                type="password"
                autoComplete="current-password"
                placeholder="Contraseña de administrador"
                value={passInput}
                onChange={(e) => setPassInput(e.target.value)}
              />
            </div>
            {loginError && (
              <div className="alert-box alert-danger" style={{ marginBottom: 12 }}>
                <span>{loginError}</span>
              </div>
            )}
            <button type="submit" className="btn btn-primary btn-block" disabled={loginLoading}>
              <Lock size={16} />
              {loginLoading ? 'Verificando...' : 'Entrar al Monitor'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        width: '100%',
        minHeight: '100dvh',
        display: 'grid',
        gridTemplateColumns: '240px 1fr',
        background: 'var(--bg)',
      }}
    >
      {/* Sidebar fijo de escritorio */}
      <aside
        style={{
          background: 'var(--nav-pill-bg)',
          color: '#ffffff',
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 800, opacity: 0.75 }}>MONITOR GENERAL</div>
          <div style={{ fontSize: 17, fontWeight: 900 }}>Administrador</div>
        </div>

        <button
          type="button"
          className={`btn btn-sm ${tab === 'resumen' ? 'btn-primary' : 'btn-outline'}`}
          style={{
            justifyContent: 'flex-start',
            color: '#fff',
            background: tab === 'resumen' ? 'var(--primary)' : 'transparent',
            borderColor: 'rgba(255,255,255,0.15)',
          }}
          onClick={() => setTab('resumen')}
        >
          <Activity size={16} /> Resumen y Mapa
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'usuarios' ? 'btn-primary' : 'btn-outline'}`}
          style={{
            justifyContent: 'flex-start',
            color: '#fff',
            background: tab === 'usuarios' ? 'var(--primary)' : 'transparent',
            borderColor: 'rgba(255,255,255,0.15)',
          }}
          onClick={() => setTab('usuarios')}
        >
          <Users size={16} /> Usuarios ({onlineUsers.length} activos)
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'datos' ? 'btn-primary' : 'btn-outline'}`}
          style={{
            justifyContent: 'flex-start',
            color: '#fff',
            background: tab === 'datos' ? 'var(--primary)' : 'transparent',
            borderColor: 'rgba(255,255,255,0.15)',
          }}
          onClick={() => setTab('datos')}
        >
          <Database size={16} /> Todos los Datos ({pieces.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'alertas' ? 'btn-primary' : 'btn-outline'}`}
          style={{
            justifyContent: 'flex-start',
            color: '#fff',
            background: tab === 'alertas' ? 'var(--primary)' : 'transparent',
            borderColor: 'rgba(255,255,255,0.15)',
          }}
          onClick={() => setTab('alertas')}
        >
          <AlertTriangle size={16} /> Alertas y Tickets ({alertsList.length + tickets.length})
        </button>

        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            type="button"
            className="btn btn-sm btn-outline"
            style={{
              color: '#fff',
              background: 'transparent',
              borderColor: 'rgba(255,255,255,0.2)',
            }}
            onClick={handleLogout}
          >
            <LogOut size={15} /> Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Contenido principal */}
      <main style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
        <header
          className="card"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '12px 18px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 16 }}>Centro de Monitoreo en Tiempo Real</strong>
            <span className="badge badge-success">
              <Radio size={11} /> {isServerConfigured() ? 'SERVIDOR PC EN VIVO' : 'SIN SERVIDOR'}
            </span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Última actualización: {lastSync}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void handleBackupNow()}>
              <Archive size={15} /> {backupMsg || 'Respaldo ZIP'}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={zipBusy}
              onClick={() => void handleDownloadFinanzasZip()}
            >
              <FolderArchive size={15} /> {zipBusy ? 'Generando ZIP...' : 'ZIP Finanzas'}
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={handleExportCsv}>
              <Download size={15} /> Exportar CSV
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={refreshing}
              onClick={() => void loadAll()}
            >
              <RefreshCw size={15} /> {refreshing ? 'Actualizando...' : 'Actualizar'}
            </button>
          </div>
        </header>

        {tab === 'resumen' && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
              <div className="card" style={{ background: 'var(--primary)', color: '#fff' }}>
                <div className="kv-label" style={{ color: 'rgba(255,255,255,0.85)' }}>
                  Usuarios en línea ahora
                </div>
                <div style={{ fontSize: 30, fontWeight: 900 }}>
                  <CountUp value={onlineUsers.length} />
                </div>
              </div>
              <div className="card">
                <div className="kv-label">Total registros</div>
                <div style={{ fontSize: 28, fontWeight: 900 }}>
                  <CountUp value={pieces.length} />
                </div>
              </div>
              <div className="card">
                <div className="kv-label">Alertas legales</div>
                <div style={{ fontSize: 28, fontWeight: 900, color: 'var(--danger)' }}>
                  <CountUp value={alertsList.length} />
                </div>
              </div>
              <div className="card">
                <div className="kv-label">Tickets soporte</div>
                <div style={{ fontSize: 28, fontWeight: 900, color: 'var(--warning)' }}>
                  <CountUp value={tickets.length} />
                </div>
              </div>
            </div>

            {(() => {
              const electoral = getElectoralStatus(config);
              return (
                <div
                  className="card"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                    padding: '12px 16px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <CalendarClock size={18} color="var(--primary)" />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 800 }}>
                        Jornada Electoral: {config.electionDate} · Etapa:{' '}
                        {STAGE_LABELS[electoral.effectiveStage]}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {electoral.isPostElection
                          ? electoral.isOverdue
                            ? `Plazo de retiro vencido (límite ${electoral.deadlineDate})`
                            : `Retiro obligatorio activo: quedan ${electoral.daysLeftToRemove} día(s) (límite ${electoral.deadlineDate})`
                          : electoral.isVeda
                          ? 'Veda electoral activa automáticamente (3 días antes de la jornada)'
                          : `Faltan ${electoral.daysToElection} día(s) para la jornada · Veda y retiro automáticos`}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <input
                      className="input"
                      type="date"
                      style={{ width: 155, padding: '6px 10px', fontSize: 13 }}
                      value={config.electionDate}
                      onChange={(e) => void handleSaveConfig({ ...config, electionDate: e.target.value })}
                    />
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                      <input
                        type="checkbox"
                        checked={config.autoStage !== false}
                        onChange={(e) => void handleSaveConfig({ ...config, autoStage: e.target.checked })}
                      />
                      Auto veda/retiro
                    </label>
                  </div>
                </div>
              );
            })()}

            <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 14 }}>
              <div className="card">
                <div className="card-title">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <MapPin size={17} color="var(--primary)" /> Mapa Global en Vivo
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    ● Morado: Brigadista activo
                  </span>
                </div>
                <LeafletMap
                  pieces={pieces}
                  liveUsers={users}
                  height={400}
                  onSelectPiece={(p) => setSelectedPiece(p)}
                />
              </div>

              <div className="card" style={{ maxHeight: 465, overflowY: 'auto' }}>
                <div className="card-title">Actividad en Campo</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {users.length === 0 ? (
                    <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                      Aún no hay teléfonos reportando actividad en esta sesión.
                    </div>
                  ) : (
                    users.map((u) => (
                      <div
                        key={u.username}
                        style={{
                          padding: 10,
                          borderRadius: 8,
                          background: 'var(--surface-muted)',
                          fontSize: 13,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <strong>{u.fullName}</strong>
                          <span className={`badge ${u.isOnline ? 'badge-success' : 'badge-neutral'}`}>
                            {u.isOnline ? 'En línea' : 'Desconectado'}
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          Pantalla: <strong>{u.currentScreen}</strong> · Rol: {u.role}
                        </div>
                        {u.lastAction && (
                          <div style={{ fontSize: 12, marginTop: 2 }}>{u.lastAction}</div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {tab === 'usuarios' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card" style={{ overflowX: 'auto' }}>
              <div className="card-title">Usuarios Conectados y Última Ubicación ({users.length})</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
                    <th style={{ padding: 10 }}>Estado</th>
                    <th style={{ padding: 10 }}>Usuario</th>
                    <th style={{ padding: 10 }}>Rol</th>
                    <th style={{ padding: 10 }}>Qué está haciendo</th>
                    <th style={{ padding: 10 }}>Materiales</th>
                    <th style={{ padding: 10 }}>Última ubicación GPS</th>
                    <th style={{ padding: 10 }}>Último reporte</th>
                  </tr>
                </thead>
                <tbody>
                  {users.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ padding: 16, color: 'var(--text-muted)' }}>
                        Ningún usuario ha iniciado sesión todavía.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => (
                      <tr key={u.username} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: 10 }}>
                          <span className={`badge ${u.isOnline ? 'badge-success' : 'badge-neutral'}`}>
                            {u.isOnline ? 'En línea' : 'Offline'}
                          </span>
                        </td>
                        <td style={{ padding: 10 }}>
                          <strong>{u.fullName}</strong> ({u.username})
                        </td>
                        <td style={{ padding: 10 }}>{u.role}</td>
                        <td style={{ padding: 10 }}>
                          <div>
                            Pestaña: <strong>{u.currentScreen}</strong>
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {u.lastAction || 'Sin acción reciente'}
                          </div>
                        </td>
                        <td style={{ padding: 10 }}>
                          {u.activeMaterials.length > 0 ? u.activeMaterials.join(', ') : '—'}
                        </td>
                        <td style={{ padding: 10 }}>
                          {u.lastLat && u.lastLng
                            ? `${u.lastLat.toFixed(5)}, ${u.lastLng.toFixed(5)}`
                            : 'Sin GPS aún'}
                        </td>
                        <td style={{ padding: 10, fontSize: 12, color: 'var(--text-muted)' }}>
                          {new Date(u.updatedAt).toLocaleString('es-MX')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 14 }}>
              <form className="card" onSubmit={(e) => void handleSaveAccount(e)}>
                <div className="card-title">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <UserPlus size={17} color="var(--primary)" /> Alta / Editar Cuenta
                  </span>
                </div>
                <div className="field">
                  <label>Nombre completo</label>
                  <input
                    className="input"
                    placeholder="Ej. Juan Pérez"
                    value={newFullName}
                    onChange={(e) => setNewFullName(e.target.value)}
                  />
                </div>
                <div className="grid-2">
                  <div className="field">
                    <label>Usuario</label>
                    <input
                      className="input"
                      placeholder="Ej. brigadista2"
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Contraseña</label>
                    <input
                      className="input"
                      placeholder="Contraseña"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                    />
                  </div>
                </div>
                <div className="field">
                  <label>Rol</label>
                  <select
                    className="select"
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                  >
                    <option value="brigadista">Brigadista</option>
                    <option value="coordinacion">Coordinación</option>
                  </select>
                </div>
                <button type="submit" className="btn btn-primary btn-block">
                  Guardar cuenta
                </button>
              </form>

              <div className="card">
                <div className="card-title">
                  <span>Cuentas Activas ({accounts.length})</span>
                  <span className="badge badge-info">
                    <Smartphone size={12} />{' '}
                    {accounts.reduce(
                      (sum, a) => sum + (a.boundDevices?.length ?? (a.boundDeviceId ? 1 : 0)),
                      0
                    )}{' '}
                    dispositivo(s) autorizado(s)
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {accounts.map((acc) => (
                    <div
                      key={acc.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        padding: '10px 12px',
                        borderRadius: 8,
                        background: 'var(--surface-muted)',
                        fontSize: 13,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <strong>{acc.fullName}</strong>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          Usuario: <strong>{acc.username}</strong> · Rol: {acc.role} ·{' '}
                          {acc.passwordChangedAt ? 'Clave personalizada' : 'Clave inicial'}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                          {acc.role === 'admin'
                            ? 'Acceso administrador (sin bloqueo de dispositivo)'
                            : (() => {
                                const devs = acc.boundDevices ?? [];
                                const maxD = acc.maxDevices || 1;
                                if (devs.length === 0) {
                                  return `Sin dispositivo vinculado aún (cupo: ${maxD})`;
                                }
                                return `Dispositivos (${devs.length}/${maxD}): ${devs
                                  .map((d) => `${d.label} (${d.id.slice(0, 6)}…)`)
                                  .join(', ')}`;
                              })()}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexShrink: 0, flexWrap: 'wrap' }}>
                        {acc.role !== 'admin' && (
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            title="Autorizar otro dispositivo nuevo para esta cuenta"
                            onClick={() => void handleAllowDevice(acc.id)}
                          >
                            <Smartphone size={14} /> +1 Dispositivo
                          </button>
                        )}
                        {(acc.boundDevices?.length || acc.boundDeviceId) && (
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            title="Desvincular todos los dispositivos"
                            onClick={() => void handleUnlinkDevice(acc.id)}
                          >
                            <Unlink size={14} /> Desvincular
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => void handleDeleteAccount(acc.id)}
                          aria-label="Eliminar cuenta"
                        >
                          <Trash2 size={14} color="var(--danger)" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'datos' && (
          <div className="card" style={{ overflowX: 'auto' }}>
            <div className="card-title">
              <span>Tabla Maestra de Registros ({filteredPieces.length})</span>
              <div style={{ position: 'relative', width: 280 }}>
                <Search
                  size={15}
                  style={{ position: 'absolute', left: 10, top: 14, color: 'var(--text-muted)' }}
                />
                <input
                  className="input"
                  style={{ paddingLeft: 32, minHeight: 38 }}
                  placeholder="Buscar código, calle, sección..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
                  <th style={{ padding: 10 }}>Código</th>
                  <th style={{ padding: 10 }}>Tipo</th>
                  <th style={{ padding: 10 }}>Estado</th>
                  <th style={{ padding: 10 }}>Dirección</th>
                  <th style={{ padding: 10 }}>Sección</th>
                  <th style={{ padding: 10 }}>GPS</th>
                  <th style={{ padding: 10 }}>Fotos</th>
                  <th style={{ padding: 10 }}>Alertas</th>
                </tr>
              </thead>
              <tbody>
                {filteredPieces.map((p) => {
                  const alerts = evaluateLegalCompliance(p);
                  return (
                    <tr
                      key={p.id}
                      onClick={() => setSelectedPiece(p)}
                      style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
                    >
                      <td style={{ padding: 10 }}>
                        <strong>{p.code}</strong>
                      </td>
                      <td style={{ padding: 10 }}>{TYPE_LABELS[p.type]}</td>
                      <td style={{ padding: 10 }}>
                        <span className="badge badge-info">{STATUS_LABELS[p.status]}</span>
                      </td>
                      <td style={{ padding: 10 }}>
                        {p.street}, {p.neighborhood}
                      </td>
                      <td style={{ padding: 10 }}>{p.electoralSection}</td>
                      <td style={{ padding: 10, fontSize: 12 }}>
                        {p.lat.toFixed(4)}, {p.lng.toFixed(4)}
                      </td>
                      <td style={{ padding: 10 }}>{p.photos.length}</td>
                      <td style={{ padding: 10 }}>
                        {alerts.length > 0 ? (
                          <span className="badge badge-danger">{alerts.length} alerta(s)</span>
                        ) : (
                          <span className="badge badge-success">OK</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'alertas' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div className="card">
              <div className="card-title">Alertas Legales ({alertsList.length})</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {alertsList.map((p) => (
                  <div
                    key={p.id}
                    className="alert-box alert-danger"
                    style={{ cursor: 'pointer', flexDirection: 'column', gap: 2 }}
                    onClick={() => setSelectedPiece(p)}
                  >
                    <strong>
                      {p.code} · {p.street}
                    </strong>
                    <span style={{ fontSize: 12 }}>{evaluateLegalCompliance(p)[0]?.message}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="card">
              <div className="card-title">Tickets de Soporte ({tickets.length})</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {tickets.length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                    No hay tickets registrados.
                  </div>
                ) : (
                  tickets.map((t) => (
                    <div
                      key={t.id}
                      style={{
                        padding: 10,
                        borderRadius: 8,
                        background: 'var(--surface-muted)',
                        fontSize: 13,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <Ticket size={14} /> {t.userName} ({t.role})
                        </span>
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {new Date(t.createdAt).toLocaleString('es-MX')}
                        </span>
                      </div>
                      <div style={{ marginTop: 4 }}>{t.description}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Visor rápido de pieza desde Admin */}
      {selectedPiece && (
        <div
          className="modal-backdrop"
          style={{ alignItems: 'center', padding: 20 }}
          onClick={() => setSelectedPiece(null)}
        >
          <div
            className="card"
            style={{ width: '100%', maxWidth: 560, maxHeight: '85dvh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="card-title">
              <span>
                {selectedPiece.code} · {TYPE_LABELS[selectedPiece.type]}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setSelectedPiece(null)}
              >
                <X size={16} />
              </button>
            </div>
            <div className="kv-grid" style={{ marginBottom: 12 }}>
              <div className="kv-full">
                <div className="kv-label">Dirección</div>
                <div className="kv-value">
                  {selectedPiece.street}, {selectedPiece.neighborhood}
                </div>
              </div>
              <div>
                <div className="kv-label">Estado</div>
                <div className="kv-value">{STATUS_LABELS[selectedPiece.status]}</div>
              </div>
              <div>
                <div className="kv-label">Sección / GPS</div>
                <div className="kv-value">
                  {selectedPiece.electoralSection} · {selectedPiece.lat.toFixed(4)},{' '}
                  {selectedPiece.lng.toFixed(4)}
                </div>
              </div>
            </div>
            {selectedPiece.photos.length > 0 && (
              <div className="photo-grid">
                {selectedPiece.photos.map((ph) => (
                  <div key={ph.id} className="photo-card">
                    <img src={ph.dataUrl} alt={ph.kind} />
                    <div className="photo-meta">
                      <strong>{ph.kind}</strong>
                      <div>{new Date(ph.timestamp).toLocaleString('es-MX')}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
