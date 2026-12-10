/** Resolve the generated OSM extract without relying on area names. */
export function areaOsmFile(gid: string | null | undefined): string | null {
  return typeof gid === 'string' && /^[0-9]+$/.test(gid)
    ? 'osm-areas/' + gid + '.geojson'
    : null;
}
