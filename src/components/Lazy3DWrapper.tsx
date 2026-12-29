import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';

interface Lazy3DWrapperProps {
  children: React.ReactNode;
  heightClass: string;
  label?: string;
}

/**
 * Defers mounting heavy 3D WebGL components until they are near the viewport,
 * preventing simultaneous .glb downloads on initial page load.
 */
export const Lazy3DWrapper: React.FC<Lazy3DWrapperProps> = ({
  children,
  heightClass,
  label = 'Preparing 3D Scene...',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [shouldRender, setShouldRender] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || shouldRender) return;

    if (typeof IntersectionObserver === 'undefined') {
      setShouldRender(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldRender(true);
          observer.disconnect();
        }
      },
      { rootMargin: '400px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [shouldRender]);

  const fallback = (
    <div className={`w-full ${heightClass} flex flex-col items-center justify-center`}>
      <div className="w-10 h-10 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center mb-2 text-cyan-500">
        <Loader2 className="w-5 h-5 animate-spin" />
      </div>
      <p className="text-xs font-mono text-slate-500 dark:text-slate-400">{label}</p>
    </div>
  );

  return (
    <div ref={containerRef} className={`w-full ${heightClass}`}>
      {shouldRender ? <Suspense fallback={fallback}>{children}</Suspense> : fallback}
    </div>
  );
};
