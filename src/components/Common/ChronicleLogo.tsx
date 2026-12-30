import React from 'react';

export interface ChronicleLogoProps {
  size?: number;
  className?: string;
  mode?: 'vector' | 'raster';
  showWordmark?: boolean;
  subtitle?: string;
  glow?: boolean;
}

/**
 * Novalude brand mark.
 *
 * Surface-only rebrand increment: the component, file, and prop names keep
 * their historical `Chronicle...` identifiers to avoid a broad refactor, but
 * the rendered artwork is the Novalude open-book mark derived from the
 * supplied brand PNG (`public/novalude-mark.png` for light themes and
 * `public/novalude-mark-dark.png`, a champagne/gold recolor, for dark themes).
 * The legacy cyan/purple vector emblem has been removed from visible UI.
 * `mode` is retained for API compatibility; both modes now render the same
 * optimized raster artwork.
 */
export const ChronicleLogo: React.FC<ChronicleLogoProps> = ({
  size = 22,
  className = '',
  mode = 'vector',
  showWordmark = false,
  subtitle,
  glow = false,
}) => {
  const glowStyle: React.CSSProperties = glow
    ? {
        filter:
          'drop-shadow(0 0 6px rgba(199, 152, 104, 0.45)) drop-shadow(0 0 14px rgba(199, 152, 104, 0.22))',
      }
    : {};

  const renderIcon = () => (
    <span
      className={`chronicle-logo-raster novalude-mark ${className}`}
      data-mode={mode}
      style={{ height: `${size}px`, ...glowStyle }}
    >
      <img
        src="/novalude-mark.png"
        alt="Novalude logo"
        className="novalude-logo-img novalude-logo-img-light"
        style={{ height: '100%', width: 'auto' }}
      />
      <img
        src="/novalude-mark-dark.png"
        alt=""
        aria-hidden="true"
        className="novalude-logo-img novalude-logo-img-dark"
        style={{ height: '100%', width: 'auto' }}
      />
    </span>
  );

  if (!showWordmark) {
    return renderIcon();
  }

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.65rem',
        textDecoration: 'none',
        userSelect: 'none',
      }}
      className={`chronicle-brand-group ${className}`}
    >
      {renderIcon()}
      <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1 }}>
        <span
          className="novalude-wordmark"
          style={{ fontSize: `${Math.max(14, Math.round(size * 0.72))}px` }}
        >
          NOVALUDE
        </span>
        {subtitle && (
          <span
            style={{
              fontSize: `${Math.max(9, Math.round(size * 0.38))}px`,
              fontWeight: 600,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: 'var(--gold-primary, #c79868)',
              marginTop: '2px',
            }}
          >
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
};
export default ChronicleLogo;
