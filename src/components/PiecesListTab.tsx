import { useMemo, useState } from 'react';
import { AlertTriangle, Search, WifiOff } from 'lucide-react';
import {
  STAGE_LABELS,
  STATUS_LABELS,
  TYPE_LABELS,
  evaluateLegalCompliance,
} from '../legalRules';
import type {
  ElectoralStage,
  PieceStatus,
  PropagandaPiece,
  PropagandaType,
} from '../types';
import { AnimatedListItem } from './MotionPrimitives';

interface Props {
  pieces: PropagandaPiece[];
  initialOnlyAlerts?: boolean;
  hideFinancials?: boolean;
  onSelectPiece: (piece: PropagandaPiece) => void;
}

function statusBadgeClass(status: PieceStatus): string {
  switch (status) {
    case 'aprobada_juridico':
    case 'retirada':
      return 'badge-success';
    case 'colocada':
    case 'asignada_proveedor':
      return 'badge-info';
    case 'propuesta':
    case 'danada_sustituida':
      return 'badge-warning';
    case 'rechazada':
      return 'badge-danger';
  }
}

export function PiecesListTab({
  pieces,
  initialOnlyAlerts = false,
  hideFinancials = false,
  onSelectPiece,
}: Props) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<PropagandaType | ''>('');
  const [statusFilter, setStatusFilter] = useState<PieceStatus | ''>('');
  const [stageFilter, setStageFilter] = useState<ElectoralStage | ''>('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [onlyAlerts, setOnlyAlerts] = useState(initialOnlyAlerts);

  const sections = useMemo(
    () => Array.from(new Set(pieces.map((p) => p.electoralSection).filter(Boolean))).sort(),
    [pieces]
  );

  const filtered = useMemo(() => {
    return pieces.filter((p) => {
      if (typeFilter && p.type !== typeFilter) return false;
      if (statusFilter && p.status !== statusFilter) return false;
      if (stageFilter && p.stage !== stageFilter) return false;
      if (sectionFilter && p.electoralSection !== sectionFilter) return false;
      if (onlyAlerts && evaluateLegalCompliance(p).length === 0) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        const hay = `${p.code} ${p.street} ${p.neighborhood} ${p.electoralSection} ${p.idIne ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [pieces, typeFilter, statusFilter, stageFilter, sectionFilter, onlyAlerts, query]);

  return (
    <>
      <div className="card" style={{ padding: 12 }}>
        <div style={{ position: 'relative', marginBottom: 10 }}>
          <Search
            size={16}
            style={{ position: 'absolute', left: 12, top: 14, color: 'var(--text-muted)' }}
          />
          <input
            className="input"
            style={{ paddingLeft: 36 }}
            placeholder="Buscar código, calle, colonia/fracc., ID-INE..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="grid-2" style={{ marginBottom: 8 }}>
          <select
            className="select"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as PropagandaType | '')}
          >
            <option value="">Todos los tipos</option>
            {(Object.keys(TYPE_LABELS) as PropagandaType[]).map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]}
              </option>
            ))}
          </select>

          <select
            className="select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as PieceStatus | '')}
          >
            <option value="">Todos los estados</option>
            {(Object.keys(STATUS_LABELS) as PieceStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>

          <select
            className="select"
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value as ElectoralStage | '')}
          >
            <option value="">Todas las etapas</option>
            {(Object.keys(STAGE_LABELS) as ElectoralStage[]).map((st) => (
              <option key={st} value={st}>
                {STAGE_LABELS[st]}
              </option>
            ))}
          </select>

          <select
            className="select"
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
          >
            <option value="">Todas las secciones</option>
            {sections.map((sec) => (
              <option key={sec} value={sec}>
                Sección {sec}
              </option>
            ))}
          </select>
        </div>

        <label className="check-row" style={{ marginBottom: 0 }}>
          <input
            type="checkbox"
            checked={onlyAlerts}
            onChange={(e) => setOnlyAlerts(e.target.checked)}
          />
          <span style={{ fontSize: 13, fontWeight: 600 }}>
            Mostrar solo piezas con alertas legales pendientes
          </span>
        </label>
      </div>

      <div style={{ fontSize: 12, color: 'var(--text-muted)', paddingInline: 4 }}>
        Mostrando {filtered.length} de {pieces.length} piezas
      </div>

      {filtered.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
          No hay piezas que coincidan con los filtros seleccionados.
        </div>
      ) : (
        filtered.map((piece, idx) => {
          const alerts = evaluateLegalCompliance(piece);
          const area = (piece.heightM * piece.widthM).toFixed(1);
          const thumb = piece.photos[0]?.dataUrl;
          return (
            <AnimatedListItem key={piece.id} index={idx}>
            <div
              className="card"
              style={{ cursor: 'pointer', padding: 12 }}
              onClick={() => onSelectPiece(piece)}
            >
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                {thumb ? (
                  <img
                    src={thumb}
                    alt={piece.code}
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: 8,
                      objectFit: 'cover',
                      flexShrink: 0,
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: 8,
                      background: 'var(--primary-soft)',
                      color: 'var(--primary)',
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: 11,
                      fontWeight: 800,
                      flexShrink: 0,
                      textAlign: 'center',
                      padding: 4,
                    }}
                  >
                    {TYPE_LABELS[piece.type].split(' ')[0].toUpperCase()}
                  </div>
                )}

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 6,
                      marginBottom: 4,
                    }}
                  >
                    <strong style={{ fontSize: 14 }}>{piece.code}</strong>
                    <span className={`badge ${statusBadgeClass(piece.status)}`}>
                      {STATUS_LABELS[piece.status]}
                    </span>
                  </div>

                  <div
                    style={{
                      fontSize: 13,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      marginBottom: 3,
                    }}
                  >
                    {piece.street}, {piece.neighborhood}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 6,
                      fontSize: 11,
                      color: 'var(--text-muted)',
                    }}
                  >
                    <span>{TYPE_LABELS[piece.type]}</span>
                    <span>·</span>
                    <span>Secc. {piece.electoralSection}</span>
                    {piece.type === 'volanteo' && piece.volantesCount !== undefined && (
                      <span className="badge badge-info">{piece.volantesCount} volantes</span>
                    )}
                    {piece.type === 'microperforado' && piece.microperforadoCount !== undefined && (
                      <span className="badge badge-info">
                        {piece.microperforadoCount} microperforado(s)
                      </span>
                    )}
                    {!hideFinancials && piece.type !== 'volanteo' && piece.heightM > 0 && (
                      <span>· {area} m²</span>
                    )}
                    {piece.pendingSync && (
                      <span className="badge badge-info">
                        <WifiOff size={11} /> Pendiente
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {alerts.length > 0 && (
                <div className="alert-box alert-danger" style={{ marginTop: 8, padding: '6px 10px' }}>
                  <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div style={{ fontSize: 12 }}>
                    <strong>{alerts.length} alerta(s):</strong> {alerts[0].message}
                  </div>
                </div>
              )}
            </div>
            </AnimatedListItem>
          );
        })
      )}
    </>
  );
}
