export function uniqueAreaStopPoints<T extends {stop_point_id?: unknown}>(points: readonly T[]): T[] {
  const seen = new Set<string>();
  return points.filter(point => {
    const id = String(point.stop_point_id ?? '').trim();
    if (!id) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

export function stopMarkerLabel(designation:unknown,_role:unknown,_area:boolean):string {
  return String(designation??'').trim();
}
