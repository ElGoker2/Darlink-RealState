import type { ReactNode } from 'react';
import architecturalBg from '../../assets/images/architectural_residential_bg_1798110409803.jpg';

interface ArchitecturalGlassBannerProps {
  children: ReactNode;
  className?: string;
  hideBackgroundImage?: boolean;
}

export function ArchitecturalGlassBanner({
  children,
  className = '',
  hideBackgroundImage = false,
}: ArchitecturalGlassBannerProps) {
  return (
    <section className={`arch-glass-banner ${className}`}>
      {!hideBackgroundImage && (
        <img
          src={architecturalBg}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
        />
      )}
      <div
        aria-hidden="true"
        className="arch-glass-overlay pointer-events-none absolute inset-0"
      />
      <div className="relative z-10">{children}</div>
    </section>
  );
}
