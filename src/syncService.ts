import type { CampaignConfig, PropagandaPiece, SupportTicket, UserAccount, UserPresence } from './types';

export type AuthScope = 'app' | 'admin';

const SERVER_URL_KEY = 'pc_server_url_v1';
const TOKEN_KEYS: Record<AuthScope, string> = {
  app: 'app_auth_token_v1',
  admin: 'admin_auth_token_v1',
};

const DISCOVERY_GIST_URL =
  'https://gist.githubusercontent.com/MrDetan/06c05ae97551ae8bead964a16730e223/raw/server.json';

export function getAuthToken(scope: AuthScope = 'app'): string | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEYS[scope]);
}

export function setAuthToken(token: string, scope: AuthScope = 'app'): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(TOKEN_KEYS[scope], token);
}

export function clearAuthToken(scope: AuthScope = 'app'): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(TOKEN_KEYS[scope]);
}

export function getServerUrl(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return 'http://localhost:3001';
    }
  }
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(SERVER_URL_KEY) : null;
  if (saved !== null) return saved.trim().replace(/\/+$/, '');
  return 'http://localhost:3001';
}

export function setServerUrl(url: string): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(SERVER_URL_KEY, url.trim().replace(/\/+$/, ''));
}

export function isServerConfigured(): boolean {
  return Boolean(getServerUrl());
}

