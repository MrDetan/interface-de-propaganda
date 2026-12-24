import { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  X,
  XCircle,
} from 'lucide-react';
import { readFileAsDataUrl } from '../imageUtils';
import {
  LOCATION_LABELS,
  PROHIBITED_LOCATIONS,
  ROLE_LABELS,
  STAGE_LABELS,
  STATUS_LABELS,
  TYPE_LABELS,
  evaluateLegalCompliance,
} from '../legalRules';
import type {
  AppSession,
  HistoryEntry,
  PhotoEvidence,
  PieceStatus,
  PropagandaPiece,
} from '../types';

interface Props {
  piece: PropagandaPiece;
  session: AppSession;
  isOnline: boolean;
  onClose: () => void;
  onUpdatePiece: (updated: PropagandaPiece) => void;
}

const PHOTO_KIND_LABELS: Record<PhotoEvidence['kind'], string> = {
  antes: 'Antes (fachada previa)',
  colocada: 'Colocada',
  danada: 'Daño / Incidencia',
  despues_retiro: 'Después (fachada limpia)',
  permiso: 'Carta de permiso',
};

export function PieceDetailModal({
  piece,
  session,
  isOnline,
  onClose,
  onUpdatePiece,
}: Props) {
  const alerts = evaluateLegalCompliance(piece);
  const isProhibited = PROHIBITED_LOCATIONS.includes(piece.locationCategory);
  const isBrigadista = session.role === 'brigadista';
  const isCoordinacion = session.role === 'coordinacion';
  const requiresRemoval = piece.type !== 'volanteo' && piece.type !== 'microperforado';
  const canMarkPlaced = piece.status !== 'colocada';
  const canMarkRemoved = requiresRemoval && piece.status !== 'retirada';
  const hasColocadaPhoto = piece.photos.some((p) => p.kind === 'colocada');
  const hasDespuesPhoto = piece.photos.some((p) => p.kind === 'despues_retiro');

  const [note, setNote] = useState('');
  const [editIdIne, setEditIdIne] = useState(piece.idIne ?? '');
  const [editIdIneVisible, setEditIdIneVisible] = useState(Boolean(piece.idIneVisible));
  const [pendingAction, setPendingAction] = useState<'colocada' | 'retirada' | null>(null);
  const [actionPhoto, setActionPhoto] = useState<PhotoEvidence | null>(null);
  const [actionError, setActionError] = useState('');
  const [viewingPhoto, setViewingPhoto] = useState<PhotoEvidence | null>(null);

  const area = piece.heightM * piece.widthM;

  const pushHistoryAndStatus = (
    toStatus: PieceStatus,
    actionText: string,
    extra?: Partial<PropagandaPiece>
  ) => {
    const now = new Date().toISOString();
    const entry: HistoryEntry = {
      id: `h-${Date.now()}`,
      timestamp: now,
      actorRole: session.role,
      actorName: session.userName,
      action: actionText,
      fromStatus: piece.status,
      toStatus,
      note: note.trim() || undefined,
    };
    onUpdatePiece({
      ...piece,
      ...extra,
      status: toStatus,
      updatedAt: now,
      pendingSync: piece.pendingSync || !isOnline,
      history: [entry, ...piece.history],
    });
    setNote('');
  };

  const handleSaveIdIne = () => {
    const now = new Date().toISOString();
    const entry: HistoryEntry = {
      id: `h-${Date.now()}`,
      timestamp: now,
      actorRole: session.role,
      actorName: session.userName,
      action: 'Actualización de código ID-INE',
    };
    onUpdatePiece({
      ...piece,
      idIne: editIdIne.trim(),
      idIneVisible: editIdIneVisible,
      updatedAt: now,
      pendingSync: piece.pendingSync || !isOnline,
      history: [entry, ...piece.history],
    });
  };

  const handleAddPhoto = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: PhotoEvidence['kind']
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    const now = new Date().toISOString();
    const photo: PhotoEvidence = {
      id: `ph-${Date.now()}`,
      kind,
      dataUrl,
      timestamp: now,
      lat: piece.lat,
      lng: piece.lng,
    };
    const entry: HistoryEntry = {
      id: `h-${Date.now()}`,
      timestamp: now,
      actorRole: session.role,
      actorName: session.userName,
      action: `Evidencia fotográfica agregada: ${PHOTO_KIND_LABELS[kind]}`,
    };
    onUpdatePiece({
      ...piece,
      photos: [...piece.photos, photo],
      permitAttached: kind === 'permiso' ? true : piece.permitAttached,
      permitPhotoUrl: kind === 'permiso' ? dataUrl : piece.permitPhotoUrl,
      updatedAt: now,
      pendingSync: piece.pendingSync || !isOnline,
      history: [entry, ...piece.history],
    });
  };

  const handleActionPhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !pendingAction) return;
    const dataUrl = await readFileAsDataUrl(file);
    setActionPhoto({
      id: `ph-${pendingAction}-${Date.now()}`,
      kind: pendingAction === 'colocada' ? 'colocada' : 'despues_retiro',
      dataUrl,
      timestamp: new Date().toISOString(),
      lat: piece.lat,
      lng: piece.lng,
    });
    setActionError('');
  };

  const handleConfirmPendingAction = () => {
    if (!pendingAction) return;
    if (!actionPhoto) {
      setActionError('Debes tomar o subir la fotografía de evidencia para continuar.');
      return;
    }
    const now = new Date().toISOString();
    const actionText =
      pendingAction === 'colocada'
        ? 'Propaganda colocada en campo (con foto)'
        : 'Propaganda retirada / fachada limpia (con foto)';
    const entry: HistoryEntry = {
      id: `h-${Date.now()}`,
      timestamp: now,
      actorRole: session.role,
      actorName: session.userName,
      action: actionText,
      fromStatus: piece.status,
      toStatus: pendingAction,
      note: note.trim() || undefined,
    };
    onUpdatePiece({
      ...piece,
      status: pendingAction,
      photos: [...piece.photos, actionPhoto],
      updatedAt: now,
      pendingSync: piece.pendingSync || !isOnline,
      history: [entry, ...piece.history],
    });
    setPendingAction(null);
    setActionPhoto(null);
    setActionError('');
    setNote('');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {TYPE_LABELS[piece.type]} · {STAGE_LABELS[piece.stage]}
            </div>
            <strong style={{ fontSize: 17 }}>
              {piece.code} — {STATUS_LABELS[piece.status]}
            </strong>
          </div>
          <button className="btn btn-outline btn-sm" onClick={onClose} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {/* Alertas legales */}
          {alerts.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {alerts.map((a) => (
                <div
                  key={a.code}
                  className={`alert-box ${a.level === 'error' ? 'alert-danger' : 'alert-warning'}`}
                >
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span style={{ fontSize: 13 }}>{a.message}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="alert-box alert-success">
              <CheckCircle2 size={16} />
              <span>Cumplimiento legal LGIPE / INE al día.</span>
            </div>
          )}

          {/* Ubicación y expediente en cuadrícula */}
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 10 }}>
              Ubicación y Expediente
            </div>
            <div className="kv-grid">
              <div className="kv-full">
                <div className="kv-label">Dirección</div>
                <div className="kv-value">
                  {piece.street}, {piece.neighborhood}
                </div>
              </div>
              <div>
                <div className="kv-label">Sección electoral</div>
                <div className="kv-value">{piece.electoralSection}</div>
              </div>
              <div>
                <div className="kv-label">Coordenadas GPS</div>
                <div className="kv-value">
                  {piece.lat.toFixed(5)}, {piece.lng.toFixed(5)}
                </div>
              </div>
              <div className="kv-full">
                <div className="kv-label">Espacio / Inmueble</div>
                <div className="kv-value">{LOCATION_LABELS[piece.locationCategory]}</div>
              </div>
              {piece.isPrivateProperty && (
                <>
                  <div>
                    <div className="kv-label">Propietario</div>
                    <div className="kv-value">{piece.ownerName || 'No capturado'}</div>
                  </div>
                  <div>
                    <div className="kv-label">Teléfono / Permiso</div>
                    <div className="kv-value">
                      {piece.ownerPhone || 'Sin tel.'} ·{' '}
                      {piece.permitAttached ? 'Adjunto' : 'Falta'}
                    </div>
                  </div>
                </>
              )}
              {piece.type === 'volanteo' && piece.volantesCount !== undefined && (
                <div>
                  <div className="kv-label">Volantes entregados</div>
                  <div className="kv-value">{piece.volantesCount}</div>
                </div>
              )}
              {piece.type === 'microperforado' && piece.microperforadoCount !== undefined && (
                <div>
                  <div className="kv-label">Microperforados</div>
                  <div className="kv-value">{piece.microperforadoCount}</div>
                </div>
              )}
              {!isBrigadista && piece.type !== 'volanteo' && piece.heightM > 0 && (
                <div>
                  <div className="kv-label">Medidas</div>
                  <div className="kv-value">
                    {piece.heightM} × {piece.widthM} m ({area.toFixed(1)} m²)
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Dictamen e ID-INE (Coordinación) */}
          {isCoordinacion && (
            <div className="card" style={{ padding: 14 }}>
              <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 8 }}>
                Dictamen de Coordinación
              </div>
              <div className="field">
                <label>Observación de Coordinación (opcional)</label>
                <input
                  className="input"
                  placeholder="Motivo de aprobación o rechazo..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
              <div className="grid-2">
                <button
                  className="btn btn-success"
                  disabled={isProhibited || piece.status === 'aprobada_juridico'}
                  onClick={() =>
                    pushHistoryAndStatus('aprobada_juridico', 'Aprobada por Coordinación')
                  }
                >
                  <CheckCircle2 size={16} />
                  Aprobar
                </button>
                <button
                  className="btn btn-danger"
                  disabled={piece.status === 'rechazada'}
                  onClick={() => pushHistoryAndStatus('rechazada', 'Rechazada por Coordinación')}
                >
                  <XCircle size={16} />
                  Rechazar
                </button>
              </div>
              {isProhibited && (
                <div style={{ fontSize: 12, color: 'var(--danger)', marginTop: 6 }}>
                  No se puede aprobar una ubicación prohibida por Art. 250 LGIPE.
                </div>
              )}

              {piece.type === 'espectacular' && (
                <div
                  style={{
                    borderTop: '1px solid var(--border)',
                    marginTop: 12,
                    paddingTop: 12,
                  }}
                >
                  <div className="field">
                    <label>Código único ID-INE</label>
                    <input
                      className="input"
                      placeholder="Ej. INE-ESP-2027-00123"
                      value={editIdIne}
                      onChange={(e) => setEditIdIne(e.target.value)}
                    />
                  </div>
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={editIdIneVisible}
                      onChange={(e) => setEditIdIneVisible(e.target.checked)}
                    />
                    <span style={{ fontSize: 13 }}>ID-INE visible en campo</span>
                  </label>
                  <button className="btn btn-primary btn-sm btn-block" onClick={handleSaveIdIne}>
                    Guardar ID-INE
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Acciones de campo (Colocada / Retirada) */}
          {piece.type !== 'volanteo' && (canMarkPlaced || canMarkRemoved) && (
            <div className="card" style={{ padding: 14 }}>
              <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 8 }}>
                Actualizar Estado en Campo
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {canMarkPlaced && (
                  <button
                    className="btn btn-primary btn-sm"
                    disabled={isProhibited}
                    onClick={() => {
                      setPendingAction('colocada');
                      setActionPhoto(null);
                      setActionError('');
                    }}
                  >
                    Marcar Colocada
                  </button>
                )}
                {canMarkRemoved && (
                  <button
                    className="btn btn-success btn-sm"
                    onClick={() => {
                      setPendingAction('retirada');
                      setActionPhoto(null);
                      setActionError('');
                    }}
                  >
                    Marcar Retirada
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Evidencia fotográfica (sin botón duplicado de + Foto daño) */}
          <div className="card" style={{ padding: 14 }}>
            <div className="card-title">
              <span>Evidencia Fotográfica ({piece.photos.length})</span>
            </div>

            {(!hasColocadaPhoto || (requiresRemoval && !hasDespuesPhoto)) && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                {!hasColocadaPhoto && (
                  <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
                    <Camera size={14} /> + Foto colocada
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      style={{ display: 'none' }}
                      onChange={(e) => handleAddPhoto(e, 'colocada')}
                    />
                  </label>
                )}
                {requiresRemoval && !hasDespuesPhoto && (
                  <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
                    <Camera size={14} /> + Foto después (limpia)
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      style={{ display: 'none' }}
                      onChange={(e) => handleAddPhoto(e, 'despues_retiro')}
                    />
                  </label>
                )}
              </div>
            )}

            {piece.photos.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                Aún no hay fotografías registradas.
              </div>
            ) : (
              <div className="photo-grid">
                {piece.photos.map((ph) => (
                  <div
                    key={ph.id}
                    className="photo-card"
                    style={{ cursor: 'pointer' }}
                    onClick={() => setViewingPhoto(ph)}
                  >
                    <img src={ph.dataUrl} alt={PHOTO_KIND_LABELS[ph.kind]} />
                    <div className="photo-meta">
                      <strong>{PHOTO_KIND_LABELS[ph.kind]}</strong>
                      <div>{new Date(ph.timestamp).toLocaleString('es-MX')}</div>
                      {ph.lat && ph.lng && (
                        <div>
                          {ph.lat.toFixed(4)}, {ph.lng.toFixed(4)}
                        </div>
                      )}
                      <div style={{ color: 'var(--primary)', fontWeight: 700, marginTop: 2 }}>
                        Tocar para ampliar
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Historial cronológico (solo Coordinación) */}
          {!isBrigadista && (
            <div className="card" style={{ padding: 14 }}>
              <div className="card-title">
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <FileText size={16} /> Historial cronológico
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {piece.history.map((h) => (
                  <div
                    key={h.id}
                    style={{
                      borderLeft: '3px solid var(--primary)',
                      paddingLeft: 10,
                      fontSize: 13,
                    }}
                  >
                    <div style={{ fontWeight: 600 }}>{h.action}</div>
                    {h.note && <div style={{ color: 'var(--text-muted)' }}>{h.note}</div>}
                    <div
                      style={{
                        fontSize: 11,
                        color: 'var(--text-muted)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        marginTop: 2,
                      }}
                    >
                      <Clock size={11} />
                      {new Date(h.timestamp).toLocaleString('es-MX')} · {h.actorName} (
                      {ROLE_LABELS[h.actorRole]})
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {pendingAction && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 70, alignItems: 'center', padding: 16 }}
          onClick={() => setPendingAction(null)}
        >
          <div
            className="card"
            style={{ width: '100%', maxWidth: 420, padding: 16 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="card-title">
              <span>
                {pendingAction === 'colocada'
                  ? 'Evidencia de Colocación'
                  : 'Evidencia de Retiro (Fachada Limpia)'}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setPendingAction(null)}
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 0 }}>
              {pendingAction === 'colocada'
                ? 'Toma o sube una fotografía de la publicidad ya colocada para confirmar.'
                : 'Toma o sube una fotografía del espacio limpio después de retirar la publicidad.'}
            </p>

            <label className="btn btn-outline btn-block" style={{ cursor: 'pointer', marginBottom: 10 }}>
              <Camera size={16} />
              {actionPhoto ? 'Cambiar fotografía' : 'Tomar o subir fotografía'}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                style={{ display: 'none' }}
                onChange={handleActionPhotoSelect}
              />
            </label>

            {actionPhoto && (
              <img
                src={actionPhoto.dataUrl}
                alt="Evidencia"
                style={{
                  width: '100%',
                  height: 150,
                  objectFit: 'cover',
                  borderRadius: 8,
                  marginBottom: 10,
                }}
              />
            )}

            {actionError && (
              <div className="alert-box alert-danger" style={{ marginBottom: 10 }}>
                <span>{actionError}</span>
              </div>
            )}

            <div className="grid-2">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setPendingAction(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={`btn ${pendingAction === 'colocada' ? 'btn-primary' : 'btn-success'}`}
                onClick={handleConfirmPendingAction}
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {viewingPhoto && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 80, alignItems: 'center', padding: 14, background: 'rgba(15, 23, 42, 0.85)' }}
          onClick={() => setViewingPhoto(null)}
        >
          <div
            className="card"
            style={{ width: '100%', maxWidth: 460, padding: 12 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="card-title" style={{ marginBottom: 8 }}>
              <span>{PHOTO_KIND_LABELS[viewingPhoto.kind]}</span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setViewingPhoto(null)}
                aria-label="Cerrar imagen"
              >
                <X size={16} />
              </button>
            </div>
            <img
              src={viewingPhoto.dataUrl}
              alt={PHOTO_KIND_LABELS[viewingPhoto.kind]}
              style={{
                width: '100%',
                maxHeight: '65dvh',
                objectFit: 'contain',
                borderRadius: 8,
                background: 'var(--surface-muted)',
                display: 'block',
                marginBottom: 8,
              }}
            />
            <div className="kv-grid">
              <div>
                <div className="kv-label">Fecha y hora</div>
                <div className="kv-value">
                  {new Date(viewingPhoto.timestamp).toLocaleString('es-MX')}
                </div>
              </div>
              <div>
                <div className="kv-label">Coordenadas GPS</div>
                <div className="kv-value">
                  {viewingPhoto.lat && viewingPhoto.lng
                    ? `${viewingPhoto.lat.toFixed(5)}, ${viewingPhoto.lng.toFixed(5)}`
                    : 'Sin GPS'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
