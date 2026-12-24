import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function InstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true);

  const isIos =
    typeof navigator !== 'undefined' &&
    /iphone|ipad|ipod/i.test(navigator.userAgent) &&
    !isStandalone;

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (isStandalone || dismissed || (!deferredPrompt && !isIos)) {
    return null;
  }

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };

  return (
    <div
      className="card"
      style={{
        padding: 12,
        background: 'var(--primary-soft)',
        border: '1px solid var(--border)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <strong style={{ fontSize: 13, color: 'var(--primary)' }}>
          Instalar app en tu teléfono
        </strong>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          style={{ minHeight: 28, padding: '2px 6px' }}
          onClick={() => setDismissed(true)}
          aria-label="Cerrar aviso de instalación"
        >
          <X size={14} />
        </button>
      </div>

      {deferredPrompt ? (
        <button type="button" className="btn btn-primary btn-sm btn-block" onClick={handleInstall}>
          <Download size={15} />
          Instalar en pantalla de inicio
        </button>
      ) : (
        <div style={{ fontSize: 12, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 6 }}>
          <Share size={15} color="var(--primary)" style={{ flexShrink: 0 }} />
          <span>
            En iPhone: toca <strong>Compartir</strong> y elige{' '}
            <strong>«Agregar a pantalla de inicio»</strong>.
          </span>
        </div>
      )}
    </div>
  );
}
