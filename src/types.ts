export type UserRole = 'brigadista' | 'coordinacion';

export type PropagandaType =
  | 'barda'
  | 'lona'
  | 'espectacular'
  | 'microperforado'
  | 'mampara'
  | 'volanteo'
  | 'otro';

export type PieceStatus =
  | 'propuesta'
  | 'aprobada_juridico'
  | 'rechazada'
  | 'asignada_proveedor'
  | 'colocada'
  | 'danada_sustituida'
  | 'retirada';

export type ElectoralStage =
  | 'precampana'
  | 'intercampana'
  | 'campana'
  | 'veda'
  | 'retiro';

export type LocationCategory =
  | 'propiedad_privada'
  | 'espacio_permitido'
  | 'equipamiento_urbano'
  | 'carretero_ferroviario'
  | 'accidente_geografico'
  | 'monumento_historico'
  | 'edificio_publico';

export interface PhotoEvidence {
  id: string;
  kind: 'antes' | 'colocada' | 'danada' | 'despues_retiro' | 'permiso';
  dataUrl: string;
  timestamp: string;
  lat?: number;
  lng?: number;
  note?: string;
}

export interface HistoryEntry {
  id: string;
  timestamp: string;
  actorRole: UserRole;
  actorName: string;
  action: string;
  fromStatus?: PieceStatus;
  toStatus?: PieceStatus;
  note?: string;
  incidentType?: 'vandalismo' | 'sobreposicion' | 'deterioro' | 'otro';
}

export interface PropagandaPiece {
  id: string;
  code: string;
  type: PropagandaType;
  status: PieceStatus;
  stage: ElectoralStage;
  // Ubicación
  street: string;
  neighborhood: string;
  electoralSection: string;
  lat: number;
  lng: number;
  locationCategory: LocationCategory;
  // Propiedad privada
  isPrivateProperty: boolean;
  ownerName?: string;
  ownerPhone?: string;
  permitAttached: boolean;
  permitPhotoUrl?: string;
  // Cumplimiento LGIPE / INE
  partyIdentified: boolean;
  materialCompliantArt209: boolean; // reciclable, biodegradable, sin tóxicos
  idIne?: string;
  idIneVisible?: boolean;
  // Medidas y fiscalización
  heightM: number;
  widthM: number;
  supplierId?: string;
  supplierName?: string;
  costMxn: number;
  invoiceFolio?: string;
  // Evidencias e historial
  photos: PhotoEvidence[];
  history: HistoryEntry[];
  // Metadatos y sincronización
  createdAt: string;
  updatedAt: string;
  createdByRole: UserRole;
  pendingSync?: boolean;
  notes?: string;
  volantesCount?: number;
  microperforadoCount?: number;
}

export interface Supplier {
  id: string;
  name: string;
  rfc: string;
  ineRnpCode: string; // Registro Nacional de Proveedores INE
  phone: string;
}

export interface CampaignConfig {
  campaignName: string;
  candidateName: string;
  coalitionOrParty: string;
  currentStage: ElectoralStage;
  electionDate: string; // YYYY-MM-DD (jornada electoral)
  vedaDaysBefore?: number;
  retiroDaysAfter?: number;
  autoStage?: boolean;
  assignedBudgetMxn: number;
  spendingCapMxn: number; // Tope de gastos INE
}

export interface UserAccount {
  id: string;
  username: string;
  password: string;
  fullName: string;
  role: UserRole | 'admin';
  maxDevices?: number;
  boundDevices?: Array<{ id: string; label: string; boundAt: string }>;
  boundDeviceId?: string | null;
  boundDeviceLabel?: string | null;
  boundAt?: string | null;
  passwordChangedAt?: string | null;
}

export interface AppSession {
  authenticated: boolean;
  role: UserRole;
  userName: string;
  username?: string;
  activeMaterials?: PropagandaType[];
  volantesInitial?: number;
  sessionStartedAt?: string;
}

export type ThemeMode = 'light' | 'dark';

export interface SupportTicket {
  id: string;
  category: 'error_app' | 'gps_mapa' | 'cuenta_permisos' | 'otro';
  description: string;
  createdAt: string;
  userName: string;
  role: UserRole;
  status: 'enviado';
}

export interface UserPresence {
  username: string;
  fullName: string;
  role: string;
  isOnline: boolean;
  currentScreen: string;
  activeMaterials: string[];
  lastLat?: number;
  lastLng?: number;
  lastAction?: string;
  updatedAt: string;
}
