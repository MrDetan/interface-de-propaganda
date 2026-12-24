import type {
  CampaignConfig,
  ElectoralStage,
  LocationCategory,
  PieceStatus,
  PropagandaPiece,
  PropagandaType,
  UserRole,
} from './types';

export const ROLE_LABELS: Record<UserRole, string> = {
  brigadista: 'Brigadista',
  coordinacion: 'Coordinación',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  brigadista: 'Captura ubicación, medidas, fotos y permisos en campo.',
  coordinacion: 'Revisa y aprueba ubicaciones/permisos, consulta cobertura, alertas legales y comparte datos a Finanzas.',
};

export const TYPE_LABELS: Record<PropagandaType, string> = {
  barda: 'Barda pintada',
  lona: 'Lona / Banner',
  espectacular: 'Espectacular',
  microperforado: 'Microperforado',
  mampara: 'Mampara / Bastidor',
  volanteo: 'Volanteo',
  otro: 'Otro',
};

export const STATUS_LABELS: Record<PieceStatus, string> = {
  propuesta: 'Propuesta',
  aprobada_juridico: 'Aprobada por Coordinación',
  rechazada: 'Rechazada',
  asignada_proveedor: 'Asignada a proveedor',
  colocada: 'Colocada',
  danada_sustituida: 'Dañada / Sustituida',
  retirada: 'Retirada (limpia)',
};

export const STAGE_LABELS: Record<ElectoralStage, string> = {
  precampana: 'Precampaña',
  intercampana: 'Intercampaña',
  campana: 'Campaña',
  veda: 'Veda electoral',
  retiro: 'Retiro post-jornada (7 días)',
};

export const LOCATION_LABELS: Record<LocationCategory, string> = {
  propiedad_privada: 'Propiedad privada (barda/fachada/inmueble)',
  espacio_permitido: 'Espacio autorizado / bastidor permitido',
  equipamiento_urbano: 'PROHIBIDO: Equipamiento urbano (postes, semáforos, puentes)',
  carretero_ferroviario: 'PROHIBIDO: Equipamiento carretero o ferroviario',
  accidente_geografico: 'PROHIBIDO: Accidente geográfico (cerros, rocas, árboles)',
  monumento_historico: 'PROHIBIDO: Monumento histórico, artístico o arqueológico',
  edificio_publico: 'PROHIBIDO: Edificio u oficina pública',
};

export const PROHIBITED_LOCATIONS: LocationCategory[] = [
  'equipamiento_urbano',
  'carretero_ferroviario',
  'accidente_geografico',
  'monumento_historico',
  'edificio_publico',
];

export interface LegalAlert {
  level: 'error' | 'warning';
  code: string;
  message: string;
}

export function evaluateLegalCompliance(piece: PropagandaPiece): LegalAlert[] {
  const alerts: LegalAlert[] = [];

  if (PROHIBITED_LOCATIONS.includes(piece.locationCategory)) {
    alerts.push({
      level: 'error',
      code: 'UBICACION_PROHIBIDA',
      message: `Ubicación prohibida por LGIPE Art. 250 (${LOCATION_LABELS[piece.locationCategory].replace('PROHIBIDO: ', '')}). No puede aprobarse ni colocarse.`,
    });
  }

  if (piece.isPrivateProperty) {
    if (!piece.permitAttached || !piece.ownerName?.trim() || !piece.ownerPhone?.trim()) {
      alerts.push({
        level: 'error',
        code: 'PERMISO_PRIVADO',
        message: 'Falta carta de permiso firmada o datos completos del propietario (nombre y teléfono).',
      });
    }
  }

  if (piece.type === 'espectacular') {
    if (!piece.idIne?.trim()) {
      alerts.push({
        level: 'error',
        code: 'ID_INE_FALTANTE',
        message: 'Espectacular sin código único ID-INE obligatorio.',
      });
    } else if (!piece.idIneVisible) {
      alerts.push({
        level: 'warning',
        code: 'ID_INE_NO_VISIBLE',
        message: 'El código ID-INE está registrado pero marcado como NO visible en campo.',
      });
    }
  }

  if (piece.type !== 'volanteo' && piece.photos.length === 0) {
    alerts.push({
      level: 'warning',
      code: 'SIN_EVIDENCIA',
      message: 'Sin evidencia fotográfica georreferenciada.',
    });
  }

  if (piece.status === 'retirada' && piece.type !== 'volanteo' && piece.type !== 'microperforado') {
    const hasAfter = piece.photos.some((p) => p.kind === 'despues_retiro');
    if (!hasAfter) {
      alerts.push({
        level: 'warning',
        code: 'SIN_FOTO_RETIRO',
        message: 'Pieza marcada como retirada sin foto de "después" (fachada limpia).',
      });
    }
  }

  if (piece.stage === 'veda' && piece.status === 'colocada') {
    alerts.push({
      level: 'warning',
      code: 'VEDA_ACTIVA',
      message: 'En veda electoral no se debe colocar nueva propaganda ni hacer proselitismo.',
    });
  }

  return alerts;
}

