import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  MapPin,
  Radio,
  RefreshCw,
  Ticket,
  Users,
} from 'lucide-react';
import {
  STAGE_LABELS,
  STATUS_LABELS,
  TYPE_LABELS,
  evaluateLegalCompliance,
} from '../legalRules';
import { isSupabaseConfigured, supabase } from '../supabaseClient';
import { fetchRemotePieces, fetchRemoteTickets } from '../syncService';
import type { CampaignConfig, PropagandaPiece, PropagandaType, SupportTicket } from '../types';
import { LeafletMap } from './LeafletMap';
import { CountUp } from './MotionPrimitives';

interface Props {
  pieces: PropagandaPiece[];
  config: CampaignConfig;
  onUpdatePieces: (next: PropagandaPiece[]) => void;
  onSelectPiece: (piece: PropagandaPiece) => void;
  onExitMonitor: () => void;
}

export function MonitorView({
  pieces,
  config,
  onUpdatePieces,
  onSelectPiece,
  onExitMonitor,
}: Props) {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [lastSync, setLastSync] = useState<string>(new Date().toLocaleTimeString('es-MX'));
  const [refreshing, setRefreshing] = useState(false);

  const refreshAll = async () => {
    if (!isSupabaseConfigured) return;
    setRefreshing(true);
    const [remotePieces, remoteTickets] = await Promise.all([
      fetchRemotePieces(),
      fetchRemoteTickets(),
    ]);
    if (remotePieces) onUpdatePieces(remotePieces);
    if (remoteTickets) setTickets(remoteTickets);
    setLastSync(new Date().toLocaleTimeString('es-MX'));
    setRefreshing(false);
  };

  useEffect(() => {
    void fetchRemoteTickets().then((t) => {
      if (t) setTickets(t);
    });

    if (!isSupabaseConfigured || !supabase) return;

    const channel = supabase
      .channel('monitor-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'propaganda_pieces' },
        () => {
          void fetchRemotePieces().then((remote) => {
            if (remote) {
              onUpdatePieces(remote);
              setLastSync(new Date().toLocaleTimeString('es-MX'));
            }
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'support_tickets' },
        () => {
          void fetchRemoteTickets().then((remote) => {
            if (remote) {
              setTickets(remote);
              setLastSync(new Date().toLocaleTimeString('es-MX'));
            }
          });
        }
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [onUpdatePieces]);

  const stats = useMemo(() => {
    const colocadas = pieces.filter((p) => p.status === 'colocada').length;
    const danadas = pieces.filter((p) => p.status === 'danada_sustituida').length;
    const propuestas = pieces.filter((p) => p.status === 'propuesta').length;
    const retiradas = pieces.filter((p) => p.status === 'retirada').length;
    const volantes = pieces
      .filter((p) => p.type === 'volanteo')
      .reduce((acc, p) => acc + (p.volantesCount ?? 0), 0);
    const alertas = pieces.filter((p) => evaluateLegalCompliance(p).length > 0);
    return { colocadas, danadas, propuestas, retiradas, volantes, alertas };
  }, [pieces]);

  const bySection = useMemo(() => {
    const map = new Map<string, number>();
    pieces.forEach((p) => {
      const sec = p.electoralSection || 'S/N';
      map.set(sec, (map.get(sec) ?? 0) + 1);
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [pieces]);

  const byType = useMemo(() => {
    const map = new Map<PropagandaType, number>();
    pieces.forEach((p) => map.set(p.type, (map.get(p.type) ?? 0) + 1));
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [pieces]);

  const byBrigadista = useMemo(() => {
    const map = new Map<
      string,
      { name: string; count: number; volantes: number; lastAt: string }
    >();
    pieces.forEach((p) => {
      const creator = p.history[p.history.length - 1]?.actorName || 'Equipo';
      const prev = map.get(creator) ?? { name: creator, count: 0, volantes: 0, lastAt: p.updatedAt };
      prev.count += 1;
      if (p.type === 'volanteo') prev.volantes += p.volantesCount ?? 0;
      if (p.updatedAt > prev.lastAt) prev.lastAt = p.updatedAt;
      map.set(creator, prev);
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [pieces]);

  const liveFeed = useMemo(() => {
    return pieces
      .flatMap((p) =>
        p.history.map((h) => ({
          id: `${p.id}-${h.id}`,
          piece: p,
          ...h,
        }))
      )
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 12);
  }, [pieces]);

  return (
    <div
      style={{
        width: '100%',
        maxWidth: 1240,
        margin: '0 auto',
        padding: 14,
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      {/* Encabezado Monitor */}
      <header
        className="card"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '12px 16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={onExitMonitor}>
            <ArrowLeft size={16} />
            Vista móvil
          </button>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <strong style={{ fontSize: 16 }}>Monitor en Tiempo Real</strong>
              <span className="badge badge-success">
                <Radio size={11} />
                {isSupabaseConfigured ? 'EN VIVO' : 'LOCAL'}
              </span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {config.campaignName} · {STAGE_LABELS[config.currentStage]} · Última act.: {lastSync}
            </div>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={refreshing || !isSupabaseConfigured}
          onClick={refreshAll}
        >
          <RefreshCw size={15} />
          {refreshing ? 'Actualizando...' : 'Actualizar'}
        </button>
      </header>

      {/* KPIs superiores */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
          gap: 10,
        }}
      >
        <div className="card" style={{ background: 'var(--primary)', color: '#fff' }}>
          <div className="kv-label" style={{ color: 'rgba(255,255,255,0.8)' }}>
            Total registros
          </div>
          <div style={{ fontSize: 28, fontWeight: 900 }}>
            <CountUp value={pieces.length} />
          </div>
        </div>
        <div className="card">
          <div className="kv-label">Colocadas</div>
          <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--primary)' }}>
            <CountUp value={stats.colocadas} />
          </div>
        </div>
        <div className="card">
          <div className="kv-label">Por aprobar</div>
          <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--warning)' }}>
            <CountUp value={stats.propuestas} />
          </div>
        </div>
        <div className="card">
          <div className="kv-label">Dañadas</div>
          <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--danger)' }}>
            <CountUp value={stats.danadas} />
          </div>
        </div>
        <div className="card">
          <div className="kv-label">Volantes dados</div>
          <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--success)' }}>
            <CountUp value={stats.volantes} />
          </div>
        </div>
        <div className="card">
          <div className="kv-label">Alertas legales</div>
          <div
            style={{
              fontSize: 26,
              fontWeight: 900,
              color: stats.alertas.length > 0 ? 'var(--danger)' : 'var(--success)',
            }}
          >
            <CountUp value={stats.alertas.length} />
          </div>
        </div>
      </div>

      {/* Grid principal: Mapa en vivo + Feed */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 14,
        }}
      >
        <div className="card" style={{ padding: 14 }}>
          <div className="card-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <MapPin size={17} color="var(--primary)" />
              Mapa en Vivo ({pieces.length} puntos)
            </span>
          </div>
          <LeafletMap pieces={pieces} height={360} onSelectPiece={onSelectPiece} />
        </div>

        <div className="card" style={{ padding: 14, maxHeight: 430, overflowY: 'auto' }}>
          <div className="card-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Activity size={17} color="var(--primary)" />
              Actividad Reciente en Campo
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {liveFeed.map((item) => (
              <div
                key={item.id}
                onClick={() => onSelectPiece(item.piece)}
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'var(--surface-muted)',
                  cursor: 'pointer',
                  fontSize: 13,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                  <strong>
                    {item.piece.code} · {TYPE_LABELS[item.piece.type]}
                  </strong>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {new Date(item.timestamp).toLocaleTimeString('es-MX', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text)' }}>{item.action}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {item.actorName} · {item.piece.street}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Desglose: Brigadistas, Secciones/Tipos, Alertas y Tickets */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: 14,
        }}
      >
        <div className="card">
          <div className="card-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Users size={17} color="var(--primary)" />
              Trabajo por Brigadista
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {byBrigadista.map((b) => (
              <div
                key={b.name}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'var(--surface-muted)',
                  fontSize: 13,
                }}
              >
                <div>
                  <strong>{b.name}</strong>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Último: {new Date(b.lastAt).toLocaleDateString('es-MX')}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <strong>{b.count} reg.</strong>
                  {b.volantes > 0 && (
                    <div style={{ fontSize: 11, color: 'var(--primary)' }}>
                      {b.volantes} volantes
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-title">Cobertura por Sección y Tipo</div>
          <div className="kv-label" style={{ marginBottom: 6 }}>
            Por sección electoral
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
            {bySection.map(([sec, count]) => (
              <span key={sec} className="badge badge-info">
                Secc. {sec}: {count}
              </span>
            ))}
          </div>
          <div className="kv-label" style={{ marginBottom: 6 }}>
            Por tipo de propaganda
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {byType.map(([t, count]) => (
              <span key={t} className="badge badge-neutral">
                {TYPE_LABELS[t]}: {count}
              </span>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <AlertTriangle size={17} color="var(--danger)" />
              Alertas y Tickets ({stats.alertas.length + tickets.length})
            </span>
          </div>
          {stats.alertas.length === 0 && tickets.length === 0 ? (
            <div className="alert-box alert-success">
              <CheckCircle2 size={16} />
              <span>Sin alertas legales ni tickets pendientes.</span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {stats.alertas.map((p) => (
                <div
                  key={p.id}
                  onClick={() => onSelectPiece(p)}
                  className="alert-box alert-danger"
                  style={{ cursor: 'pointer', flexDirection: 'column', gap: 2 }}
                >
                  <strong>
                    {p.code} · {STATUS_LABELS[p.status]}
                  </strong>
                  <span style={{ fontSize: 12 }}>{evaluateLegalCompliance(p)[0]?.message}</span>
                </div>
              ))}
              {tickets.slice(0, 5).map((t) => (
                <div
                  key={t.id}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'var(--warning-soft)',
                    color: 'var(--warning)',
                    fontSize: 12,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontWeight: 700 }}>
                    <Ticket size={13} /> Ticket de {t.userName}
                  </div>
                  <div>{t.description}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
