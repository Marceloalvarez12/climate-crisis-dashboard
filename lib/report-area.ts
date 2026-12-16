export function inReportArea({ lat, lng }: { lat: number; lng: number }) {
  return Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
}
