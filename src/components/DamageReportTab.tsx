import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  MapPin,
  Search,
  Send,
} from 'lucide-react';
import { readFileAsDataUrl } from '../imageUtils';
import { STATUS_LABELS, TYPE_LABELS } from '../legalRules';
import type {
  AppSession,
  HistoryEntry,
  PhotoEvidence,
  PropagandaPiece,
} from '../types';
import { LeafletMap } from './LeafletMap';
import { ClickSpark, FadeContent } from './MotionPrimitives';

interface Props {
  pieces: PropagandaPiece[];
  session: AppSession;
  isOnline: boolean;
  onUpdatePiece: (updated: PropagandaPiece) => void;
}

export function DamageReportTab({ pieces, session, isOnline, onUpdatePiece }: Props) {
  const [step, setStep] = useState<1 | 2>(1);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(pieces[0]?.id ?? '');
  const [incidentType, setIncidentType] = useState<HistoryEntry['incidentType']>('vandalismo');
  const [note, setNote] = useState('');
  const [damagePhoto, setDamagePhoto] = useState<PhotoEvidence | null>(null);
  const [submittedMsg, setSubmittedMsg] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pieces;
    return pieces.filter((p) =>
      `${p.code} ${p.street} ${p.neighborhood} ${p.electoralSection}`.toLowerCase().includes(q)
    );
  }, [pieces, query]);

  const selectedPiece = useMemo(
    () => pieces.find((p) => p.id === selectedId) ?? filtered[0] ?? null,
    [pieces, selectedId, filtered]
  );

  const handlePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedPiece) return;
    const dataUrl = await readFileAsDataUrl(file);
    setDamagePhoto({
      id: `ph-dmg-${Date.now()}`,
      kind: 'danada',
      dataUrl,
      timestamp: new Date().toISOString(),
      lat: selectedPiece.lat,
      lng: selectedPiece.lng,
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPiece) return;
    const now = new Date().toISOString();
    const entry: HistoryEntry = {
      id: `h-${Date.now()}`,
      timestamp: now,
      actorRole: session.role,
      actorName: session.userName,
      action: `Reporte de daño en campo: ${incidentType}`,
      fromStatus: selectedPiece.status,
      toStatus: 'danada_sustituida',
      note: note.trim() || undefined,
      incidentType,
    };
    onUpdatePiece({
      ...selectedPiece,
      status: 'danada_sustituida',
      photos: damagePhoto ? [...selectedPiece.photos, damagePhoto] : selectedPiece.photos,
      updatedAt: now,
      pendingSync: selectedPiece.pendingSync || !isOnline,
      history: [entry, ...selectedPiece.history],
    });
    setNote('');
    setDamagePhoto(null);
    setStep(1);
    setSubmittedMsg(`Reporte enviado para ${selectedPiece.code} (${selectedPiece.street}).`);
  };

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {step === 2 ? (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setStep(1)}>
            <ArrowLeft size={16} />
            Cambiar pieza
          </button>
        ) : (
          <span style={{ fontSize: 13, fontWeight: 800 }}>Reportar Daño</span>
        )}
        <span style={{ fontSize: 12, color: 'var(--primary)', fontWeight: 800 }}>
          Paso {step} de 2
        </span>
      </div>

      <div className="wizard-bar" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div className={`wizard-step ${step >= 1 ? 'done' : ''}`} />
        <div className={`wizard-step ${step >= 2 ? 'done' : ''}`} />
      </div>

      {submittedMsg && (
        <div className="alert-box alert-success">
          <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
          <span>{submittedMsg}</span>
        </div>
      )}

      {step === 1 && (
        <FadeContent>
          <div className="card">
            <div className="card-title">
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <AlertTriangle size={18} color="var(--warning)" />
                1. Elige la pieza dañada
              </span>
            </div>

            <div style={{ position: 'relative', marginBottom: 10 }}>
              <Search
                size={16}
                style={{ position: 'absolute', left: 12, top: 14, color: 'var(--text-muted)' }}
              />
              <input
                className="input"
                style={{ paddingLeft: 36 }}
                placeholder="Buscar domicilio, calle, colonia/fracc. o código..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            <div style={{ marginBottom: 10 }}>
              <LeafletMap
                pieces={filtered}
                selectedId={selectedPiece?.id}
                height={210}
                onSelectPiece={(p) => {
                  setSelectedId(p.id);
                  setSubmittedMsg('');
                }}
              />
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                maxHeight: 160,
                overflowY: 'auto',
              }}
            >
              {filtered.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '8px 4px' }}>
                  No se encontraron piezas con esa búsqueda.
                </div>
              ) : (
                filtered.map((p) => {
                const active = selectedPiece?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(p.id);
                      setSubmittedMsg('');
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: 14,
                      border: active ? '2px solid var(--primary)' : '1px solid var(--border)',
                      background: active ? 'var(--primary-soft)' : 'var(--surface-muted)',
                      color: 'var(--text)',
                      cursor: 'pointer',
                      fontSize: 13,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                      <span>
                        {p.code} · {TYPE_LABELS[p.type]}
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {STATUS_LABELS[p.status]}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', gap: 4 }}>
                      <MapPin size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                      <span>
                        {p.street}, {p.neighborhood} (Secc. {p.electoralSection})
                      </span>
                    </div>
                  </button>
                );
              })
              )}
            </div>
          </div>

          {selectedPiece && (
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => setStep(2)}
            >
              Siguiente: Describir daño ({selectedPiece.code})
              <ArrowRight size={18} />
            </button>
          )}
        </FadeContent>
      )}

      {step === 2 && selectedPiece && (
        <FadeContent>
        <form className="card" onSubmit={handleSubmit}>
          <div className="card-title">
            2. Detalle del daño · {selectedPiece.code}
            <span className="badge badge-warning">{TYPE_LABELS[selectedPiece.type]}</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>
            {selectedPiece.street}, {selectedPiece.neighborhood}
          </div>

          <div className="field">
            <label>Tipo de daño o incidencia</label>
            <select
              className="select"
              value={incidentType}
              onChange={(e) => setIncidentType(e.target.value as HistoryEntry['incidentType'])}
            >
              <option value="vandalismo">Vandalismo / Pintas</option>
              <option value="sobreposicion">Sobreposición de otra propaganda</option>
              <option value="deterioro">Deterioro por clima / viento</option>
              <option value="otro">Otro daño</option>
            </select>
          </div>

          <div className="field">
            <label>Descripción del daño</label>
            <textarea
              className="textarea"
              placeholder="Ej. Lona rasgada en esquina superior..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <div className="field">
            <label>Foto del daño (evidencia)</label>
            <label className="btn btn-outline btn-block" style={{ cursor: 'pointer' }}>
              <Camera size={16} />
              {damagePhoto ? 'Cambiar foto del daño' : 'Tomar o subir foto del daño'}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                style={{ display: 'none' }}
                onChange={handlePhoto}
              />
            </label>
            {damagePhoto && (
              <img
                src={damagePhoto.dataUrl}
                alt="Evidencia de daño"
                style={{
                  width: '100%',
                  height: 140,
                  objectFit: 'cover',
                  borderRadius: 12,
                  marginTop: 8,
                }}
              />
            )}
          </div>

          <ClickSpark color="var(--warning)">
            <button type="submit" className="btn btn-warning btn-block">
              <Send size={16} />
              Enviar reporte de daño
            </button>
          </ClickSpark>
        </form>
        </FadeContent>
      )}
    </>
  );
}
