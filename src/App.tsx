import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  FileSpreadsheet,
  Home,
  ListChecks,
  MapPin,
  Settings,
} from 'lucide-react';
import { AuditAdminTab } from './components/AuditAdminTab';
import { DamageReportTab } from './components/DamageReportTab';
import { DashboardTab } from './components/DashboardTab';
import { InstallBanner } from './components/InstallBanner';
import { LoginScreen } from './components/LoginScreen';
import { MapTab } from './components/MapTab';
import { MonitorView } from './components/MonitorView';
import { FadeContent } from './components/MotionPrimitives';
import { PieceDetailModal } from './components/PieceDetailModal';
import { PieceFormTab } from './components/PieceFormTab';
import { PiecesListTab } from './components/PiecesListTab';
import { SettingsTab } from './components/SettingsTab';
import { ROLE_LABELS } from './legalRules';
import { SEED_CONFIG, SEED_PIECES, SEED_SUPPLIERS } from './seedData';
import { KEYS, idbSet, loadAllData } from './storage';
import {
  clearAuthToken,
  fetchRemoteConfig,
  fetchRemotePieces,
  getAuthToken,
  getServerUrl,
  isServerConfigured,
  loginWithServer,
  resolveActiveServerUrl,
  saveRemoteConfig,
  subscribeToServerEvents,
  syncPendingPieces,
  upsertPieceToCloud,
  upsertUserPresence,
} from './syncService';
import type {
  AppSession,
  CampaignConfig,
  PropagandaPiece,
  ThemeMode,
} from './types';

type TabKey = 'inicio' | 'piezas' | 'mapa' | 'registrar' | 'danos' | 'fiscalizacion' | 'ajustes';

