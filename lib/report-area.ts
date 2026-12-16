export function inReportArea({ lat, lng }: { lat: number; lng: number }) {
  return Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= -27 && lat <= -26.5 && lng >= -65.5 && lng <= -65
}
