interface DarlinkBrandProps {
  size?: 'sm' | 'md' | 'lg';
  variant?: 'adaptive' | 'onDark';
  className?: string;
}

/**
 * Two-part cohesive Darlink brand mark:
 * bold primary "Dar" + royal-blue / frosted accent "link".
 */
export function DarlinkBrand({
  size = 'md',
  variant = 'adaptive',
  className = '',
}: DarlinkBrandProps) {
  const sizeClass =
    size === 'sm'
      ? 'text-[15px]'
      : size === 'lg'
        ? 'text-2xl sm:text-3xl'
        : 'text-lg sm:text-xl';

  const darColor =
    variant === 'onDark'
      ? 'text-white'
      : 'text-[#0F2D5C] dark:text-white';

  const linkClass =
    variant === 'onDark'
      ? 'bg-gradient-to-r from-[#BFDBFE] via-[#93C5FD] to-[#EBF2FA] bg-clip-text text-transparent drop-shadow-[0_1px_10px_rgba(147,197,253,0.35)]'
      : 'rounded-md bg-[#EBF2FA] px-1 py-0.5 text-[#1D56A3] ring-1 ring-[#DCE7F5] dark:bg-[#1D56A3]/28 dark:text-[#93C5FD] dark:ring-[#3B7DD8]/35';

  const iconSize =
    size === 'sm'
      ? 'h-6 w-6'
      : size === 'lg'
        ? 'h-10 w-10 sm:h-11 sm:w-11'
        : 'h-7 w-7 sm:h-8 sm:w-8';

  return (
    <span
      aria-label="Darlink"
      className={`inline-flex items-center gap-2.5 font-display leading-none tracking-[-0.025em] whitespace-nowrap select-none ${sizeClass} ${className}`}
    >
      <span
        className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#0c3270] shadow-sm ring-1 ring-[#DCE7F5]/70 dark:ring-[#3B7DD8]/35 ${iconSize}`}
      >
        <img
          src="/assets/aistudio/web-app-manifest-192x192_d8f76a65.png"
          alt="Darlink"
          className="h-full w-full object-contain"
        />
      </span>
      <span dir="ltr" className="inline-flex items-baseline gap-0.5">
        <span className={`font-extrabold ${darColor}`}>Dar</span>
        <span className={`font-bold transition-colors duration-200 ${linkClass}`}>
          link
        </span>
      </span>
    </span>
  );
}
