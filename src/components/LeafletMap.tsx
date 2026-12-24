import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { STATUS_LABELS, TYPE_LABELS } from '../legalRules';
import type { PieceStatus, PropagandaPiece } from '../types';

interface Props {
  pieces: PropagandaPiece[];
  selectedId?: string;
  height?: number | string;
  onSelectPiece: (piece: PropagandaPiece) => void;
}

function pinColor(status: PieceStatus): string {
  switch (status) {
    case 'colocada':
      return '#2563eb';
    case 'danada_sustituida':
      return '#d97706';
    case 'retirada':
      return '#16a34a';
    case 'rechazada':
      return '#dc2626';
    default:
      return '#64748b';
  }
}

export function LeafletMap({ pieces, selectedId, height = 340, onSelectPiece }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [24.8091, -107.394],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = layer;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    if (pieces.length === 0) return;

    const bounds: L.LatLngTuple[] = [];

    pieces.forEach((p) => {
      const isSelected = p.id === selectedId;
      const color = pinColor(p.status);
      const marker = L.circleMarker([p.lat, p.lng], {
        radius: isSelected ? 11 : 8,
        color: isSelected ? '#0f172a' : '#ffffff',
        weight: isSelected ? 3 : 2,
        fillColor: color,
        fillOpacity: 0.92,
      });

      marker.bindTooltip(`${p.code} · ${TYPE_LABELS[p.type]} (${STATUS_LABELS[p.status]})`, {
        direction: 'top',
      });

      marker.on('click', () => {
        onSelectPiece(p);
      });

      marker.addTo(layer);
      bounds.push([p.lat, p.lng]);
    });

    if (bounds.length === 1) {
      map.setView(bounds[0], 15);
    } else if (bounds.length > 1 && !selectedId) {
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 15 });
    }
  }, [pieces, selectedId, onSelectPiece]);

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height,
        borderRadius: height === '100%' ? 0 : 10,
        border: height === '100%' ? 'none' : '1px solid var(--border)',
        overflow: 'hidden',
        position: 'relative',
        isolation: 'isolate',
        zIndex: 1,
      }}
    />
  );
}
