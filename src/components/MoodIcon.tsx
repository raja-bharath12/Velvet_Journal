import React from 'react';

interface MoodIconProps {
  mood: number; // 1..5
  styleIndex?: number; // 0..5 (ALL FREE!)
  size?: number;
  className?: string;
}

const STYLE_COLORED_OUTLINE = ['#e53935', '#3b82f6', '#8a8a93', '#7cb342', '#179b3e'];
const STYLE_SOLID_BOLD = ['#e53935', '#2f72e0', '#85858e', '#74b816', '#189639'];
const STYLE_QUIRKY = ['#e03c28', '#396ee8', '#8a8b94', '#74b816', '#179639'];

export const MoodIcon: React.FC<MoodIconProps> = ({
  mood,
  styleIndex = 1,
  size = 28,
  className = '',
}) => {
  const m = Math.min(5, Math.max(1, Math.round(mood)));
  const idx = m - 1;
  const s = Math.min(5, Math.max(0, Math.round(styleIndex)));

  // Style 0: Monochrome line art
  // Style 1: Colored outline
  if (s === 0 || s === 1) {
    const stroke = s === 0 ? 'var(--mood-mono, #d8d4d8)' : STYLE_COLORED_OUTLINE[idx];
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <circle cx="16" cy="16" r="13" stroke={stroke} strokeWidth="2.1" />
        {m === 1 && (
          <>
            <path d="M9.5 11.5 L13.5 13.5" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
            <path d="M22.5 11.5 L18.5 13.5" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
            <circle cx="11.5" cy="14.5" r="1.2" fill={stroke} />
            <circle cx="20.5" cy="14.5" r="1.2" fill={stroke} />
            <path d="M10.5 22.5 C12.5 19, 19.5 19, 21.5 22.5" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          </>
        )}
        {m === 2 && (
          <>
            <circle cx="11.5" cy="13" r="1.6" fill={stroke} />
            <circle cx="20.5" cy="13" r="1.6" fill={stroke} />
            <path d="M11 22 C13 19.5, 19 19.5, 21 22" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          </>
        )}
        {m === 3 && (
          <>
            <circle cx="11.5" cy="13" r="1.6" fill={stroke} />
            <circle cx="20.5" cy="13" r="1.6" fill={stroke} />
            <line x1="11" y1="20.5" x2="21" y2="20.5" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          </>
        )}
        {m === 4 && (
          <>
            <circle cx="11.5" cy="13" r="1.6" fill={stroke} />
            <circle cx="20.5" cy="13" r="1.6" fill={stroke} />
            <path d="M10.8 19.2 C13 22.6, 19 22.6, 21.2 19.2" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          </>
        )}
        {m === 5 && (
          <>
            <circle cx="11.5" cy="12.8" r="1.6" fill={stroke} />
            <circle cx="20.5" cy="12.8" r="1.6" fill={stroke} />
            <path d="M9.8 18.2 C11.5 23.6, 20.5 23.6, 22.2 18.2 Z" stroke={stroke} strokeWidth="1.9" strokeLinejoin="round" />
          </>
        )}
      </svg>
    );
  }

  // Style 2: Monochrome solid filled circle
  // Style 3: Colored solid filled circle
  if (s === 2 || s === 3) {
    const fill = s === 2 ? 'var(--mood-mono, #ece9ec)' : STYLE_SOLID_BOLD[idx];
    const feat = s === 2 ? '#231f21' : '#181416';
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
        <circle cx="16" cy="16" r="13.5" fill={fill} />
        {m === 1 && (
          <>
            <path d="M9.2 11.2 L13.8 13.4" stroke={feat} strokeWidth="2.1" strokeLinecap="round" />
            <path d="M22.8 11.2 L18.2 13.4" stroke={feat} strokeWidth="2.1" strokeLinecap="round" />
            <circle cx="11.5" cy="14.7" r="1.35" fill={feat} />
            <circle cx="20.5" cy="14.7" r="1.35" fill={feat} />
            <path d="M10.5 22.5 C12.5 18.6, 19.5 18.6, 21.5 22.5" stroke={feat} strokeWidth="2.1" strokeLinecap="round" />
          </>
        )}
        {m === 2 && (
          <>
            <circle cx="11.5" cy="13.2" r="1.65" fill={feat} />
            <circle cx="20.5" cy="13.2" r="1.65" fill={feat} />
            <path d="M11 22 C13 19.2, 19 19.2, 21 22" stroke={feat} strokeWidth="2.1" strokeLinecap="round" />
          </>
        )}
        {m === 3 && (
          <>
            <circle cx="11.5" cy="13.2" r="1.65" fill={feat} />
            <circle cx="20.5" cy="13.2" r="1.65" fill={feat} />
            <line x1="11" y1="20.5" x2="21" y2="20.5" stroke={feat} strokeWidth="2.1" strokeLinecap="round" />
          </>
        )}
        {m === 4 && (
          <>
            <circle cx="11.5" cy="13.2" r="1.65" fill={feat} />
            <circle cx="20.5" cy="13.2" r="1.65" fill={feat} />
            <path d="M10.6 18.8 C12.8 22.8, 19.2 22.8, 21.4 18.8" stroke={feat} strokeWidth="2.1" strokeLinecap="round" />
          </>
        )}
        {m === 5 && (
          <>
            <circle cx="11.5" cy="12.8" r="1.65" fill={feat} />
            <circle cx="20.5" cy="12.8" r="1.65" fill={feat} />
            <path d="M9.8 18.2 C11.5 23.8, 20.5 23.8, 22.2 18.2 Z" fill={feat} />
          </>
        )}
      </svg>
    );
  }

  // Style 4: Warm yellow expressive emoji faces
  if (s === 4) {
    const yellows = ['#f7c600', '#ffd000', '#ffd61a', '#ffd91f', '#ffdb24'];
    const feat = '#292218';
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
        <circle cx="16" cy="16" r="13.5" fill={yellows[idx]} />
        {m === 1 && (
          <>
            <path d="M8.8 11 L13.8 13.6" stroke={feat} strokeWidth="2.1" strokeLinecap="round" />
            <path d="M23.2 11 L18.2 13.6" stroke={feat} strokeWidth="2.1" strokeLinecap="round" />
            <circle cx="11.4" cy="15" r="1.6" fill={feat} />
            <circle cx="20.6" cy="15" r="1.6" fill={feat} />
            <path d="M10.5 23 C12.5 19.2, 19.5 19.2, 21.5 23" stroke={feat} strokeWidth="2.2" strokeLinecap="round" />
          </>
        )}
        {m === 2 && (
          <>
            <circle cx="11.5" cy="13.5" r="1.7" fill={feat} />
            <circle cx="20.5" cy="13.5" r="1.7" fill={feat} />
            <path d="M11 22 C13.2 19.6, 18.8 19.6, 21 22" stroke={feat} strokeWidth="2.1" strokeLinecap="round" />
          </>
        )}
        {m === 3 && (
          <>
            <circle cx="11.5" cy="13.5" r="1.7" fill={feat} />
            <circle cx="20.5" cy="13.5" r="1.7" fill={feat} />
            <line x1="11.2" y1="20.8" x2="20.8" y2="20.8" stroke={feat} strokeWidth="2.1" strokeLinecap="round" />
          </>
        )}
        {m === 4 && (
          <>
            <circle cx="11.5" cy="13.2" r="1.75" fill={feat} />
            <circle cx="20.5" cy="13.2" r="1.75" fill={feat} />
            <path d="M10.5 18.8 C12.8 22.8, 19.2 22.8, 21.5 18.8" stroke={feat} strokeWidth="2.2" strokeLinecap="round" />
          </>
        )}
        {m === 5 && (
          <>
            <path d="M9.2 14 C10.3 11.2, 12.7 11.2, 13.8 14" stroke={feat} strokeWidth="2.2" strokeLinecap="round" />
            <path d="M18.2 14 C19.3 11.2, 21.7 11.2, 22.8 14" stroke={feat} strokeWidth="2.2" strokeLinecap="round" />
            <path d="M9.6 18 C11.4 24, 20.6 24, 22.4 18 Z" fill={feat} />
            <path d="M11.6 18.9 L20.4 18.9 C19.8 20.4, 12.2 20.4, 11.6 18.9 Z" fill="#ffffff" />
          </>
        )}
      </svg>
    );
  }

  // Style 5: Quirky white-eyed expressive colorful faces
  const fill = STYLE_QUIRKY[idx];
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <circle cx="16" cy="16" r="13.5" fill={fill} />
      <circle cx="11.5" cy="13" r="2.8" fill="#ffffff" />
      <circle cx="20.5" cy="13" r="2.8" fill="#ffffff" />
      <circle cx={m === 1 ? 12.1 : 11.5} cy={m === 2 ? 13.7 : 13} r="1.25" fill="#1b181a" />
      <circle cx={m === 1 ? 19.9 : 20.5} cy={m === 2 ? 13.7 : 13} r="1.25" fill="#1b181a" />
      {m === 1 && (
        <>
          <path d="M8.5 9.2 L13.8 11.3" stroke="#1b181a" strokeWidth="1.9" strokeLinecap="round" />
          <path d="M23.5 9.2 L18.2 11.3" stroke="#1b181a" strokeWidth="1.9" strokeLinecap="round" />
          <path d="M11 22.5 C13 19.2, 19 19.2, 21 22.5" stroke="#1b181a" strokeWidth="2.1" strokeLinecap="round" />
        </>
      )}
      {m === 2 && (
        <path d="M11.5 22 C13.5 19.8, 18.5 19.8, 20.5 22" stroke="#1b181a" strokeWidth="2.1" strokeLinecap="round" />
      )}
      {m === 3 && (
        <line x1="11.5" y1="20.8" x2="20.5" y2="20.8" stroke="#1b181a" strokeWidth="2.1" strokeLinecap="round" />
      )}
      {m === 4 && (
        <path d="M10.8 19 C13 22.8, 19 22.8, 21.2 19" stroke="#1b181a" strokeWidth="2.1" strokeLinecap="round" />
      )}
      {m === 5 && (
        <>
          <path d="M10.5 19.2 C12.8 23.4, 19.2 23.4, 21.5 19.2 Z" fill="#ffffff" />
          <path d="M10.5 19.2 C12.8 23.4, 19.2 23.4, 21.5 19.2 Z" stroke="#1b181a" strokeWidth="1.5" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
};