/** Obtiene automáticamente la dirección activa del servidor PC desde el Gist */
export async function resolveActiveServerUrl(): Promise<string> {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return 'http://localhost:3001';
    }
  }
  try {
    const res = await fetch(`${DISCOVERY_GIST_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { serverUrl?: string };
      if (data.serverUrl?.trim()) {
        setServerUrl(data.serverUrl);
        return getServerUrl();
      }
    }
  } catch {
    // Usar última dirección guardada si no hay red
  }
  return getServerUrl();
}

function hydratePhotos(piece: PropagandaPiece, baseUrl: string, scope: AuthScope): PropagandaPiece {
  const token = getAuthToken(scope);
  const fix = (url?: string) => {
    if (!url || !url.startsWith('/evidencias/')) return url;
    const qs = token ? `?token=${encodeURIComponent(token)}` : '';
    return `${baseUrl}${url}${qs}`;
  };
  return {
    ...piece,
    permitPhotoUrl: fix(piece.permitPhotoUrl),
    photos: piece.photos.map((ph) => ({
      ...ph,
      dataUrl: fix(ph.dataUrl) ?? ph.dataUrl,
    })),
  };
}

async function fetchWithAutoDiscovery(
  path: string,
  init?: RequestInit,
  scope: AuthScope = 'app'
): Promise<{ res: Response; base: string } | null> {
  const token = getAuthToken(scope);
  const headers = new Headers(init?.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const reqInit: RequestInit = { ...init, headers };

  const firstBase = getServerUrl();
  if (!firstBase) return null;
  const notifyIfExpired = (res: Response) => {
    if (res.status === 401 && path !== '/api/auth/login' && typeof window !== 'undefined') {
      clearAuthToken(scope);
      window.dispatchEvent(new CustomEvent('app:auth-expired', { detail: { scope } }));
    }
  };
  try {
    const res = await fetch(`${firstBase}${path}`, reqInit);
    notifyIfExpired(res);
    if (res.ok || res.status === 401 || res.status === 403 || res.status === 429) {
      return { res, base: firstBase };
    }
  } catch {
    // Reintentar tras actualizar dirección desde Gist
  }

  const refreshedBase = await resolveActiveServerUrl();
  if (!refreshedBase || refreshedBase === firstBase) return null;
  try {
    const res2 = await fetch(`${refreshedBase}${path}`, reqInit);
    notifyIfExpired(res2);
    return { res: res2, base: refreshedBase };
  } catch {
    return null;
  }
}

export interface LoginResult {
  ok: boolean;
  error?: string;
  user?: {
    id: string;
    username: string;
    fullName: string;
    role: 'brigadista' | 'coordinacion' | 'admin';
  };
}

const DEVICE_ID_KEY = 'app_device_id_v1';

export function getOrCreateDeviceId(): string {
  if (typeof localStorage === 'undefined') return 'web-device';
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

export function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Dispositivo';
  const ua = navigator.userAgent || '';
  const os = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
    ? 'iOS'
    : /Windows/i.test(ua)
    ? 'Windows'
    : /Mac/i.test(ua)
    ? 'Mac'
    : 'Navegador';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome/i.test(ua)
    ? 'Chrome'
    : /Safari/i.test(ua)
    ? 'Safari'
    : /Firefox/i.test(ua)
    ? 'Firefox'
    : 'Web';
  return `${os} · ${browser}`;
}

export async function loginWithServer(
  username: string,
  password: string,
  scope: AuthScope = 'app'
): Promise<LoginResult> {
  await resolveActiveServerUrl();
  const out = await fetchWithAutoDiscovery(
    '/api/auth/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username,
        password,
        deviceId: getOrCreateDeviceId(),
        deviceLabel: getDeviceLabel(),
      }),
    },
    scope
  );
  if (!out) {
    return {
      ok: false,
      error: 'No se pudo conectar con el servidor de la PC. Verifica que esté encendido.',
    };
  }
  const body = (await out.res.json().catch(() => ({}))) as {
    token?: string;
    user?: LoginResult['user'];
    error?: string;
  };
  if (!out.res.ok || !body.token || !body.user) {
    return { ok: false, error: body.error || 'Usuario o contraseña incorrectos.' };
  }
  setAuthToken(body.token, scope);
  return { ok: true, user: body.user };
}

export async function upsertPieceToCloud(
  piece: PropagandaPiece,
  scope: AuthScope = 'app'
): Promise<PropagandaPiece> {
  const out = await fetchWithAutoDiscovery(
    '/api/pieces',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(piece),
    },
    scope
  );
  if (!out || !out.res.ok) return { ...piece, pendingSync: true };
  const saved = (await out.res.json()) as PropagandaPiece;
  return hydratePhotos(saved, out.base, scope);
}

export async function fetchRemotePieces(scope: AuthScope = 'app'): Promise<PropagandaPiece[] | null> {
  const out = await fetchWithAutoDiscovery('/api/pieces', undefined, scope);
  if (!out || !out.res.ok) return null;
  const list = (await out.res.json()) as PropagandaPiece[];
  return list.map((p) => hydratePhotos(p, out.base, scope));
}

export async function syncPendingPieces(
  pieces: PropagandaPiece[],
  scope: AuthScope = 'app'
): Promise<PropagandaPiece[]> {
  if (!isServerConfigured()) return pieces;
  const result: PropagandaPiece[] = [];
  for (const p of pieces) {
    if (p.pendingSync) {
      result.push(await upsertPieceToCloud(p, scope));
    } else {
      result.push(p);
    }
  }
  return result;
}

export async function saveSupportTicketToCloud(
  ticket: SupportTicket,
  scope: AuthScope = 'app'
): Promise<void> {
  await fetchWithAutoDiscovery(
    '/api/tickets',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ticket),
    },
    scope
  );
}

export async function fetchRemoteTickets(scope: AuthScope = 'app'): Promise<SupportTicket[] | null> {
  const out = await fetchWithAutoDiscovery('/api/tickets', undefined, scope);
  if (!out || !out.res.ok) return null;
  return (await out.res.json()) as SupportTicket[];
}

export async function upsertUserPresence(
  presence: UserPresence,
  scope: AuthScope = 'app'
): Promise<void> {
  await fetchWithAutoDiscovery(
    '/api/users/presence',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(presence),
    },
    scope
  );
}

export async function fetchRemoteUsers(scope: AuthScope = 'admin'): Promise<UserPresence[] | null> {
  const out = await fetchWithAutoDiscovery('/api/users', undefined, scope);
  if (!out || !out.res.ok) return null;
  return (await out.res.json()) as UserPresence[];
}

export async function fetchRemoteAccounts(
  scope: AuthScope = 'admin'
): Promise<Omit<UserAccount, 'password'>[] | null> {
  const out = await fetchWithAutoDiscovery('/api/accounts', undefined, scope);
  if (!out || !out.res.ok) return null;
  return (await out.res.json()) as Omit<UserAccount, 'password'>[];
}

export async function saveRemoteAccount(
  account: Omit<UserAccount, 'id'> & { id?: string },
  scope: AuthScope = 'admin'
): Promise<Omit<UserAccount, 'password'> | null> {
  const out = await fetchWithAutoDiscovery(
    '/api/accounts',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(account),
    },
    scope
  );
  if (!out || !out.res.ok) return null;
  return (await out.res.json()) as Omit<UserAccount, 'password'>;
}

export async function deleteRemoteAccount(
  id: string,
  scope: AuthScope = 'admin'
): Promise<boolean> {
  const out = await fetchWithAutoDiscovery(
    `/api/accounts/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    scope
  );
  return Boolean(out && out.res.ok);
}

export async function allowAdditionalDevice(
  id: string,
  scope: AuthScope = 'admin'
): Promise<boolean> {
  const out = await fetchWithAutoDiscovery(
    `/api/accounts/${encodeURIComponent(id)}/allow-device`,
    { method: 'POST' },
    scope
  );
  return Boolean(out && out.res.ok);
}

export async function unlinkAccountDevice(
  id: string,
  scope: AuthScope = 'admin'
): Promise<boolean> {
  const out = await fetchWithAutoDiscovery(
    `/api/accounts/${encodeURIComponent(id)}/unlink-device`,
    { method: 'POST' },
    scope
  );
  return Boolean(out && out.res.ok);
}

