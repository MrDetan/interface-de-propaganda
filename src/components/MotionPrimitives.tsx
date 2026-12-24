import { useEffect, useState, type ReactNode } from 'react';

/** Anima un número desde 0 hasta `value` en ~420ms (estilo Count Up) */
export function CountUp({ value, durationMs = 420 }: { value: number; durationMs?: number }) {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || value === 0) {
      const id = requestAnimationFrame(() => setDisplay(value));
      return () => cancelAnimationFrame(id);
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - (1 - t) ** 3;
      setDisplay(Math.round(value * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, durationMs]);

  return <>{display}</>;
}

/** Transición suave al cambiar de vista o paso (estilo Fade Content) */
export function FadeContent({ children }: { children: ReactNode }) {
  return <div className="rb-fade-in">{children}</div>;
}

/** Elemento de lista con entrada escalonada sutil (estilo Animated List) */
export function AnimatedListItem({
  index,
  children,
}: {
  index: number;
  children: ReactNode;
}) {
  const delay = Math.min(index * 35, 210);
  return (
    <div className="rb-list-in" style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

interface SparkBurst {
  id: number;
  x: number;
  y: number;
}

/** Destello discreto al hacer clic en botones de confirmación (estilo Click Spark) */
export function ClickSpark({
  children,
  color = 'var(--primary)',
}: {
  children: ReactNode;
  color?: string;
}) {
  const [bursts, setBursts] = useState<SparkBurst[]>([]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const id = Date.now() + Math.random();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setBursts((prev) => [...prev, { id, x, y }]);
    setTimeout(() => {
      setBursts((prev) => prev.filter((b) => b.id !== id));
    }, 450);
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      style={{ position: 'relative', display: 'block', width: '100%' }}
    >
      {children}
      {bursts.map((b) => (
        <span
          key={b.id}
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: b.x,
            top: b.y,
            pointerEvents: 'none',
            zIndex: 5,
          }}
        >
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <span
              key={deg}
              className="rb-spark-ray"
              style={{
                background: color,
                transform: `rotate(${deg}deg) translateY(-6px)`,
              }}
            />
          ))}
        </span>
      ))}
    </div>
  );
}
