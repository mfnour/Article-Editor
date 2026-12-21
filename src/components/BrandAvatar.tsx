import { useState } from 'react';
import { AVATAR_URL } from '../data/defaults';

interface BrandAvatarProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandAvatarProps['size']>, string> = {
  xs: 'h-6 w-6 rounded-lg',
  sm: 'h-8 w-8 rounded-xl',
  md: 'h-10 w-10 rounded-xl',
  lg: 'h-14 w-14 rounded-2xl',
};

export function BrandAvatar({ size = 'sm', className = '' }: BrandAvatarProps) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      className={`relative shrink-0 overflow-hidden bg-gradient-to-br from-[#5B21B6] to-[#7C3AED] shadow-sm ring-1 ring-black/5 dark:ring-white/10 ${SIZE_CLASSES[size]} ${className}`}
    >
      {!failed ? (
        <img
          src={AVATAR_URL}
          alt="نشان چت آرتیکل — پرنده با شاخه زیتون"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full scale-[1.15] object-cover object-center"
        />
      ) : (
        <svg
          viewBox="0 0 64 64"
          className="h-full w-full p-1.5 text-[#FAF8F5]"
          fill="none"
          aria-label="نشان چت آرتیکل"
        >
          <path
            d="M41 21c3.5 0 6 2.5 6 5.5 0 1.4-.5 2.7-1.4 3.7L51 32l-4.2 1.1C45.5 41 38.6 46 30.5 46c-5.4 0-10.2-2.2-13.5-5.8L11 43l3-7c.6-1.4 1.5-2.6 2.7-3.5l12.8-9.5c2.1-1.6 4.7-2 7.5-2h4Z"
            fill="currentColor"
          />
          <path
            d="M48 28c3.2-1.8 6.4-2.5 9.5-2M50 30c2.2 1.6 3.5 3.6 4.2 6"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="42.5" cy="25" r="1.2" fill="#5B21B6" />
        </svg>
      )}
    </div>
  );
}
