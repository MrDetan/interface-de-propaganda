import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Crosshair,
  FileCheck2,
  Save,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { readFileAsDataUrl } from '../imageUtils';
import {
  LOCATION_LABELS,
  PROHIBITED_LOCATIONS,
  TYPE_LABELS,
  findNearbyDuplicates,
} from '../legalRules';
import type {
  AppSession,
  CampaignConfig,
  LocationCategory,
  PhotoEvidence,
  PropagandaPiece,
  PropagandaType,
} from '../types';
import { LeafletMap } from './LeafletMap';
import { ClickSpark, FadeContent } from './MotionPrimitives';

interface Props {
  existingPieces: PropagandaPiece[];
  config: CampaignConfig;
  session: AppSession;
  isOnline: boolean;
  onBack?: () => void;
  onSavePiece: (piece: PropagandaPiece) => void;
  onOpenExisting: (piece: PropagandaPiece) => void;
}

export function PieceFormTab({
  existingPieces,
  config,
  session,
  isOnline,
  onBack,
  onSavePiece,
  onOpenExisting,
}: Props) {
  const isBrigadista = session.role === 'brigadista';
  const availableTypes: PropagandaType[] = useMemo(() => {
    if (isBrigadista) {
      const chosen = (session.activeMaterials ?? []).filter((t) => t !== 'espectacular');
      return chosen.length > 0 ? chosen : ['lona'];
    }
    return Object.keys(TYPE_LABELS) as PropagandaType[];
  }, [isBrigadista, session.activeMaterials]);

  const nextNumber = existingPieces.length + 1;
  const defaultCode = `PROP-${String(nextNumber).padStart(3, '0')}`;

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [type, setType] = useState<PropagandaType>(availableTypes[0]);
  const [street, setStreet] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [electoralSection, setElectoralSection] = useState('');
  const [lat, setLat] = useState<number>(24.8091);
  const [lng, setLng] = useState<number>(-107.394);
  const [gpsCaptured, setGpsCaptured] = useState(false);
  const [gpsStatus, setGpsStatus] = useState('');
  const [locationCategory, setLocationCategory] =
    useState<LocationCategory>('propiedad_privada');

  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [permitPhotoUrl, setPermitPhotoUrl] = useState<string | undefined>();

  const [idIne, setIdIne] = useState('');
  const [idIneVisible, setIdIneVisible] = useState(false);

  const [heightM, setHeightM] = useState('2.5');
  const [widthM, setWidthM] = useState('5.0');

  const [volantesCount, setVolantesCount] = useState('100');
  const [microperforadoCount, setMicroperforadoCount] = useState('1');

  const [photos, setPhotos] = useState<PhotoEvidence[]>([]);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  const isVolanteo = type === 'volanteo';
  const isMicroperforado = type === 'microperforado';
  const isPrivateProperty = !isVolanteo && locationCategory === 'propiedad_privada';
  const isProhibited = !isVolanteo && PROHIBITED_LOCATIONS.includes(locationCategory);
  const needsStep2 =
    !isVolanteo && (isPrivateProperty || (!isBrigadista && type === 'espectacular'));

  const volantesDelivered = existingPieces
    .filter(
      (p) =>
        p.type === 'volanteo' &&
        (!session.sessionStartedAt || p.createdAt >= session.sessionStartedAt)
    )
    .reduce((acc, p) => acc + (p.volantesCount ?? 0), 0);
  const volantesRemaining =
    session.volantesInitial !== undefined
      ? Math.max(0, session.volantesInitial - volantesDelivered)
      : undefined;

  const nearbyDuplicates = useMemo(
    () => (isVolanteo ? [] : findNearbyDuplicates({ type, lat, lng }, existingPieces, 8)),
    [isVolanteo, type, lat, lng, existingPieces]
  );

  const previewPiece: PropagandaPiece = useMemo(
    () => ({
      id: 'preview-gps',
      code: defaultCode,
      type,
      status: 'propuesta',
      stage: config.currentStage,
      street: street || 'Punto capturado',
      neighborhood: neighborhood || '',
      electoralSection: electoralSection || '',
      lat,
      lng,
      locationCategory,
      isPrivateProperty,
      permitAttached: false,
      partyIdentified: true,
      materialCompliantArt209: true,
      heightM: 0,
      widthM: 0,
      costMxn: 0,
      photos: [],
      history: [],
      createdAt: '',
      updatedAt: '',
      createdByRole: session.role,
    }),
    [
      defaultCode,
      type,
      config.currentStage,
      street,
      neighborhood,
      electoralSection,
      lat,
      lng,
      locationCategory,
      isPrivateProperty,
      session.role,
    ]
  );

  const handleGetGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS no disponible en este navegador.');
      return;
    }
    setGpsStatus('Obteniendo ubicación GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        setLat(nextLat);
        setLng(nextLng);
        setGpsCaptured(true);
        setGpsStatus(`GPS guardado (${nextLat}, ${nextLng} · ±${Math.round(pos.coords.accuracy)} m)`);
      },
      () => {
        setGpsCaptured(true);
        setGpsStatus('No se pudo obtener GPS automático; se usará la ubicación aproximada.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handlePermitUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    setPermitPhotoUrl(dataUrl);
  };

  const handleMultiPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    const now = new Date().toISOString();
    const added: PhotoEvidence[] = await Promise.all(
      files.map(async (file, idx) => ({
        id: `ph-${Date.now()}-${idx}`,
        kind: photos.length === 0 && idx === 0 ? 'antes' : 'colocada',
        dataUrl: await readFileAsDataUrl(file),
        timestamp: now,
        lat,
        lng,
      }))
    );
    setPhotos((prev) => [...prev, ...added]);
    e.target.value = '';
  };

  const handleRemovePhoto = (id: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== id));
  };

  const goNextFromStep1 = () => {
    if (!gpsCaptured) {
      setFormError('Toca «Capturar coordenadas GPS actuales» antes de continuar.');
      return;
    }
    if (!street.trim() || !electoralSection.trim()) {
      setFormError('Ingresa al menos la calle/ubicación y la sección electoral.');
      return;
    }
    const qtyMicro = Number(microperforadoCount) || 0;
    if (isMicroperforado && qtyMicro <= 0) {
      setFormError('Indica la cantidad de microperforados.');
      return;
    }
    setFormError('');
    setStep(needsStep2 ? 2 : 3);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!street.trim() || !electoralSection.trim()) {
      setFormError(
        isVolanteo
          ? 'Ingresa la zona / calle donde entregaste y la sección electoral.'
          : 'Ingresa al menos la calle/ubicación y la sección electoral.'
      );
      return;
    }

    const qtyVolantes = Number(volantesCount) || 0;
    if (isVolanteo && qtyVolantes <= 0) {
      setFormError('Indica cuántos volantes entregaste en esta zona.');
      return;
    }
    if (isVolanteo && volantesRemaining !== undefined && qtyVolantes > volantesRemaining) {
      setFormError(
        `No puedes registrar ${qtyVolantes} volantes; solo te quedan ${volantesRemaining} disponibles en tu turno.`
      );
      return;
    }

    const qtyMicro = Number(microperforadoCount) || 0;
    if (isMicroperforado && qtyMicro <= 0) {
      setFormError('Indica la cantidad de microperforados.');
      return;
    }

    const now = new Date().toISOString();
    const allPhotos = photos.map((p) => ({ ...p, lat, lng }));
    if (isPrivateProperty && permitPhotoUrl) {
      allPhotos.push({
        id: `ph-perm-${Date.now()}`,
        kind: 'permiso',
        dataUrl: permitPhotoUrl,
        timestamp: now,
        lat,
        lng,
        note: `Permiso firmado por ${ownerName || 'propietario'}`,
      });
    }

    const newPiece: PropagandaPiece = {
      id: `p-${Date.now()}`,
      code: defaultCode,
      type,
      status: isVolanteo || photos.length > 0 ? 'colocada' : 'propuesta',
      stage: config.currentStage,
      street: street.trim(),
      neighborhood: neighborhood.trim() || 'Sin colonia / fraccionamiento',
      electoralSection: electoralSection.trim(),
      lat,
      lng,
      locationCategory: isVolanteo ? 'espacio_permitido' : locationCategory,
      isPrivateProperty,
      ownerName: isPrivateProperty ? ownerName.trim() : undefined,
      ownerPhone: isPrivateProperty ? ownerPhone.trim() : undefined,
      permitAttached: isPrivateProperty ? Boolean(permitPhotoUrl) : false,
      permitPhotoUrl,
      partyIdentified: true,
      materialCompliantArt209: true,
      idIne: !isBrigadista && type === 'espectacular' ? idIne.trim() : undefined,
      idIneVisible: !isBrigadista && type === 'espectacular' ? idIneVisible : undefined,
      heightM: isBrigadista || isVolanteo ? 0 : Number(heightM) || 0,
      widthM: isBrigadista || isVolanteo ? 0 : Number(widthM) || 0,
      costMxn: 0,
      volantesCount: isVolanteo ? qtyVolantes : undefined,
      microperforadoCount: isMicroperforado ? qtyMicro : undefined,
      photos: allPhotos,
      history: [
        {
          id: `h-${Date.now()}`,
          timestamp: now,
          actorRole: session.role,
          actorName: session.userName,
          action: isVolanteo
            ? `Volanteo registrado: ${qtyVolantes} volantes entregados`
            : isOnline
            ? 'Registro inicial en campo'
            : 'Registro inicial en campo (guardado sin conexión)',
          toStatus: isVolanteo || photos.length > 0 ? 'colocada' : 'propuesta',
        },
      ],
      createdAt: now,
      updatedAt: now,
      createdByRole: session.role,
      pendingSync: !isOnline,
      notes: notes.trim() || undefined,
    };

    onSavePiece(newPiece);
  };

  const totalSteps = needsStep2 ? 3 : 2;
  const displayStep = !needsStep2 && step === 3 ? 2 : step;

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {step > 1 && !isVolanteo ? (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setFormError('');
              setStep((s) => (s === 3 && !needsStep2 ? 1 : s === 3 ? 2 : 1));
            }}
          >
            <ArrowLeft size={16} />
            Atrás
          </button>
        ) : onBack ? (
          <button type="button" className="btn btn-outline btn-sm" onClick={onBack}>
            <ArrowLeft size={16} />
            Regresar
          </button>
        ) : (
          <span />
        )}
        <span style={{ fontSize: 12, color: 'var(--primary)', fontWeight: 800 }}>
          {isVolanteo
            ? `Volanteo (${defaultCode})`
            : `Paso ${displayStep} de ${totalSteps} · ${defaultCode}`}
        </span>
      </div>

      {!isVolanteo && (
        <div
          className="wizard-bar"
          style={{ gridTemplateColumns: `repeat(${totalSteps}, 1fr)` }}
        >
          <div className={`wizard-step ${displayStep >= 1 ? 'done' : ''}`} />
          <div className={`wizard-step ${displayStep >= 2 ? 'done' : ''}`} />
          {totalSteps === 3 && <div className={`wizard-step ${displayStep >= 3 ? 'done' : ''}`} />}
        </div>
      )}

      {/* PASO 1 (o Volanteo completo) */}
      {(step === 1 || isVolanteo) && (
        <FadeContent>
        <div className="card">
          <div className="card-title">
            {isVolanteo ? `Registro de Volanteo` : `1. Tipo y Ubicación`}
          </div>

          <div className="field">
            <label>Tipo de propaganda / material</label>
            <select
              className="select"
              value={type}
              onChange={(e) => {
                setType(e.target.value as PropagandaType);
                setFormError('');
              }}
            >
              {availableTypes.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>

          {isMicroperforado && (
            <div className="field">
              <label>Cantidad de microperforados *</label>
              <input
                className="input"
                type="number"
                inputMode="numeric"
                min={1}
                value={microperforadoCount}
                onChange={(e) => setMicroperforadoCount(e.target.value)}
              />
            </div>
          )}

          {isVolanteo ? (
            <>
              {volantesRemaining !== undefined && (
                <div className="alert-box alert-info" style={{ marginBottom: 12 }}>
                  <span>
                    Te quedan <strong>{volantesRemaining}</strong> volantes de{' '}
                    {session.volantesInitial}.
                  </span>
                </div>
              )}

              <div className="field">
                <label>Zona / Calle o crucero donde se entregó *</label>
                <input
                  className="input"
                  placeholder="Ej. Mercado Centro / Av. Obregón"
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                />
              </div>

              <div className="grid-2">
                <div className="field">
                  <label>Colonia / Fraccionamiento</label>
                  <input
                    className="input"
                    placeholder="Ej. Centro / Fracc. Las Palmas"
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Sección electoral *</label>
                  <input
                    className="input"
                    placeholder="Ej. 1245"
                    value={electoralSection}
                    onChange={(e) => setElectoralSection(e.target.value)}
                  />
                </div>
              </div>

              <div className="field">
                <label>¿Cuántos volantes entregaste en esta zona? *</label>
                <input
                  className="input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={volantesCount}
                  onChange={(e) => setVolantesCount(e.target.value)}
                />
              </div>

              <button
                type="button"
                className="btn btn-outline btn-block"
                style={{ marginBottom: 8 }}
                onClick={handleGetGps}
              >
                <Crosshair size={16} />
                Capturar GPS de la zona (opcional)
              </button>
              {gpsStatus && (
                <div style={{ fontSize: 12, color: 'var(--primary)', marginBottom: 8 }}>
                  {gpsStatus}
                </div>
              )}
              {gpsCaptured && (
                <div style={{ marginBottom: 10 }}>
                  <LeafletMap
                    pieces={[previewPiece]}
                    selectedId="preview-gps"
                    height={165}
                    onSelectPiece={() => {}}
                  />
                </div>
              )}

              <div className="field" style={{ marginBottom: 0 }}>
                <label>Notas</label>
                <textarea
                  className="textarea"
                  placeholder="Observaciones del recorrido..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </>
          ) : (
            <>
              <div className="field">
                <label>Tipo de inmueble o espacio</label>
                <select
                  className="select"
                  value={locationCategory}
                  onChange={(e) => setLocationCategory(e.target.value as LocationCategory)}
                >
                  {(Object.keys(LOCATION_LABELS) as LocationCategory[]).map((loc) => (
                    <option key={loc} value={loc}>
                      {LOCATION_LABELS[loc]}
                    </option>
                  ))}
                </select>
              </div>

              {isProhibited && (
                <div className="alert-box alert-danger" style={{ marginBottom: 12 }}>
                  <AlertTriangle size={18} style={{ flexShrink: 0 }} />
                  <span>
                    <strong>UBICACIÓN PROHIBIDA (Art. 250 LGIPE):</strong> Coordinación bloqueará
                    la aprobación de esta ubicación.
                  </span>
                </div>
              )}

              <button
                type="button"
                className="btn btn-outline btn-block"
                style={{ marginBottom: 10 }}
                onClick={handleGetGps}
              >
                <Crosshair size={16} />
                Capturar coordenadas GPS actuales
              </button>
              {gpsStatus && (
                <div style={{ fontSize: 12, color: 'var(--primary)', marginBottom: 8 }}>
                  {gpsStatus}
                </div>
              )}

              {gpsCaptured && (
                <div style={{ marginBottom: 12 }}>
                  <LeafletMap
                    pieces={[previewPiece]}
                    selectedId="preview-gps"
                    height={170}
                    onSelectPiece={() => {}}
                  />
                </div>
              )}

              {nearbyDuplicates.length > 0 && (
                <div
                  className="alert-box alert-warning"
                  style={{ marginBottom: 12, flexDirection: 'column' }}
                >
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <AlertTriangle size={18} />
                    <strong>Posible duplicado detectado ({nearbyDuplicates[0].distanceM} m)</strong>
                  </div>
                  <div style={{ fontSize: 12 }}>
                    Ya existe {nearbyDuplicates[0].piece.code} (
                    {TYPE_LABELS[nearbyDuplicates[0].piece.type]}) en{' '}
                    {nearbyDuplicates[0].piece.street}.
                  </div>
                  <button
                    type="button"
                    className="btn btn-warning btn-sm"
                    onClick={() => onOpenExisting(nearbyDuplicates[0].piece)}
                  >
                    Actualizar {nearbyDuplicates[0].piece.code} en lugar de duplicar
                  </button>
                </div>
              )}

              <div className="field">
                <label>Calle y número / referencia *</label>
                <input
                  className="input"
                  placeholder="Ej. Av. Hidalgo 230 esq. Juárez"
                  value={street}
                  onChange={(e) => setStreet(e.target.value)}
                />
              </div>

              <div className="grid-2">
                <div className="field">
                  <label>Colonia / Fraccionamiento</label>
                  <input
                    className="input"
                    placeholder="Ej. Centro / Fracc. Las Palmas"
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Sección electoral *</label>
                  <input
                    className="input"
                    placeholder="Ej. 1245"
                    value={electoralSection}
                    onChange={(e) => setElectoralSection(e.target.value)}
                  />
                </div>
              </div>
            </>
          )}
        </div>
        </FadeContent>
      )}

      {/* PASO 2 (solo si es propiedad privada o espectacular de Coordinación) */}
      {needsStep2 && step === 2 && (
        <FadeContent>
        <div className="card">
          <div className="card-title">2. Permiso y Datos Legales</div>

          {isPrivateProperty && (
            <div
              style={{
                padding: 12,
                borderRadius: 10,
                background: 'var(--surface-muted)',
                marginBottom: 12,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                Expediente de Propiedad Privada
              </div>
              <div className="field">
                <label>Nombre del propietario o poseedor</label>
                <input
                  className="input"
                  placeholder="Nombre completo"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Teléfono del propietario</label>
                <input
                  className="input"
                  type="tel"
                  placeholder="10 dígitos"
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Carta de permiso firmada</label>
                <label
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    padding: '16px 12px',
                    borderRadius: 10,
                    border: permitPhotoUrl
                      ? '2px solid var(--success)'
                      : '2px dashed var(--border)',
                    background: permitPhotoUrl ? 'var(--success-soft)' : 'var(--surface)',
                    cursor: 'pointer',
                    textAlign: 'center',
                  }}
                >
                  {permitPhotoUrl ? (
                    <>
                      <FileCheck2 size={24} color="var(--success)" />
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--success)' }}>
                        Carta de permiso adjuntada
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        Toca aquí para reemplazar el archivo
                      </span>
                    </>
                  ) : (
                    <>
                      <UploadCloud size={26} color="var(--primary)" />
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
                        Subir o tomar foto de la carta
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        Formatos de imagen desde cámara o galería
                      </span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    style={{ display: 'none' }}
                    onChange={handlePermitUpload}
                  />
                </label>
              </div>
            </div>
          )}

          {!isBrigadista && type === 'espectacular' && (
            <div
              style={{
                padding: 12,
                borderRadius: 10,
                background: 'var(--primary-soft)',
              }}
            >
              <div className="field">
                <label>Código único ID-INE (obligatorio en espectaculares)</label>
                <input
                  className="input"
                  placeholder="Ej. INE-ESP-2027-00123"
                  value={idIne}
                  onChange={(e) => setIdIne(e.target.value)}
                />
              </div>
              <label className="check-row" style={{ marginBottom: 0 }}>
                <input
                  type="checkbox"
                  checked={idIneVisible}
                  onChange={(e) => setIdIneVisible(e.target.checked)}
                />
                <span style={{ fontSize: 13 }}>El código ID-INE es visible en la lona/estructura</span>
              </label>
            </div>
          )}
        </div>
        </FadeContent>
      )}

      {/* PASO 3: Evidencia Fotográfica y Notas (con medidas solo para Coordinación) */}
      {!isVolanteo && step === 3 && (
        <FadeContent>
        <div className="card">
          <div className="card-title">{totalSteps}. Evidencia Fotográfica</div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 0, marginBottom: 10 }}>
            Toma o selecciona una o varias fotografías de la ubicación y la publicidad.
          </p>

          <label className="btn btn-outline btn-block" style={{ cursor: 'pointer', marginBottom: 10 }}>
            <Camera size={16} />
            Tomar o subir una o varias fotos
            <input
              type="file"
              accept="image/*"
              capture="environment"
              multiple
              style={{ display: 'none' }}
              onChange={handleMultiPhotos}
            />
          </label>

          {photos.length > 0 && (
            <>
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--success)',
                  display: 'flex',
                  gap: 4,
                  marginBottom: 8,
                }}
              >
                <CheckCircle2 size={15} /> {photos.length} foto(s) lista(s) con GPS y fecha
              </div>
              <div className="photo-grid" style={{ marginBottom: 12 }}>
                {photos.map((ph, idx) => (
                  <div key={ph.id} className="photo-card" style={{ position: 'relative' }}>
                    <img src={ph.dataUrl} alt={`Evidencia ${idx + 1}`} />
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(ph.id)}
                      aria-label="Eliminar foto"
                      style={{
                        position: 'absolute',
                        top: 6,
                        right: 6,
                        border: 'none',
                        borderRadius: 6,
                        width: 26,
                        height: 26,
                        background: 'rgba(15, 23, 42, 0.75)',
                        color: '#ffffff',
                        display: 'grid',
                        placeItems: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}

          {!isBrigadista && (
            <div className="grid-2">
              <div className="field">
                <label>Alto (metros)</label>
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  value={heightM}
                  onChange={(e) => setHeightM(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Ancho (metros)</label>
                <input
                  className="input"
                  type="number"
                  step="0.1"
                  value={widthM}
                  onChange={(e) => setWidthM(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="field" style={{ marginBottom: 0 }}>
            <label>Notas de campo</label>
            <textarea
              className="textarea"
              placeholder="Observaciones adicionales..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>
        </FadeContent>
      )}

      {formError && (
        <div className="alert-box alert-danger">
          <span>{formError}</span>
        </div>
      )}

      {isVolanteo || step === 3 ? (
        <ClickSpark>
          <button type="submit" className="btn btn-primary btn-block">
            <Save size={18} />
            {isVolanteo
              ? 'Guardar entrega de volantes'
              : isOnline
              ? 'Guardar pieza'
              : 'Guardar sin conexión (en cola)'}
          </button>
        </ClickSpark>
      ) : step === 1 ? (
        <button type="button" className="btn btn-primary btn-block" onClick={goNextFromStep1}>
          {needsStep2 ? 'Siguiente: Permiso y Datos Legales' : 'Siguiente: Evidencia Fotográfica'}
          <ArrowRight size={18} />
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-primary btn-block"
          onClick={() => {
            setFormError('');
            setStep(3);
          }}
        >
          Siguiente: Evidencia Fotográfica
          <ArrowRight size={18} />
        </button>
      )}
    </form>
  );
}
