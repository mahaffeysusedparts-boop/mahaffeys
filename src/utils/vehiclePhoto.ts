export function vehiclePhotoSrc(photoUrl: string | undefined | null, resolve: (url: string) => string = (url) => url) {
  const raw = (photoUrl ?? '').trim();
  if (!raw) return '';
  return resolve(raw) || raw;
}

export function vehicleHasPhoto(photoUrl: string | undefined | null) {
  return Boolean((photoUrl ?? '').trim());
}
