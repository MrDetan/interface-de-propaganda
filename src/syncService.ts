import type { PropagandaPiece, SupportTicket, UserPresence } from './types';

const SERVER_URL_KEY = 'pc_server_url_v1';

export function getServerUrl(): string {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const fromParam = params.get('server')?.trim();
    if (fromParam) {
      const clean = fromParam.replace(/\/+$/, '');
      localStorage.setItem(SERVER_URL_KEY, clean);
      params.delete('server');
      const nextQuery = params.toString();
      const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
      return clean;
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

export async function upsertPieceToCloud(piece: PropagandaPiece): Promise<PropagandaPiece> {
  const base = getServerUrl();
  if (!base) return piece;
  try {
    const res = await fetch(`${base}/api/pieces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(piece),
    });
    if (!res.ok) return { ...piece, pendingSync: true };
    const saved = (await res.json()) as PropagandaPiece;
    return hydratePhotos(saved, base);
  } catch {
    return { ...piece, pendingSync: true };
  }
}

export async function fetchRemotePieces(): Promise<PropagandaPiece[] | null> {
  const base = getServerUrl();
  if (!base) return null;
  try {
    const res = await fetch(`${base}/api/pieces`);
    if (!res.ok) return null;
    const list = (await res.json()) as PropagandaPiece[];
    return list.map((p) => hydratePhotos(p, base));
  } catch {
    return null;
  }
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
  const base = getServerUrl();
  if (!base) return null;
  try {
    const res = await fetch(`${base}/api/users`);
    if (!res.ok) return null;
    return (await res.json()) as UserPresence[];
  } catch {
    return null;
  }
}

export function subscribeToServerEvents(handlers: {
  onPieces?: (pieces: PropagandaPiece[]) => void;
  onUsers?: (users: UserPresence[]) => void;
  onTickets?: (tickets: SupportTicket[]) => void;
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

  return () => es.close();
}
