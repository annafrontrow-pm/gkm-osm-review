import {loadOsmFiles} from './loadOsmFiles';
import LineString from 'ol/geom/LineString';
import { fromLonLat, toLonLat } from 'ol/proj';
import { squaredDistance } from 'ol/coordinate';
import { isEmpty } from 'ol/extent';

export type OsmCandidate = { line: LineString; length: number; startWay: string; endWay: string; kind: 'geometry' | 'network' };
export async function findOsmCandidates(gkm: LineString[], osmFile: string | readonly string[]): Promise<{ candidates: OsmCandidate[]; summary: string }> {
  if (!gkm.length) throw new Error('GKM-geometri saknas för ärendet.');
  const extent: number[] = [Infinity,Infinity,-Infinity,-Infinity];
  for (const line of gkm) { const e=line.getExtent(); extent[0]=Math.min(extent[0],e[0]);extent[1]=Math.min(extent[1],e[1]);extent[2]=Math.max(extent[2],e[2]);extent[3]=Math.max(extent[3],e[3]); }
  if (isEmpty(extent)) throw new Error('GKM-geometrin saknar utbredning.');
      const sw = toLonLat([extent[0], extent[1]]), ne = toLonLat([extent[2], extent[3]]);
      // Read the locally extracted OSM network. The file is generated from the
      // Sweden PBF and served as a static asset by Vite.
      const data=await loadOsmFiles(typeof osmFile==='string'?[osmFile]:osmFile);
      const osmFeatures = data.features.filter(f => f.geometry?.type === 'LineString' &&
        Array.isArray(f.geometry.coordinates) && f.geometry.coordinates.length > 1 &&
        f.properties?.access !== 'private' && f.properties?.access !== 'no' &&
        f.properties?.foot !== 'no' && f.properties?.foot !== 'private')
        .map(f => ({ line: new LineString(f.geometry!.coordinates!.map(p => fromLonLat([p[0], p[1]]))), properties: f.properties ?? {} }));
      // The extracted OSM node IDs, not coordinate equality, define network topology.
      // Reject partial/misaligned node lists rather than silently creating false connections.
      const invalid = osmFeatures.filter(f => !Array.isArray(f.properties.osm_node_ids) ||
        f.properties.osm_node_ids.length !== f.line.getCoordinates().length ||
        !f.properties.osm_node_ids.every(id => typeof id === 'number' && Number.isSafeInteger(id)));
      if (invalid.length) throw new Error(`OSM-underlaget har ${invalid.length} vägar utan korrekt nodlista. Återskapa filen med nod-ID:n.`);
      const osm = osmFeatures.map(f => f.line);


      if (!osm.length) throw new Error('Inga jämförbara OSM-vägar hittades i den lokala filen.');
      const centerLat = (sw[1] + ne[1]) / 2;
      const scale = 1 / Math.cos(centerLat * Math.PI / 180);
      const tolerance = 5 * scale, step = 3 * scale;
      const uncovered = (point: number[]) => !osm.some(line => squaredDistance(point, line.getClosestPoint(point)) <= tolerance * tolerance);
      const candidates: LineString[] = [];
      for (const geometry of gkm) {
        const coords = geometry.getCoordinates();
        let run: number[][] = [];
        const finish = () => {
          if (run.length > 1) {
            // Keep short uncovered links, including the ~6 m Mölndal case.
            // A candidate still requires at least two sampled points.
            if (new LineString(run).getLength() > 0) candidates.push(new LineString(run));
          }
          run = [];
        };
        for (let i = 0; i < coords.length - 1; i++) {
          const a = coords[i], b = coords[i + 1];
          const length = Math.sqrt(squaredDistance(a, b));
          const n = Math.max(1, Math.ceil(length / step));
          for (let j = 0; j <= n; j++) {
            if (i > 0 && j === 0) continue;
            const t = j / n;
            const point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
            if (uncovered(point)) run.push(point);
            else finish();
          }
        }
        finish();
      }
      // Compare the GKM connection with OSM network connectivity, not just
      // geometric proximity. Use shared OSM node IDs as graph nodes.
      // A large network detour indicates a possible missing direct link.
      const continuityCandidates: LineString[] = [];
      const adjacency = new Map<string, Array<{ key: string; length: number }>>();
      const nodeCoords = new Map<string, number[]>();
      for (const feature of osmFeatures) {
        const coords = feature.line.getCoordinates();
        const ids = feature.properties.osm_node_ids as number[];
        for (let i = 0; i < coords.length; i++) {
          const key = String(ids[i]);
          nodeCoords.set(key, coords[i]);
          if (!adjacency.has(key)) adjacency.set(key, []);
          if (i === 0) continue;
          const previous = String(ids[i - 1]);
          const length = Math.sqrt(squaredDistance(coords[i], coords[i - 1]));
          adjacency.get(key)!.push({ key: previous, length });
          adjacency.get(previous)!.push({ key, length });
        }
      }
      const networkNodes = [...nodeCoords.entries()];
      const nearestNode = (point: number[]) => {
        let best = '', distance = Infinity;
        for (const [key, coord] of networkNodes) {
          const d = squaredDistance(point, coord);
          if (d < distance) { best = key; distance = d; }
        }
        return { key: best, distance: Math.sqrt(distance) };
      };
      const shortestPath = (startKey: string, endKey: string, limit: number) => {
        const distances = new Map<string, number>([[startKey, 0]]);
        const queue: Array<{ key: string; distance: number }> = [{ key: startKey, distance: 0 }];
        while (queue.length) {
          queue.sort((a, b) => b.distance - a.distance);
          const current = queue.pop()!;
          if (current.distance !== distances.get(current.key)) continue;
          if (current.key === endKey) return current.distance;
          if (current.distance > limit) return Infinity;
          for (const edge of adjacency.get(current.key) ?? []) {
            const next = current.distance + edge.length;
            if (next < (distances.get(edge.key) ?? Infinity) && next <= limit) {
              distances.set(edge.key, next);
              queue.push({ key: edge.key, distance: next });
            }
          }
        }
        return Infinity;
      };
      // Compare short overlapping GKM windows with the local OSM network.
      // This localizes a detour instead of marking an entire GKM feature.
      const networkDiagnostics: string[] = [];
      for (const geometry of gkm) {
        const coords = geometry.getCoordinates();
        if (coords.length < 2) continue;
        const sampled: number[][] = [];
        for (let i = 0; i < coords.length - 1; i++) {
          const a = coords[i], b = coords[i + 1];
          const n = Math.max(1, Math.ceil(Math.sqrt(squaredDistance(a, b)) / (3 * scale)));
          for (let j = i === 0 ? 0 : 1; j <= n; j++) {
            const t = j / n;
            sampled.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
          }
        }
        const nodes = sampled.map(nearestNode);
        const missing = new Array(sampled.length).fill(false);
        let inspected = 0;
        // Test local 12-18 m sections, rather than whole-line end points.
        const window = 5;
        for (let i = 0; i + window < sampled.length; i++) {
          const j = i + window;
          if (nodes[i].distance > 8 * scale || nodes[j].distance > 8 * scale) continue;
          const section = new LineString(sampled.slice(i, j + 1));
          const direct = section.getLength();
          const network = shortestPath(nodes[i].key, nodes[j].key, Infinity);
          const attachments = nodes[i].distance + nodes[j].distance;
          inspected++;
          // Allow for discretization to OSM nodes and minor geometry differences.
          // Absolute margin is not a percentage-based detour cutoff.
          if (network > direct + attachments + 3 * scale) {
            // Attribute a window's detour only to its central samples.
            // Marking the entire window previously extended proposals into
            // adjacent sections that already have an OSM counterpart.
            const middle = Math.floor((i + j) / 2);
            missing[middle] = true;
            missing[middle + 1] = true;
          }
        }
        // Merge overlapping windows, preserving the sampled GKM shape.
        let runStart = -1;
        const flush = (end: number) => {
          if (runStart < 0) return;
          const part = new LineString(sampled.slice(runStart, end + 1));
          if (part.getCoordinates().length >= 2 && part.getLength() > 0) continuityCandidates.push(part);
          runStart = -1;
        };
        for (let i = 0; i < missing.length; i++) {
          if (missing[i] && runStart < 0) runStart = i;
          if (!missing[i] && runStart >= 0) flush(i);
        }
        if (runStart >= 0) flush(missing.length - 1);
        networkDiagnostics.push(`Kontrollerade ${inspected} lokala GKM-fönster, ${continuityCandidates.length} nätverkskandidater. Närmaste OSM-noder används som approximation.`);
      }
      candidates.push(...continuityCandidates);

  const nearestWay=(point:number[])=>{
    let best='okänd', distance=Infinity;
    for(const feature of osmFeatures){const d=squaredDistance(point,feature.line.getClosestPoint(point));if(d<distance){best=String(feature.properties.osm_id??'okänd');distance=d;}}
    return best;
  };
  const results=candidates.map((line,index)=>{const coords=line.getCoordinates();return {line,length:line.getLength()/scale,startWay:nearestWay(coords[0]),endWay:nearestWay(coords[coords.length-1]),kind:(index<candidates.length-continuityCandidates.length?'geometry':'network') as 'geometry'|'network'};});
  return {candidates:results,summary:`Jämförde ${gkm.length} GKM-dellinjer med ${osm.length} OSM-vägar. Hittade ${results.length} preliminära kandidater, varav ${continuityCandidates.length} från lokal nätverksjämförelse. Nätverkskontroll: ${networkDiagnostics.join(' | ')}. Närmaste OSM-nod och tillträdesregler bedöms förenklat.`};
}
