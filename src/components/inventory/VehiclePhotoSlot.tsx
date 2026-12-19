import { sameOriginMediaUrl } from '@/utils/mediaUrl';
import { vehicleHasPhoto, vehiclePhotoSrc } from '@/utils/vehiclePhoto';

export function VehiclePhotoSlot({
  photoUrl,
  alt,
  className = '',
  imgClassName = 'h-full w-full object-cover',
  width,
  height,
}: {
  photoUrl?: string | null;
  alt: string;
  className?: string;
  imgClassName?: string;
  width?: number;
  height?: number;
}) {
  const src = vehiclePhotoSrc(photoUrl, sameOriginMediaUrl);
  if (!vehicleHasPhoto(src)) {
    return (
      <div className={`grid place-items-center bg-slate-900 text-slate-400 ${className}`} aria-label="No vehicle photo">
        <span className="text-xs font-black tracking-[0.2em]">N/A</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading="lazy"
      decoding="async"
      className={imgClassName}
      onError={(event) => {
        const slot = event.currentTarget.parentElement;
        event.currentTarget.remove();
        if (slot && !slot.querySelector('[data-photo-na]')) {
          const placeholder = document.createElement('div');
          placeholder.dataset.photoNa = 'true';
          placeholder.className = 'grid h-full w-full place-items-center bg-slate-900 text-xs font-black tracking-[0.2em] text-slate-400';
          placeholder.textContent = 'N/A';
          slot.appendChild(placeholder);
        }
      }}
    />
  );
}