export async function changeOwnPassword(
  currentPassword: string,
  newPassword: string,
  scope: AuthScope = 'app'
): Promise<{ ok: boolean; error?: string }> {
  const out = await fetchWithAutoDiscovery(
    '/api/auth/change-password',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    },
    scope
  );
  if (!out) return { ok: false, error: 'Sin conexión con el servidor PC.' };
  const body = (await out.res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!out.res.ok) return { ok: false, error: body.error || 'No se pudo cambiar la contraseña.' };
  return { ok: true };
}

export async function triggerRemoteBackup(
  scope: AuthScope = 'admin'
): Promise<{ ok: boolean; file?: string; error?: string }> {
  const out = await fetchWithAutoDiscovery('/api/backup', { method: 'POST' }, scope);
  if (!out || !out.res.ok) return { ok: false, error: 'Servidor sin conexión o no autorizado' };
  return (await out.res.json()) as { ok: boolean; file?: string; error?: string };
}

export async function fetchRemoteConfig(
  scope: AuthScope = 'app'
): Promise<Partial<CampaignConfig> | null> {
  const out = await fetchWithAutoDiscovery('/api/config', undefined, scope);
  if (!out || !out.res.ok) return null;
  return (await out.res.json()) as Partial<CampaignConfig>;
}

export async function saveRemoteConfig(
  config: Partial<CampaignConfig>,
  scope: AuthScope = 'admin'
): Promise<Partial<CampaignConfig> | null> {
  const out = await fetchWithAutoDiscovery(
    '/api/config',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    },
    scope
  );
  if (!out || !out.res.ok) return null;
  return (await out.res.json()) as Partial<CampaignConfig>;
}

export async function openSupportWhatsApp(params: {
  type: 'forgot' | 'support';
  user?: string;
  role?: string;
}): Promise<boolean> {
  const base = (await resolveActiveServerUrl()) || getServerUrl();
  if (!base) return false;
  const qs = new URLSearchParams({
    type: params.type,
    user: params.user || '',
    role: params.role || '',
  });
  window.open(`${base}/api/support/whatsapp?${qs.toString()}`, '_blank', 'noopener,noreferrer');
  return true;
}

export async function downloadFinanzasZip(
  scope: AuthScope = 'app'
): Promise<{ ok: boolean; error?: string }> {
  const out = await fetchWithAutoDiscovery('/api/export/finanzas-zip', undefined, scope);
  if (!out || !out.res.ok) {
    return { ok: false, error: 'No se pudo descargar el paquete ZIP del servidor.' };
  }
  const blob = await out.res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `expediente_finanzas_${new Date().toISOString().slice(0, 10)}.zip`;
  a.click();
  URL.revokeObjectURL(url);
  return { ok: true };
}

export function subscribeToServerEvents(
  handlers: {
    onPieces?: (pieces: PropagandaPiece[]) => void;
    onUsers?: (users: UserPresence[]) => void;
    onTickets?: (tickets: SupportTicket[]) => void;
    onAccounts?: (accounts: Omit<UserAccount, 'password'>[]) => void;
    onConfig?: (config: Partial<CampaignConfig>) => void;
  },
  scope: AuthScope = 'app'
): () => void {
  const base = getServerUrl();
  const token = getAuthToken(scope);
  if (!base || !token || typeof EventSource === 'undefined') return () => {};

  const es = new EventSource(`${base}/api/events?token=${encodeURIComponent(token)}`);
  es.addEventListener('pieces', (ev) => {
    try {
      const list = JSON.parse((ev as MessageEvent).data) as PropagandaPiece[];
      handlers.onPieces?.(list.map((p) => hydratePhotos(p, base, scope)));
    } catch {
      // ignore parse error
    }
  });
  es.addEventListener('users', (ev) => {
    try {
      handlers.onUsers?.(JSON.parse((ev as MessageEvent).data) as UserPresence[]);
    } catch {
      // ignore
    }
  });
  es.addEventListener('tickets', (ev) => {
    try {
      handlers.onTickets?.(JSON.parse((ev as MessageEvent).data) as SupportTicket[]);
    } catch {
      // ignore
    }
  });
  es.addEventListener('accounts', (ev) => {
    try {
      handlers.onAccounts?.(JSON.parse((ev as MessageEvent).data) as Omit<UserAccount, 'password'>[]);
    } catch {
      // ignore
    }
  });
  es.addEventListener('config', (ev) => {
    try {
      handlers.onConfig?.(JSON.parse((ev as MessageEvent).data) as Partial<CampaignConfig>);
    } catch {
      // ignore
    }
  });

  return () => es.close();
}
