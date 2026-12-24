import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { PropertyImage } from '../types/database';

interface ImageLightboxModalProps {
  images: PropertyImage[];
  activeIndex: number;
  title: string;
  onChangeIndex: (nextIndex: number) => void;
  onClose: () => void;
  closeLabel: string;
}

export function ImageLightboxModal({
  images,
  activeIndex,
  title,
  onChangeIndex,
  onClose,
  closeLabel,
}: ImageLightboxModalProps) {
  const total = images.length;
  const safeIndex = total > 0 ? Math.min(Math.max(activeIndex, 0), total - 1) : 0;
  const current = images[safeIndex];

  useEffect(() => {
    if (!current) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (total > 1 && e.key === 'ArrowRight') {
        e.preventDefault();
        onChangeIndex((safeIndex + 1) % total);
      } else if (total > 1 && e.key === 'ArrowLeft') {
        e.preventDefault();
        onChangeIndex((safeIndex - 1 + total) % total);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [current, safeIndex, total, onChangeIndex, onClose]);

  if (!current?.public_url) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-md sm:p-6"
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        aria-label={closeLabel}
        className="absolute top-4 end-4 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-slate-900/75 text-white transition-colors hover:bg-white/20"
      >
        <X className="h-5 w-5" />
      </button>

      {total > 1 && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((safeIndex - 1 + total) % total);
            }}
            aria-label="Previous image"
            className="absolute start-3 top-1/2 z-10 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-slate-900/75 text-white transition-colors hover:bg-white/20 sm:start-5"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((safeIndex + 1) % total);
            }}
            aria-label="Next image"
            className="absolute end-3 top-1/2 z-10 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-slate-900/75 text-white transition-colors hover:bg-white/20 sm:end-5"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </>
      )}

      <div
        onClick={(e) => e.stopPropagation()}
        className="darlink-modal-enter flex max-h-[90vh] max-w-[92vw] flex-col items-center gap-3"
      >
        <img
          src={current.public_url}
          alt={`${title} — ${safeIndex + 1}`}
          referrerPolicy="no-referrer"
          className="max-h-[80vh] max-w-[90vw] rounded-2xl object-contain shadow-2xl"
        />
        <div className="flex items-center gap-3 text-xs font-medium text-white/85">
          <span className="max-w-[65vw] truncate">{title}</span>
          {total > 1 && (
            <span className="font-mono tabular-nums text-white/65">
              {safeIndex + 1} / {total}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
