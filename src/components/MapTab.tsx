import { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { STATUS_LABELS, TYPE_LABELS } from '../legalRules';
import type { PropagandaPiece } from '../types';
import { LeafletMap } from './LeafletMap';

interface Props {
  pieces: PropagandaPiece[];
  isOnline: boolean;
  onOpenDetail: (piece: PropagandaPiece) => void;
}

function latLngToTile(lat: number, lng: number, zoom: number) {
  const n = 2 ** zoom;
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return { x, y };
}

export function MapTab({ pieces, isOnline, onOpenDetail }: Props) {
  const [selectedPiece, setSelectedPiece] = useState<PropagandaPiece | null>(null);
  const [cachingStatus, setCachingStatus] = useState('');

  const handleDownloadOfflineMap = async () => {
    if (!isOnline) return;
    const center = pieces[0] ?? { lat: 24.8091, lng: -107.394 };
    setCachingStatus('Guardando mapa...');
    try {
      const urls: string[] = [];
      for (const z of [13, 14, 15]) {
        const { x, y } = latLngToTile(center.lat, center.lng, z);
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            urls.push(`https://tile.openstreetmap.org/${z}/${x + dx}/${y + dy}.png`);
          }
        }
      }
      const cache = 'caches' in window ? await caches.open('osm-tiles-v1') : null;
      await Promise.all(
        urls.map(async (u) => {
          const res = await fetch(u, { mode: 'cors' });
          if (res.ok && cache) await cache.put(u, res.clone());
        })
      );
      setCachingStatus('Mapa guardado para usar sin señal');
      setTimeout(() => setCachingStatus(''), 3500);
    } catch {
      setCachingStatus('No se pudo descargar la zona');
      setTimeout(() => setCachingStatus(''), 3000);
    }
  };

  return (
    <div
      style={{
        position: 'relative',
        isolation: 'isolate',
        zIndex: 1,
        margin: '-8px -14px -96px',
        height: 'calc(100dvh - 122px)',
        width: 'calc(100% + 28px)',
        overflow: 'hidden',
      }}
    >
      <LeafletMap
        pieces={pieces}
        selectedId={selectedPiece?.id}
        height="100%"
        onSelectPiece={(p) => setSelectedPiece(p)}
      />

      {/* Aviso sin señal o botón para guardar mapa offline */}
      <div
        style={{
          position: 'absolute',
          top: 10,
          left: 52,
          right: 10,
          zIndex: 400,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'flex-end',
          gap: 6,
          pointerEvents: 'none',
        }}
      >
        {!isOnline ? (
          <div
            style={{
              background: 'var(--warning-soft)',
              color: 'var(--warning)',
              border: '1px solid #fde68a',
              borderRadius: 10,
              padding: '5px 10px',
              fontSize: 11,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              pointerEvents: 'auto',
            }}
          >
            <WifiOff size={13} />
            Sin señal: mapa en caché y pines activos
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{
              minHeight: 30,
              padding: '4px 10px',
              fontSize: 11,
              background: 'var(--surface)',
              boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
              pointerEvents: 'auto',
            }}
            onClick={handleDownloadOfflineMap}
          >
            <Download size={13} />
            {cachingStatus || 'Guardar mapa offline'}
          </button>
        )}
      </div>

      {/* Información solo aparece al presionar un pin */}
      {selectedPiece && (
        <div
          className="card"
          style={{
            position: 'absolute',
            left: 10,
            right: 10,
            bottom: 84,
            zIndex: 450,
            boxShadow: '0 6px 20px rgba(0,0,0,0.2)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 6,
              gap: 8,
            }}
          >
            <strong>
              {selectedPiece.code} · {TYPE_LABELS[selectedPiece.type]}
            </strong>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="badge badge-info">{STATUS_LABELS[selectedPiece.status]}</span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ minHeight: 28, padding: '2px 6px' }}
                onClick={() => setSelectedPiece(null)}
                aria-label="Cerrar tarjeta"
              >
                <X size={14} />
              </button>
            </div>
          </div>
          <div className="kv-grid" style={{ marginBottom: 10 }}>
            <div className="kv-full">
              <div className="kv-label">Dirección</div>
              <div className="kv-value">
                {selectedPiece.street}, {selectedPiece.neighborhood}
              </div>
            </div>
            <div>
              <div className="kv-label">Sección</div>
              <div className="kv-value">{selectedPiece.electoralSection}</div>
            </div>
            <div>
              <div className="kv-label">Evidencias</div>
              <div className="kv-value">{selectedPiece.photos.length} foto(s)</div>
            </div>
          </div>
          <button
            className="btn btn-primary btn-block btn-sm"
            onClick={() => onOpenDetail(selectedPiece)}
          >
            Ver detalle completo
          </button>
        </div>
      )}
    </div>
  );
}
