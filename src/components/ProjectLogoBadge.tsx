import React, { useState, useEffect } from 'react';
import { getProjectInitials } from '../utils/projectLogo.ts';

interface ProjectLogoBadgeProps {
  name: string;
  logoUrl?: string | null;
  sizeClass?: string;
  imageContainerClass?: string;
  roundedClass?: string;
  textClass?: string;
}

function detectLightLogo(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const size = 32;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(false);
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        let totalLum = 0;
        let opaqueCount = 0;
        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a > 40) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            totalLum += 0.299 * r + 0.587 * g + 0.114 * b;
            opaqueCount++;
          }
        }
        if (opaqueCount === 0) return resolve(false);
        resolve(totalLum / opaqueCount > 195);
      } catch {
        resolve(false);
      }
    };
    img.onerror = () => resolve(false);
    img.src = src;
  });
}

export const ProjectLogoBadge: React.FC<ProjectLogoBadgeProps> = ({
  name,
  logoUrl,
  sizeClass = 'w-11 h-11',
  imageContainerClass = 'h-11 max-w-[110px] px-2 py-1',
  roundedClass = 'rounded-xl',
  textClass = 'text-sm',
}) => {
  const [imgError, setImgError] = useState(false);
  const [isLightLogo, setIsLightLogo] = useState(false);

  useEffect(() => {
    setImgError(false);
    setIsLightLogo(false);
    if (!logoUrl) return;
    let cancelled = false;
    detectLightLogo(logoUrl).then((light) => {
      if (!cancelled) setIsLightLogo(light);
    });
    return () => {
      cancelled = true;
    };
  }, [logoUrl]);

  if (logoUrl && !imgError) {
    return (
      <div
        className={`${imageContainerClass} ${roundedClass} shrink-0 inline-flex items-center justify-center overflow-hidden border shadow-2xs transition-colors ${
          isLightLogo
            ? 'bg-[#231E1B] border-[#3A332E]'
            : 'bg-[#FAF8F4] border-[#E8E2D5]'
        }`}
      >
        <img
          src={logoUrl}
          alt={`${name} logo`}
          onError={() => setImgError(true)}
          className="max-h-full w-auto max-w-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} ${roundedClass} shrink-0 flex items-center justify-center bg-[#FBF0EC] text-[#C85A32] border border-[#F0D5C9] font-serif font-bold ${textClass} select-none shadow-2xs`}
      aria-label={`${name} initials`}
    >
      {getProjectInitials(name)}
    </div>
  );
};
