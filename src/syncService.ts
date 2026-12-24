import type { PropagandaPiece, SupportTicket, UserAccount, UserPresence } from './types';

const SERVER_URL_KEY = 'pc_server_url_v1';
const DISCOVERY_GIST_URL =
  'https://gist.githubusercontent.com/MrDetan/06c05ae97551ae8bead964a16730e223/raw/server.json';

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

export function isServerConfigured(): boolean {
  return Boolean(getServerUrl());
}

function hydratePhotos(piece: PropagandaPiece, baseUrl: string): PropagandaPiece {
  const fix = (url?: string) => (url && url.startsWith('/evidencias/') ? `${baseUrl}${url}` : url);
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
  init?: RequestInit
): Promise<{ res: Response; base: string } | null> {
  const firstBase = getServerUrl();
  if (!firstBase) return null;
  try {
    const res = await fetch(`${firstBase}${path}`, init);
    if (res.ok) return { res, base: firstBase };
  } catch {
    // Reintentar tras actualizar dirección desde Gist (por si la PC reinició el túnel)
  }
  const refreshedBase = await resolveActiveServerUrl();
  if (!refreshedBase || refreshedBase === firstBase) return null;
  try {
    const res2 = await fetch(`${refreshedBase}${path}`, init);
    if (res2.ok) return { res: res2, base: refreshedBase };
  } catch {
    return null;
  }
  return null;
}

export async function upsertPieceToCloud(piece: PropagandaPiece): Promise<PropagandaPiece> {
  const out = await fetchWithAutoDiscovery('/api/pieces', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(piece),
  });
  if (!out) return { ...piece, pendingSync: true };
  const saved = (await out.res.json()) as PropagandaPiece;
  return hydratePhotos(saved, out.base);
}

export async function fetchRemotePieces(): Promise<PropagandaPiece[] | null> {
  const out = await fetchWithAutoDiscovery('/api/pieces');
  if (!out) return null;
  const list = (await out.res.json()) as PropagandaPiece[];
  return list.map((p) => hydratePhotos(p, out.base));
}

export async function syncPendingPieces(pieces: PropagandaPiece[]): Promise<PropagandaPiece[]> {
  const base = getServerUrl();
  if (!base) return pieces.map((p) => (p.pendingSync ? { ...p, pendingSync: false } : p));
  const result: PropagandaPiece[] = [];
  for (const p of pieces) {
    if (p.pendingSync) {
      result.push(await upsertPieceToCloud(p));
    } else {
      result.push(p);
    }
  }
  return result;
}

export async function saveSupportTicketToCloud(ticket: SupportTicket): Promise<void> {
  const base = getServerUrl();
  if (!base) return;
  try {
    await fetch(`${base}/api/tickets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ticket),
    });
  } catch {
    // Se conserva localmente si el servidor PC está apagado
  }
}

export async function fetchRemoteTickets(): Promise<SupportTicket[] | null> {
  const base = getServerUrl();
  if (!base) return null;
  try {
    const res = await fetch(`${base}/api/tickets`);
    if (!res.ok) return null;
    return (await res.json()) as SupportTicket[];
  } catch {
    return null;
  }
}

export async function upsertUserPresence(presence: UserPresence): Promise<void> {
  const base = getServerUrl();
  if (!base) return;
  try {
    await fetch(`${base}/api/users/presence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(presence),
    });
  } catch {
    // Ignorar si el servidor está apagado
  }
}

export async function fetchRemoteUsers(): Promise<UserPresence[] | null> {
  const out = await fetchWithAutoDiscovery('/api/users');
  if (!out) return null;
  return (await out.res.json()) as UserPresence[];
}

export async function fetchRemoteAccounts(): Promise<UserAccount[] | null> {
  const out = await fetchWithAutoDiscovery('/api/accounts');
  if (!out) return null;
  return (await out.res.json()) as UserAccount[];
}

export async function saveRemoteAccount(account: Omit<UserAccount, 'id'> & { id?: string }): Promise<UserAccount | null> {
  const out = await fetchWithAutoDiscovery('/api/accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(account),
  });
  if (!out) return null;
  return (await out.res.json()) as UserAccount;
}

export async function deleteRemoteAccount(id: string): Promise<boolean> {
  const out = await fetchWithAutoDiscovery(`/api/accounts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return Boolean(out);
}

export async function triggerRemoteBackup(): Promise<{ ok: boolean; file?: string; error?: string }> {
  const out = await fetchWithAutoDiscovery('/api/backup', { method: 'POST' });
  if (!out) return { ok: false, error: 'Servidor sin conexión' };
  return (await out.res.json()) as { ok: boolean; file?: string; error?: string };
}

export function subscribeToServerEvents(handlers: {
  onPieces?: (pieces: PropagandaPiece[]) => void;
  onUsers?: (users: UserPresence[]) => void;
  onTickets?: (tickets: SupportTicket[]) => void;
  onAccounts?: (accounts: UserAccount[]) => void;
}): () => void {
  const base = getServerUrl();
  if (!base || typeof EventSource === 'undefined') return () => {};

  const es = new EventSource(`${base}/api/events`);
  es.addEventListener('pieces', (ev) => {
    try {
      const list = JSON.parse((ev as MessageEvent).data) as PropagandaPiece[];
      handlers.onPieces?.(list.map((p) => hydratePhotos(p, base)));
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
      handlers.onAccounts?.(JSON.parse((ev as MessageEvent).data) as UserAccount[]);
    } catch {
      // ignore
    }
  });

  return () => es.close();
}