export function App() {
  const [loaded, setLoaded] = useState(false);
  const [pieces, setPieces] = useState<PropagandaPiece[]>([]);
  const [config, setConfig] = useState<CampaignConfig>(SEED_CONFIG);
  const [session, setSession] = useState<AppSession | null>(null);
  const [tab, setTab] = useState<TabKey>('inicio');
  const [prevTab, setPrevTab] = useState<TabKey>('inicio');
  const [onlyAlertsFilter, setOnlyAlertsFilter] = useState(false);
  const [selectedPiece, setSelectedPiece] = useState<PropagandaPiece | null>(null);
  const [monitorMode, setMonitorMode] = useState<boolean>(() => window.location.hash === '#monitor');
  const [toastMsg, setToastMsg] = useState('');
  const [serverReady, setServerReady] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [sessionExpired, setSessionExpired] = useState<boolean>(false);
  const [reloginPass, setReloginPass] = useState('');
  const [reloginErr, setReloginErr] = useState('');
  const [reloginBusy, setReloginBusy] = useState(false);
  const liveCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('app_theme_v1');
    return saved === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('app_theme_v1', theme);
  }, [theme]);

  useEffect(() => {
    loadAllData(SEED_PIECES, SEED_SUPPLIERS, SEED_CONFIG).then(async (data) => {
      setPieces(data.pieces);
      setConfig(data.config);
      setSession(data.session);
      setLoaded(true);

      if (navigator.onLine && isServerConfigured()) {
        await resolveActiveServerUrl();
        setServerReady(true);
        if (getAuthToken('app')) {
          const [remote, remoteCfg] = await Promise.all([
            fetchRemotePieces('app'),
            fetchRemoteConfig('app'),
          ]);
          if (remote && remote.length > 0) {
            setPieces(remote);
            void idbSet(KEYS.PIECES, remote);
          }
          if (remoteCfg) {
            setConfig((prev) => {
              const merged = { ...prev, ...remoteCfg };
              void idbSet(KEYS.CONFIG, merged);
              return merged;
            });
          }
        }
      } else {
        setServerReady(true);
      }
    });
  }, []);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void resolveActiveServerUrl().then(() => {
        setPieces((curr) => {
          const hasPending = curr.some((p) => p.pendingSync);
          if (!hasPending) return curr;
          void syncPendingPieces(curr).then((synced) => {
            setPieces(synced);
            void idbSet(KEYS.PIECES, synced);
            setToastMsg('Señal recuperada: registros sincronizados automáticamente.');
            setTimeout(() => setToastMsg(''), 4000);
          });
          return curr;
        });
      });
    };
    const onOffline = () => setIsOnline(false);
    const onAuthExpired = (ev: Event) => {
      const detail = (ev as CustomEvent<{ scope?: string }>).detail;
      if (!detail?.scope || detail.scope === 'app') {
        setSessionExpired(true);
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('app:auth-expired', onAuthExpired);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('app:auth-expired', onAuthExpired);
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = selectedPiece ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [selectedPiece]);

  // Reportar presencia, pantalla actual y última actividad en tiempo real
  useEffect(() => {
    if (!serverReady || !session?.authenticated || !isOnline || !isServerConfigured()) return;

    const sendHeartbeat = () => {
      const lastPiece = pieces.find(
        (p) => p.history[0]?.actorName === session.userName || p.createdByRole === session.role
      );
      const lat = liveCoordsRef.current?.lat ?? lastPiece?.lat;
      const lng = liveCoordsRef.current?.lng ?? lastPiece?.lng;
      void upsertUserPresence({
        username: session.username ?? session.userName,
        fullName: session.userName,
        role: session.role,
        isOnline: true,
        currentScreen: monitorMode ? 'monitor' : tab,
        activeMaterials: session.activeMaterials ?? [],
        lastLat: lat,
        lastLng: lng,
        lastAction: lastPiece?.history[0]?.action ?? 'En sesión activa',
        updatedAt: new Date().toISOString(),
      });
    };

    let watchId: number | null = null;
    if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const hadCoords = Boolean(liveCoordsRef.current);
          liveCoordsRef.current = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          if (!hadCoords) sendHeartbeat();
        },
        () => {
          // Si el usuario niega GPS, se usa la última pieza como respaldo
        },
        { enableHighAccuracy: true, maximumAge: 15000, timeout: 10000 }
      );
    }

    const handlePageHide = () => {
      const base = getServerUrl();
      const token = getAuthToken('app');
      if (!base || !token || !navigator.sendBeacon) return;
      const payload = JSON.stringify({
        username: session.username ?? session.userName,
        fullName: session.userName,
        role: session.role,
        isOnline: false,
        currentScreen: 'desconectado',
        activeMaterials: [],
        lastAction: 'Cerró la app',
        updatedAt: new Date().toISOString(),
      });
      navigator.sendBeacon(
        `${base}/api/users/presence?token=${encodeURIComponent(token)}`,
        new Blob([payload], { type: 'text/plain' })
      );
    };

    sendHeartbeat();
    const timer = setInterval(sendHeartbeat, 15000);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      clearInterval(timer);
      if (watchId !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchId);
      }
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [serverReady, session, tab, monitorMode, isOnline, pieces]);

  // Escuchar cambios en tiempo real desde el servidor PC
  useEffect(() => {
    if (!serverReady || !session?.authenticated || !isOnline || !isServerConfigured()) return;
    return subscribeToServerEvents({
      onPieces: (remote) => {
        setPieces(remote);
        void idbSet(KEYS.PIECES, remote);
      },
      onConfig: (remoteCfg) => {
        setConfig((prev) => {
          const merged = { ...prev, ...remoteCfg };
          void idbSet(KEYS.CONFIG, merged);
          return merged;
        });
      },
    });
  }, [serverReady, session?.authenticated, isOnline]);

  const navigateTo = (next: TabKey) => {
    if (next !== tab) {
      setPrevTab(tab);
      setTab(next);
    }
  };

  const persistPieces = useCallback((next: PropagandaPiece[]) => {
    setPieces(next);
    void idbSet(KEYS.PIECES, next);
  }, []);

  const handleLogin = (newSession: AppSession) => {
    setSession(newSession);
    setTab('inicio');
    setPrevTab('inicio');
    void idbSet(KEYS.SESSION, newSession);
  };

  const handleLogout = () => {
    if (session?.authenticated && isOnline && isServerConfigured()) {
      void upsertUserPresence({
        username: session.username ?? session.userName,
        fullName: session.userName,
        role: session.role,
        isOnline: false,
        currentScreen: 'desconectado',
        activeMaterials: [],
        lastAction: 'Cerró sesión',
        updatedAt: new Date().toISOString(),
      });
    }
    clearAuthToken('app');
    setSession(null);
    void idbSet(KEYS.SESSION, null);
  };

  const handleFinishWork = () => {
    if (!session) return;
    const updated: AppSession = {
      ...session,
      activeMaterials: undefined,
      volantesInitial: undefined,
    };
    setSession(updated);
    setTab('inicio');
    void idbSet(KEYS.SESSION, updated);
  };

  const handleSaveNewPiece = (piece: PropagandaPiece) => {
    const initialList = [piece, ...pieces];
    persistPieces(initialList);
    setOnlyAlertsFilter(false);
    setSelectedPiece(null);
    setTab('inicio');
    setToastMsg(`Registro ${piece.code} enviado correctamente.`);
    setTimeout(() => setToastMsg(''), 4000);

    if (isOnline && isServerConfigured()) {
      void upsertPieceToCloud(piece).then((synced) => {
        setPieces((curr) => {
          const next = curr.map((p) => (p.id === synced.id ? synced : p));
          void idbSet(KEYS.PIECES, next);
          return next;
        });
      });
    }
  };

  const handleUpdatePiece = (updated: PropagandaPiece) => {
    const next = pieces.map((p) => (p.id === updated.id ? updated : p));
    persistPieces(next);
    setSelectedPiece(updated);

    if (isOnline && isServerConfigured()) {
      void upsertPieceToCloud(updated).then((synced) => {
        setPieces((curr) => {
          const merged = curr.map((p) => (p.id === synced.id ? synced : p));
          void idbSet(KEYS.PIECES, merged);
          return merged;
        });
      });
    }
  };

  const handleSyncPending = () => {
    if (!isOnline) return;
    void syncPendingPieces(pieces).then((syncedList) => {
      persistPieces(syncedList);
    });
  };

  const handleUpdateConfig = (next: CampaignConfig) => {
    setConfig(next);
    void idbSet(KEYS.CONFIG, next);
    if (isOnline && isServerConfigured() && getAuthToken('app')) {
      void saveRemoteConfig(next, 'app');
    }
  };

  const handleRenewSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setReloginErr('');
    setReloginBusy(true);
    const uname = session.username ?? session.userName;
    const res = await loginWithServer(uname, reloginPass, 'app');
    setReloginBusy(false);
    if (!res.ok) {
      setReloginErr(res.error || 'Contraseña incorrecta.');
      return;
    }
    setSessionExpired(false);
    setReloginPass('');
    const synced = await syncPendingPieces(pieces, 'app');
    const remote = await fetchRemotePieces('app');
    const finalList = remote && remote.length > 0 ? remote : synced;
    persistPieces(finalList);
    setToastMsg('Sesión renovada y piezas pendientes sincronizadas.');
    setTimeout(() => setToastMsg(''), 4000);
  };

  if (!loaded) {
    return (
      <div className="app-shell" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div className="card">Cargando expediente...</div>
      </div>
    );
  }

  const needsBrigadistaMaterial =
    session?.authenticated &&
    session.role === 'brigadista' &&
    (!session.activeMaterials || session.activeMaterials.length === 0);

  if (!session?.authenticated || needsBrigadistaMaterial) {
    const activeUserAccount = needsBrigadistaMaterial
      ? {
          id: 'active',
          username: session.username ?? 'brigadista',
          fullName: session.userName,
          role: session.role,
        }
      : null;

    return (
      <LoginScreen
        campaignName={config.campaignName}
        initialUser={activeUserAccount}
        onLogin={handleLogin}
        onFullLogout={handleLogout}
      />
    );
  }

  const isBrigadista = session.role === 'brigadista';
  const pendingSyncCount = pieces.filter((p) => p.pendingSync).length;

  const openMonitor = () => {
    window.location.hash = '#monitor';
    setMonitorMode(true);
  };

  const exitMonitor = () => {
    window.location.hash = '';
    setMonitorMode(false);
  };

  if (monitorMode && !isBrigadista) {
    return (
      <>
        <MonitorView
          pieces={pieces}
          config={config}
          onUpdatePieces={persistPieces}
          onSelectPiece={(p) => setSelectedPiece(p)}
          onExitMonitor={exitMonitor}
        />
        {selectedPiece && (
          <PieceDetailModal
            piece={selectedPiece}
            session={session}
            isOnline={isOnline}
            onClose={() => setSelectedPiece(null)}
            onUpdatePiece={handleUpdatePiece}
          />
        )}
      </>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar no-print">
        <div>
          <h1 className="topbar-title">{config.campaignName}</h1>
          <div className="topbar-sub">
            {session.userName} · {ROLE_LABELS[session.role]}
          </div>
        </div>
      </header>

      <main className="main-content">
        {tab !== 'mapa' && <InstallBanner />}
        {toastMsg && (
          <div className="alert-box alert-success" style={{ justifyContent: 'space-between' }}>
            <span>{toastMsg}</span>
          </div>
        )}
        {tab === 'inicio' && (
          <FadeContent>
            <DashboardTab
              pieces={pieces}
              config={config}
              role={session.role}
              activeMaterials={session.activeMaterials}
              volantesInitial={session.volantesInitial}
              sessionStartedAt={session.sessionStartedAt}
              isOnline={isOnline}
              onGoToNew={() => navigateTo('registrar')}
              onGoToAlerts={() => {
                setOnlyAlertsFilter(true);
                navigateTo('piezas');
              }}
              onGoToDamage={() => navigateTo('danos')}
              onOpenMonitor={openMonitor}
              onSyncPending={handleSyncPending}
              onFinishWork={handleFinishWork}
            />
          </FadeContent>
        )}

        {tab === 'piezas' && (
          <PiecesListTab
            key={onlyAlertsFilter ? 'alerts' : 'all'}
            pieces={pieces}
            initialOnlyAlerts={onlyAlertsFilter}
            hideFinancials={isBrigadista}
            onSelectPiece={(p) => setSelectedPiece(p)}
          />
        )}

        {tab === 'mapa' && (
          <MapTab
            pieces={pieces}
            isOnline={isOnline}
            onOpenDetail={(p) => setSelectedPiece(p)}
          />
        )}

        {tab === 'registrar' && (
          <PieceFormTab
            existingPieces={pieces}
            config={config}
            session={session}
            isOnline={isOnline}
            onBack={() => setTab(prevTab === 'registrar' ? 'inicio' : prevTab)}
            onSavePiece={handleSaveNewPiece}
            onOpenExisting={(p) => {
              setTab('piezas');
              setSelectedPiece(p);
            }}
          />
        )}

        {tab === 'danos' && (
          <DamageReportTab
            pieces={pieces}
            session={session}
            isOnline={isOnline}
            onUpdatePiece={handleUpdatePiece}
          />
        )}

        {tab === 'fiscalizacion' && !isBrigadista && (
          <AuditAdminTab
            pieces={pieces}
            config={config}
            onUpdateConfig={handleUpdateConfig}
          />
        )}

        {tab === 'ajustes' && (
          <SettingsTab
            session={session}
            theme={theme}
            isOnline={isOnline}
            pendingSyncCount={pendingSyncCount}
            onToggleTheme={setTheme}
            onSyncPending={handleSyncPending}
            onLogout={handleLogout}
          />
        )}
      </main>

      <nav className="bottom-nav no-print" aria-label="Navegación principal">
        <button
          className={`nav-btn ${tab === 'inicio' ? 'active' : ''}`}
          onClick={() => navigateTo('inicio')}
        >
          <Home size={20} />
          <span>Inicio</span>
        </button>
        <button
          className={`nav-btn ${tab === 'piezas' ? 'active' : ''}`}
          onClick={() => {
            setOnlyAlertsFilter(false);
            navigateTo('piezas');
          }}
        >
          <ListChecks size={20} />
          <span>Piezas</span>
        </button>
        <button
          className={`nav-btn ${tab === 'mapa' ? 'active' : ''}`}
          onClick={() => navigateTo('mapa')}
        >
          <MapPin size={20} />
          <span>Mapa</span>
        </button>
        {isBrigadista ? (
          <button
            className={`nav-btn ${tab === 'danos' ? 'active' : ''}`}
            onClick={() => navigateTo('danos')}
          >
            <AlertTriangle size={20} />
            <span>Daños</span>
          </button>
        ) : (
          <button
            className={`nav-btn ${tab === 'fiscalizacion' ? 'active' : ''}`}
            onClick={() => navigateTo('fiscalizacion')}
          >
            <FileSpreadsheet size={20} />
            <span>Datos</span>
          </button>
        )}
        <button
          className={`nav-btn ${tab === 'ajustes' ? 'active' : ''}`}
          onClick={() => navigateTo('ajustes')}
        >
          <Settings size={20} />
          <span>Ajustes</span>
        </button>
      </nav>

      {selectedPiece && (
        <PieceDetailModal
          piece={selectedPiece}
          session={session}
          isOnline={isOnline}
          onClose={() => setSelectedPiece(null)}
          onUpdatePiece={handleUpdatePiece}
        />
      )}

      {isOnline && (sessionExpired || !getAuthToken('app')) && (
        <div
          className="modal-backdrop"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 2000,
          }}
        >
          <form
            className="card"
            onSubmit={handleRenewSession}
            style={{ width: '100%', maxWidth: 380, margin: 0 }}
          >
            <div className="card-title">Sesión expirada</div>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
              {pendingSyncCount > 0
                ? `Sesión expirada, inicia sesión para sincronizar tus ${pendingSyncCount} piezas pendientes. Tus borradores siguen guardados.`
                : 'Sesión expirada, inicia sesión para continuar sincronizando en tiempo real.'}
            </p>
            <div className="field">
              <label>Usuario</label>
              <input
                className="input"
                type="text"
                readOnly
                value={session.username ?? session.userName}
              />
            </div>
            <div className="field">
              <label>Contraseña</label>
              <input
                className="input"
                type="password"
                autoFocus
                required
                placeholder="Ingresa tu contraseña"
                value={reloginPass}
                onChange={(e) => setReloginPass(e.target.value)}
              />
            </div>
            {reloginErr && (
              <div style={{ fontSize: 12, color: 'var(--danger)', marginBottom: 10 }}>
                {reloginErr}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-outline"
                style={{ flex: 1 }}
                onClick={handleLogout}
              >
                Cambiar cuenta
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                style={{ flex: 1 }}
                disabled={reloginBusy}
              >
                {reloginBusy ? 'Validando...' : 'Renovar sesión'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default App;
