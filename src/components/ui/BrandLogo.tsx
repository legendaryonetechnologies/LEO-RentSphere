import React, { useState } from 'react';
import { cn } from '../../lib/format';

interface BrandLogoProps {
  compact?: boolean;
  className?: string;
  invert?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false, className, invert = false }) => {
  const [srcStage, setSrcStage] = useState<'local' | 'remote' | 'fallback'>('local');

  const handleError = () => {
    setSrcStage((prev) => (prev === 'local' ? 'remote' : 'fallback'));
  };

  if (srcStage === 'fallback') {
    return (
      <div
        className={cn(
          'inline-flex items-center justify-center rounded-lg font-display font-bold tracking-tight',
          invert ? 'bg-amber-500 text-slate-950' : 'bg-[var(--accent-primary)] text-white',
          compact ? 'h-8 w-8 text-xs' : 'h-9 px-2.5 text-sm',
          className
        )}
        aria-label="Legendary One"
      >
        LO
      </div>
    );
  }

  return (
    <img
      src={srcStage === 'local' ? '/logo.png' : 'https://www.legendaryone.in/logo.png'}
      alt="Legendary One"
      onError={handleError}
      className={cn(
        'object-contain select-none rounded-md',
        compact ? 'h-8 w-8' : 'h-9 w-9',
        invert ? 'bg-white/95 p-0.5' : '',
        className
      )}
    />
  );
};
