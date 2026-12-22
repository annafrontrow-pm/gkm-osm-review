import {getDistance} from 'ol/sphere';

type Item = {properties?: Record<string,unknown> | null; geometry?: unknown};
type Position = [number,number];

function position(value: unknown): value is Position {
  return Array.isArray(value) && value.length >= 2 && Number.isFinite(value[0]) &&
    Number.isFinite(value[1]) && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90;
}

function geometry(item: Item) {
  return item.geometry as {type?:string; coordinates?:unknown} | null | undefined;
}

// Compare both assignments because GKM can store a line in either direction.
export function gkmEndpointHints(caseId: string, lines: Item[], stops: Item[]) {
  const matches = lines.filter(f => f.properties?.case_id === caseId);
  if (matches.length !== 1) return [];
  const g = geometry(matches[0]);
  const coords = g?.coordinates;
  if (!Array.isArray(coords)) return [];
  const line = g?.type === 'MultiLineString' && coords.length === 1 ? coords[0]
    : g?.type === 'LineString' ? coords : null;
  if (!Array.isArray(line) || line.length < 2) return [];
  const first = line[0], last = line[line.length - 1];
  if (!position(first) || !position(last)) return [];
  const selected = stops.filter(stop => stop.properties?.case_id === caseId);
  function getStop(role: string) {
    const matches = selected.filter(stop => stop.properties?.role === role);
    if (matches.length !== 1) return;
    const point = geometry(matches[0]);
    if (point?.type !== 'Point' || !position(point.coordinates)) return;
    return {coordinates:point.coordinates, designation:matches[0].properties?.designation};
  }
  const start = getStop('start'), end = getStop('end');
  if (!start || !end) return [];
  const forward = [getDistance(start.coordinates,first), getDistance(end.coordinates,last)];
  const reverse = [getDistance(start.coordinates,last), getDistance(end.coordinates,first)];
  const difference = forward[0] + forward[1] - reverse[0] - reverse[1];
  // If both assignments fit equally well, show only an unambiguous lower bound.
  const ambiguous = Math.abs(difference) < 1;
  const hints: string[] = [];
  for (const [i, stop] of [start,end].entries()) {
    const meters = ambiguous ? Math.min(forward[i],reverse[i]) : (difference <= 0 ? forward : reverse)[i];
    if (meters < 30) continue;
    const label = stop.designation ? 'läge ' + stop.designation : ['startläget','målläget'][i];
    hints.push('Avstånd från ' + label + ' till ' +
      (ambiguous ? 'närmaste linjeände' : 'motsvarande ände av GKM-linjen') +
      ': cirka ' + Math.round(meters) + ' m.');
  }
  return hints;
}

export function missingGkmEndpoints(caseId:string,lines:Item[],stops:Item[]):{coordinates:Position}[]{
  const matches=lines.filter(f=>f.properties?.case_id===caseId);
  if(matches.length!==1)return [];
  const g=geometry(matches[0]),coords=g?.coordinates;
  if(!Array.isArray(coords))return [];
  const line=g?.type==='LineString'?coords:g?.type==='MultiLineString'&&coords.length===1?coords[0]:null;
  if(!Array.isArray(line)||line.length<2)return [];
  const first=line[0],last=line[line.length-1];
  if(!position(first)||!position(last))return [];
  const current=['start','end'].flatMap(role=>{
    const candidates=stops.filter(s=>s.properties?.case_id===caseId&&s.properties?.role===role);
    if(candidates.length!==1)return [];
    const p=geometry(candidates[0]);
    return p?.type==='Point'&&position(p.coordinates)?[p.coordinates]:[];
  });
  if(current.length===2)return [];
  const both=[{coordinates:first},{coordinates:last}];
  if(!current.length)return both;
  const a=getDistance(current[0],first),b=getDistance(current[0],last);
  // Only suppress an end if the known position is effectively coincident.
  if(Math.abs(a-b)<1||Math.min(a,b)>1)return both;
  return [a<b?both[1]:both[0]];
}
