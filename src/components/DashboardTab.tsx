import {
  AlertTriangle,
  CalendarClock,
  Monitor,
  Package,
  PlusCircle,
  ShieldAlert,
} from 'lucide-react';
import { STAGE_LABELS, TYPE_LABELS, evaluateLegalCompliance, getElectoralStatus } from '../legalRules';
import type { CampaignConfig, PropagandaPiece, PropagandaType, UserRole } from '../types';
import { CountUp } from './MotionPrimitives';

interface Props {
  pieces: PropagandaPiece[];
  config: CampaignConfig;
  role: UserRole;
  activeMaterials?: PropagandaType[];
  volantesInitial?: number;
  sessionStartedAt?: string;
  isOnline: boolean;
  onGoToNew: () => void;
  onGoToAlerts: () => void;
  onGoToDamage?: () => void;
  onOpenMonitor?: () => void;
  onSyncPending: () => void;
  onFinishWork: () => void;
}

export function DashboardTab({
  pieces,
  config,
  role,
  activeMaterials,
  volantesInitial,
  sessionStartedAt,
  isOnline,
  onGoToNew,
  onGoToAlerts,
  onGoToDamage,
  onOpenMonitor,
  onSyncPending,
  onFinishWork,
}: Props) {
  const isBrigadista = role === 'brigadista';
  const volantesDelivered = pieces
    .filter((p) => p.type === 'volanteo' && (!sessionStartedAt || p.createdAt >= sessionStartedAt))
    .reduce((acc, p) => acc + (p.volantesCount ?? 0), 0);
  const volantesRemaining =
    volantesInitial !== undefined ? Math.max(0, volantesInitial - volantesDelivered) : undefined;

  const piecesWithAlerts = pieces.filter((p) => evaluateLegalCompliance(p).length > 0);
  const pendingSyncCount = pieces.filter((p) => p.pendingSync).length;
  const colocadasCount = pieces.filter((p) => p.status === 'colocada').length;
  const removableCount = pieces.filter(
    (p) => p.status === 'colocada' && p.type !== 'volanteo' && p.type !== 'microperforado'
  ).length;
  const pendientesCoordinacionCount = pieces.filter((p) => p.status === 'propuesta').length;
  const retiradasCount = pieces.filter((p) => p.status === 'retirada').length;

  const countdown = getElectoralStatus(config);
  const showStageCard =
    !isBrigadista || countdown.isVeda || countdown.isPostElection;

  return (
    <>
      {!isOnline && (
        <div className="alert-box alert-warning">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Modo sin conexión activo.</strong> Puedes capturar piezas y fotos en campo; se
            guardarán en tu teléfono y se sincronizarán al recuperar señal.
          </div>
        </div>
      )}

      {pendingSyncCount > 0 && (
        <div className="alert-box alert-info" style={{ justifyContent: 'space-between' }}>
          <div>
            <strong>{pendingSyncCount} registro(s) pendientes de sincronizar.</strong>
          </div>
          {isOnline && (
            <button className="btn btn-primary btn-sm" onClick={onSyncPending}>
              Sincronizar ahora
            </button>
          )}
        </div>
      )}

      {/* Etapa electoral y plazo legal (para Brigadista solo se muestra en veda o retiro) */}
      {showStageCard && (
        <div className="card" style={{ padding: '12px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <CalendarClock size={17} color="var(--primary)" style={{ flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 800, lineHeight: 1.2 }}>
                  {STAGE_LABELS[countdown.effectiveStage]}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  Jornada: {config.electionDate} · Límite retiro: {countdown.deadlineDate}
                </div>
              </div>
            </div>
            <span
              className={`badge ${
                countdown.isOverdue
                  ? 'badge-danger'
                  : countdown.isPostElection || countdown.isVeda
                  ? 'badge-warning'
                  : 'badge-success'
              }`}
            >
              {countdown.isOverdue
                ? 'Vencido'
                : countdown.isPostElection
                ? `${countdown.daysLeftToRemove}d rest.`
                : countdown.isVeda
                ? 'Veda activa'
                : `${countdown.daysToElection}d p/ jornada`}
            </span>
          </div>

          {countdown.isVeda && (
            <div
              className="alert-box alert-danger"
              style={{ marginTop: 8, padding: '8px 10px', fontSize: 12 }}
            >
              <AlertTriangle size={15} style={{ flexShrink: 0 }} />
              <span>
                <strong>VEDA ELECTORAL:</strong> Prohibido colocar nueva propaganda.
              </span>
            </div>
          )}

          {countdown.isPostElection && (
            <div
              className={`alert-box ${countdown.isOverdue ? 'alert-danger' : 'alert-warning'}`}
              style={{ marginTop: 8, padding: '8px 10px', fontSize: 12 }}
            >
              <AlertTriangle size={15} style={{ flexShrink: 0 }} />
              <span>
                {countdown.isOverdue
                  ? `¡PLAZO VENCIDO! Quedan ${removableCount} piezas fijas por retirar.`
                  : `Quedan ${countdown.daysLeftToRemove} día(s) para retirar ${removableCount} piezas fijas.`}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Materiales de sesión para brigadistas */}
      {isBrigadista && (
        <div className="card">
          <div className="card-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Package size={18} color="var(--primary)" />
              Materiales de Sesión
            </span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
            {(activeMaterials ?? []).length > 0 ? (
              (activeMaterials ?? []).map((m) => (
                <span key={m} className="badge badge-info">
                  {TYPE_LABELS[m]}
                </span>
              ))
            ) : (
              <span className="badge badge-neutral">Sin seleccionar</span>
            )}
          </div>
          {volantesRemaining !== undefined && (
            <div style={{ fontSize: 13, color: 'var(--text)', marginBottom: 4 }}>
              Volantes disponibles: <strong><CountUp value={volantesRemaining} /></strong> de{' '}
              {volantesInitial}
            </div>
          )}
          <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0 }}>
            Los materiales elegidos quedan fijos hasta terminar tu trabajo.
          </p>
        </div>
      )}

      {/* Resumen operativo estilo Bento */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 10,
        }}
      >
        <div
          className="card"
          style={{
            gridColumn: 'span 2',
            background: 'var(--primary)',
            color: '#ffffff',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ fontSize: 12, opacity: 0.85, fontWeight: 600 }}>Piezas colocadas</div>
          <div style={{ fontSize: 30, fontWeight: 900, lineHeight: 1.1, marginTop: 4 }}>
            <CountUp value={colocadasCount} />
          </div>
          <div style={{ fontSize: 11, opacity: 0.85, marginTop: 4 }}>
            <CountUp value={retiradasCount} /> retiradas limpias
          </div>
        </div>

        <div
          className="card"
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700 }}>Total</div>
          <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--text)' }}>
            <CountUp value={pieces.length} />
          </div>
        </div>
      </div>

      {!isBrigadista && (
        <div className="grid-2">
          <div className="card">
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Por revisar Coordinación</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--warning)' }}>
              <CountUp value={pendientesCoordinacionCount} />
            </div>
          </div>
          <div className="card" style={{ cursor: 'pointer' }} onClick={onGoToAlerts}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Alertas legales</div>
            <div
              style={{
                fontSize: 24,
                fontWeight: 800,
                color: piecesWithAlerts.length > 0 ? 'var(--danger)' : 'var(--success)',
              }}
            >
              {piecesWithAlerts.length > 0 ? <CountUp value={piecesWithAlerts.length} /> : 0}
            </div>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8 }}>
        <button className="btn btn-primary btn-block" onClick={onGoToNew}>
          <PlusCircle size={18} />
          Registrar nueva pieza en campo
        </button>
        {!isBrigadista && onOpenMonitor && (
          <button className="btn btn-outline btn-block" onClick={onOpenMonitor}>
            <Monitor size={18} color="var(--primary)" />
            Abrir Monitor en Tiempo Real
          </button>
        )}
        {isBrigadista && onGoToDamage && (
          <button className="btn btn-outline btn-block" onClick={onGoToDamage}>
            <ShieldAlert size={18} color="var(--warning)" />
            Reportar daño en pieza existente
          </button>
        )}
      </div>

      {isBrigadista && (
        <div style={{ marginTop: 6 }}>
          <button className="btn btn-outline btn-block" onClick={onFinishWork}>
            <span style={{ color: 'var(--warning)' }}>Terminar trabajo actual</span>
          </button>
        </div>
      )}
    </>
  );
}