/** Distancia en metros entre dos coordenadas GPS (Haversine) */
export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearbyDuplicates(
  candidate: { type: PropagandaType; lat: number; lng: number; id?: string },
  existing: PropagandaPiece[],
  thresholdMeters = 8
): Array<{ piece: PropagandaPiece; distanceM: number }> {
  return existing
    .filter((p) => p.id !== candidate.id && p.type === candidate.type && p.status !== 'retirada')
    .map((p) => ({
      piece: p,
      distanceM: Math.round(distanceMeters(candidate.lat, candidate.lng, p.lat, p.lng)),
    }))
    .filter((item) => item.distanceM <= thresholdMeters)
    .sort((a, b) => a.distanceM - b.distanceM);
}

/** Días restantes para retiro obligatorio (7 días posteriores a jornada electoral) */
export function getRemovalCountdown(electionDateStr: string): {
  daysSinceElection: number;
  daysLeftToRemove: number;
  deadlineDate: string;
  isPostElection: boolean;
  isOverdue: boolean;
} {
  const election = new Date(`${electionDateStr}T00:00:00`);
  const deadline = new Date(election);
  deadline.setDate(deadline.getDate() + 7);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const msPerDay = 86400000;
  const daysSinceElection = Math.floor((today.getTime() - election.getTime()) / msPerDay);
  const daysLeftToRemove = Math.ceil((deadline.getTime() - today.getTime()) / msPerDay);

  return {
    daysSinceElection,
    daysLeftToRemove,
    deadlineDate: deadline.toISOString().slice(0, 10),
    isPostElection: daysSinceElection >= 0,
    isOverdue: daysLeftToRemove < 0,
  };
}

/** Calcula etapa efectiva y alertas automáticas según fecha de Jornada Electoral */
export function getElectoralStatus(config: CampaignConfig): {
  effectiveStage: ElectoralStage;
  daysToElection: number;
  isVeda: boolean;
  isPostElection: boolean;
  daysLeftToRemove: number;
  deadlineDate: string;
  isOverdue: boolean;
} {
  const countdown = getRemovalCountdown(config.electionDate);
  const daysToElection = -countdown.daysSinceElection;
  const vedaDays = config.vedaDaysBefore ?? 3;
  const auto = config.autoStage !== false;

  let effectiveStage: ElectoralStage = config.currentStage;
  if (auto) {
    if (countdown.isPostElection) {
      effectiveStage = 'retiro';
    } else if (daysToElection > 0 && daysToElection <= vedaDays) {
      effectiveStage = 'veda';
    }
  }

  return {
    effectiveStage,
    daysToElection,
    isVeda: effectiveStage === 'veda',
    isPostElection: countdown.isPostElection,
    daysLeftToRemove: countdown.daysLeftToRemove,
    deadlineDate: countdown.deadlineDate,
    isOverdue: countdown.isOverdue,
  };
}
