/** Lancaster, SC — used when the tablet does not share its location. */
export const LANCASTER_SC = { latitude: 34.7204, longitude: -80.7708, label: 'Lancaster, SC' };

export function resolveWeatherQuery(lat: unknown, lon: unknown): { latitude: number; longitude: number; placeLabel: string | null } {
  const hasLat = lat !== undefined && lat !== null && String(lat) !== '';
  const hasLon = lon !== undefined && lon !== null && String(lon) !== '';
  return {
    latitude: Number(hasLat ? lat : LANCASTER_SC.latitude),
    longitude: Number(hasLon ? lon : LANCASTER_SC.longitude),
    placeLabel: hasLat || hasLon ? null : LANCASTER_SC.label,
  };
}
