import { isSupabaseConfigured, supabase } from './supabaseClient';
import type { PropagandaPiece, SupportTicket, UserPresence } from './types';

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mime = header.match(/:(.*?);/)?.[1] ?? 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

async function uploadPhotoIfNeeded(
  pieceId: string,
  photoId: string,
  dataUrl: string
): Promise<string> {
  if (!supabase || !dataUrl.startsWith('data:image/')) return dataUrl;
  const path = `${pieceId}/${photoId}.jpg`;
  const blob = dataUrlToBlob(dataUrl);
  const { error } = await supabase.storage
    .from('evidencias')
    .upload(path, blob, { upsert: true, contentType: blob.type });
  if (error) return dataUrl;
  const { data } = supabase.storage.from('evidencias').getPublicUrl(path);
  return data.publicUrl || dataUrl;
}

/** Sube una pieza (y sus fotos en base64 al bucket) a Supabase */
export async function upsertPieceToCloud(piece: PropagandaPiece): Promise<PropagandaPiece> {
  if (!isSupabaseConfigured || !supabase) return piece;

  const uploadedPhotos = await Promise.all(
    piece.photos.map(async (ph) => ({
      ...ph,
      dataUrl: await uploadPhotoIfNeeded(piece.id, ph.id, ph.dataUrl),
    }))
  );

  const permitPhotoUrl = piece.permitPhotoUrl
    ? await uploadPhotoIfNeeded(piece.id, 'permiso', piece.permitPhotoUrl)
    : undefined;

  const cleanPiece: PropagandaPiece = {
    ...piece,
    photos: uploadedPhotos,
    permitPhotoUrl,
    pendingSync: false,
  };

  const { error } = await supabase.from('propaganda_pieces').upsert({
    id: cleanPiece.id,
    code: cleanPiece.code,
    data: cleanPiece,
    updated_at: cleanPiece.updatedAt,
  });

  if (error) {
    return { ...piece, pendingSync: true };
  }
  return cleanPiece;
}

/** Descarga piezas desde Supabase cuando hay conexión */
export async function fetchRemotePieces(): Promise<PropagandaPiece[] | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('propaganda_pieces')
    .select('data')
    .order('updated_at', { ascending: false });
  if (error || !data) return null;
  return data.map((row) => row.data as PropagandaPiece);
}

/** Sincroniza todas las piezas pendientes en cola offline */
export async function syncPendingPieces(pieces: PropagandaPiece[]): Promise<PropagandaPiece[]> {
  if (!isSupabaseConfigured || !supabase) {
    return pieces.map((p) => (p.pendingSync ? { ...p, pendingSync: false } : p));
  }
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

/** Envía un ticket de soporte a Supabase si está configurado */
export async function saveSupportTicketToCloud(ticket: SupportTicket): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  await supabase.from('support_tickets').upsert({
    id: ticket.id,
    category: ticket.category,
    description: ticket.description,
    user_name: ticket.userName,
    role: ticket.role,
    status: ticket.status,
    created_at: ticket.createdAt,
  });
}

/** Descarga todos los tickets de soporte desde Supabase */
export async function fetchRemoteTickets(): Promise<SupportTicket[] | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('support_tickets')
    .select('*')
    .order('created_at', { ascending: false });
  if (error || !data) return null;
  return data.map((row) => ({
    id: String(row.id),
    category: row.category as SupportTicket['category'],
    description: String(row.description),
    createdAt: String(row.created_at),
    userName: String(row.user_name),
    role: row.role as SupportTicket['role'],
    status: 'enviado',
  }));
}

/** Reporta estado, pantalla actual y última ubicación del usuario a Supabase */
export async function upsertUserPresence(presence: UserPresence): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  await supabase.from('user_sessions').upsert({
    username: presence.username,
    full_name: presence.fullName,
    role: presence.role,
    is_online: presence.isOnline,
    current_screen: presence.currentScreen,
    active_materials: presence.activeMaterials,
    last_lat: presence.lastLat ?? null,
    last_lng: presence.lastLng ?? null,
    last_action: presence.lastAction ?? null,
    updated_at: presence.updatedAt,
  });
}

/** Descarga la lista de usuarios conectados y su última actividad */
export async function fetchRemoteUsers(): Promise<UserPresence[] | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('user_sessions')
    .select('*')
    .order('updated_at', { ascending: false });
  if (error || !data) return null;
  return data.map((row) => ({
    username: String(row.username),
    fullName: String(row.full_name),
    role: String(row.role),
    isOnline: Boolean(row.is_online),
    currentScreen: String(row.current_screen),
    activeMaterials: Array.isArray(row.active_materials) ? (row.active_materials as string[]) : [],
    lastLat: typeof row.last_lat === 'number' ? row.last_lat : undefined,
    lastLng: typeof row.last_lng === 'number' ? row.last_lng : undefined,
    lastAction: row.last_action ? String(row.last_action) : undefined,
    updatedAt: String(row.updated_at),
  }));
}
