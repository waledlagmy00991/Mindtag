import { usePreferencesStore } from '../store/preferencesStore';
import mindtagLogoLight from '../assets/mindtag-logo-light.png';
import mindtagLogoDark from '../assets/mindtag-logo-dark.png';

interface MindtagLogoProps {
  variant?: 'sidebar' | 'login' | 'topbar';
  className?: string;
}

const VARIANT_CLASSES: Record<NonNullable<MindtagLogoProps['variant']>, string> = {
  sidebar: 'h-11 w-auto',
  topbar: 'h-9 w-auto',
  login: 'h-20 sm:h-24 w-auto',
};

export default function MindtagLogo({ variant = 'sidebar', className = '' }: MindtagLogoProps) {
  const theme = usePreferencesStore((state) => state.theme);
  const src = theme === 'dark' ? mindtagLogoDark : mindtagLogoLight;

  return (
    <img
      src={src}
      alt="Mindtag"
      width={528}
      height={558}
      decoding="async"
      draggable={false}
      className={`${VARIANT_CLASSES[variant]} object-contain shrink-0 select-none ${className}`.trim()}
    />
  );
}
