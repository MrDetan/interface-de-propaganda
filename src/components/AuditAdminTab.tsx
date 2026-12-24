import { useState } from 'react';
import { Download, FileSpreadsheet, FolderArchive, Printer, Settings } from 'lucide-react';
import {
  STAGE_LABELS,
  STATUS_LABELS,
  TYPE_LABELS,
  evaluateLegalCompliance,
  getElectoralStatus,
} from '../legalRules';
import { downloadFinanzasZip } from '../syncService';
import type { CampaignConfig, ElectoralStage, PropagandaPiece } from '../types';

interface Props {
  pieces: PropagandaPiece[];
  config: CampaignConfig;
  onUpdateConfig: (next: CampaignConfig) => void;
}

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AuditAdminTab({ pieces, config, onUpdateConfig }: Props) {
  const [zipBusy, setZipBusy] = useState(false);
  const [zipMsg, setZipMsg] = useState('');
  const electoral = getElectoralStatus(config);

  const handleDownloadZip = async () => {
    setZipBusy(true);
    setZipMsg('');
    const res = await downloadFinanzasZip('app');
    setZipBusy(false);
    if (!res.ok) setZipMsg(res.error || 'Error al generar ZIP');
  };
  const handleExportCsv = () => {
    const headers = [
      'Codigo',
      'Tipo',
      'Estado',
      'Etapa',
      'Calle',
      'Colonia_Fracc',
      'Seccion',
      'Latitud',
      'Longitud',
      'Alto_m',
      'Ancho_m',
      'Area_m2',
      'ID_INE',
      'ID_INE_Visible',
      'Propiedad_Privada',
      'Propietario',
      'Tel_Propietario',
      'Permiso_Adjunto',
      'Alertas_Legales',
      'Num_Fotos',
    ];

    const esc = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`;

    const rows = pieces.map((p) => {
      const alerts = evaluateLegalCompliance(p)
        .map((a) => a.message)
        .join(' | ');
      return [
        p.code,
        TYPE_LABELS[p.type],
        STATUS_LABELS[p.status],
        STAGE_LABELS[p.stage],
        p.street,
        p.neighborhood,
        p.electoralSection,
        p.lat,
        p.lng,
        p.heightM,
        p.widthM,
        (p.heightM * p.widthM).toFixed(2),
        p.idIne ?? '',
        p.idIneVisible ? 'Si' : 'No',
        p.isPrivateProperty ? 'Si' : 'No',
        p.ownerName ?? '',
        p.ownerPhone ?? '',
        p.permitAttached ? 'Si' : 'No',
        alerts,
        p.photos.length,
      ]
        .map(esc)
        .join(',');
    });

    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    downloadBlob(
      csv,
      `datos_finanzas_${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv;charset=utf-8;'
    );
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      campaign: config,
      pieces,
    };
    downloadBlob(
      JSON.stringify(payload, null, 2),
      `expediente_evidencias_${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
  };

  const handlePrintReport = () => {
    const win = window.open('', '_blank');
    if (!win) return;

    const rowsHtml = pieces
      .map(
        (p) => `
      <div style="border:1px solid #cbd5e1;border-radius:8px;padding:12px;margin-bottom:12px;page-break-inside:avoid;">
        <div style="display:flex;justify-content:space-between;font-weight:bold;">
          <span>${p.code} — ${TYPE_LABELS[p.type]}</span>
          <span>${STATUS_LABELS[p.status]}</span>
        </div>
        <div style="font-size:13px;margin-top:4px;">
          Dirección: ${p.street}, ${p.neighborhood} (Secc. ${p.electoralSection}) | GPS: ${p.lat}, ${p.lng}<br/>
          Medidas: ${p.heightM}×${p.widthM} m<br/>
          ${p.type === 'espectacular' ? `ID-INE: ${p.idIne || 'FALTANTE'} (Visible: ${p.idIneVisible ? 'Sí' : 'No'})<br/>` : ''}
          ${p.isPrivateProperty ? `Propietario: ${p.ownerName || 'N/A'} (${p.ownerPhone || 'N/A'}) | Permiso: ${p.permitAttached ? 'Adjunto' : 'Faltante'}` : ''}
        </div>
        ${
          p.photos.length > 0
            ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
                ${p.photos
                  .map(
                    (ph) =>
                      `<div style="width:150px;font-size:11px;">
                        <img src="${ph.dataUrl}" style="width:150px;height:95px;object-fit:cover;border-radius:4px;border:1px solid #cbd5e1;" />
                        <div>${ph.kind} (${new Date(ph.timestamp).toLocaleDateString('es-MX')})</div>
                      </div>`
                  )
                  .join('')}
              </div>`
            : ''
        }
      </div>`
      )
      .join('');

    win.document.write(`<!doctype html><html><head><title>Reporte de Propaganda</title></head>
      <body style="font-family:sans-serif;padding:20px;color:#0f172a;">
        <h2>Reporte de Ubicaciones y Evidencia — ${config.campaignName}</h2>
        <p>Etapa: ${STAGE_LABELS[config.currentStage]} | Total de registros: <strong>${pieces.length}</strong></p>
        <hr/>
        ${rowsHtml}
        <script>window.print();</script>
      </body></html>`);
    win.document.close();
  };

  return (
    <>
      <div className="card">
        <div className="card-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <FileSpreadsheet size={18} color="var(--primary)" />
            Exportar Datos para Finanzas
          </span>
        </div>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
          Exporta ubicaciones, GPS, medidas, permisos, ID-INE y evidencias fotográficas para
          compartirlas con el equipo de Finanzas.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            className="btn btn-primary btn-block"
            disabled={zipBusy}
            onClick={() => void handleDownloadZip()}
          >
            <FolderArchive size={16} />
            {zipBusy ? 'Empaquetando ZIP con fotos...' : 'Descargar paquete ZIP Finanzas (CSV + fotos)'}
          </button>
          {zipMsg && (
            <div style={{ fontSize: 12, color: 'var(--danger)' }}>{zipMsg}</div>
          )}
          <button className="btn btn-outline btn-block" onClick={handleExportCsv}>
            <Download size={16} />
            Exportar tabla CSV (Excel)
          </button>
          <button className="btn btn-outline btn-block" onClick={handleExportJson}>
            <Download size={16} />
            Exportar expediente completo JSON (con fotos)
          </button>
          <button className="btn btn-outline btn-block" onClick={handlePrintReport}>
            <Printer size={16} />
            Imprimir / Guardar PDF con fotos
          </button>
        </div>
      </div>

      <div className="card">
        <div className="card-title">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Settings size={18} color="var(--primary)" />
            Etapa Electoral
          </span>
        </div>

        <div className="field">
          <label>Etapa electoral actual</label>
          <select
            className="select"
            value={config.currentStage}
            onChange={(e) =>
              onUpdateConfig({ ...config, currentStage: e.target.value as ElectoralStage })
            }
          >
            {(Object.keys(STAGE_LABELS) as ElectoralStage[]).map((st) => (
              <option key={st} value={st}>
                {STAGE_LABELS[st]}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>Fecha jornada electoral (calcula veda y 7 días de retiro automático)</label>
          <input
            className="input"
            type="date"
            value={config.electionDate}
            onChange={(e) => onUpdateConfig({ ...config, electionDate: e.target.value })}
          />
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={config.autoStage !== false}
            onChange={(e) => onUpdateConfig({ ...config, autoStage: e.target.checked })}
          />
          <span>
            Activar veda (3 días antes) y retiro (7 días después) automáticamente · Estado actual:{' '}
            <strong>{STAGE_LABELS[electoral.effectiveStage]}</strong>
          </span>
        </label>
      </div>
    </>
  );
}
