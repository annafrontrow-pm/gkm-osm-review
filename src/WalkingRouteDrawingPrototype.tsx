import { useEffect, useRef, useState } from 'react';
import OLMap from 'ol/Map';
import View from 'ol/View';
import OSM from 'ol/source/OSM';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import GeoJSON from 'ol/format/GeoJSON';
import Draw from 'ol/interaction/Draw';
import Modify from 'ol/interaction/Modify';
import Snap from 'ol/interaction/Snap';
import Feature from 'ol/Feature';
import LineString from 'ol/geom/LineString';
import MultiLineString from 'ol/geom/MultiLineString';
import { Stroke, Style } from 'ol/style';
import { closestOnSegment, squaredDistance } from 'ol/coordinate';
import { isEmpty } from 'ol/extent';
import { fromLonLat, toLonLat } from 'ol/proj';

// Isolated experiment. Not mounted by the production App.
// No writes to review data, existing geometries or OpenStreetMap.
const CASES = [
  { id: '9de2d31abdbd4cb06af9db73-1', label: 'Amhult resecentrum', file: 'amhult-osm-walkways-with-nodes.geojson' },
  { id: 'fb2d56f1aa072762298ecc7b-1', label: 'Brunnsparken till Drottningtorget', file: 'brunnsparken-osm-walkways-with-nodes.geojson' },
  { id: 'a2cc01b3258f54c7825952a7-1', label: 'Mölndals innerstad', file: 'molndal-osm-walkways-with-nodes.geojson' },
  { id: '7d7ed2d7a52322907d23eaf9-1', label: 'Berzeliigatan till Korsvägen', file: 'berzeliigatan-osm-walkways-with-nodes.geojson' },
] as const;
type Collection = { type: 'FeatureCollection'; features: Array<{ properties?: Record<string, unknown> | null; [key: string]: unknown }> };
type ReviewData = { gkm: Collection; otp: Collection };
type DrawingState = 'idle' | 'drawing' | 'editing' | 'splitting' | 'selecting';
type Tags = { highway: string; surface: string; covered: string };
type Section = { start: number; end: number; tags: Tags };
const defaults = (): Tags => ({ highway: 'footway', surface: '', covered: '' });

export default function WalkingRouteDrawingPrototype() {
  const target = useRef<HTMLDivElement>(null);
  const map = useRef<OLMap | null>(null);
  const proposed = useRef(new VectorSource<Feature<LineString>>());
  const draw = useRef<Draw | null>(null);
  const modify = useRef<Modify | null>(null);
  const snap = useRef<Snap | null>(null);
  const referenceSource = useRef(new VectorSource());
  const highlightSource = useRef(new VectorSource<Feature<LineString>>());
  const osmWaysSource = useRef(new VectorSource<Feature<LineString>>());
  const candidateSource = useRef(new VectorSource<Feature<LineString>>());
  const missingGkmSource = useRef(new VectorSource<Feature<LineString>>());
  const beforeEdit = useRef<number[][]>([]);
  const osmVertices = useRef<Array<{ point: number[]; way: string }>>([]);
  const clickHandler = useRef<(coordinate: number[], resolution: number) => void>(() => {});
  const [caseId, setCaseId] = useState<string>(() => { const requested = new URLSearchParams(window.location.search).get('case_id'); return CASES.find(item => item.id === requested)?.id ?? CASES[0].id; });
  const selectedCase = CASES.find(item => item.id === caseId) ?? CASES[0];
  const [reviewData, setReviewData] = useState<ReviewData | null>(null);
  const [state, setState] = useState<DrawingState>('idle');
  const [message, setMessage] = useState('Välj Rita förslag för att skapa en separat linje.');
  const [hasProposal, setHasProposal] = useState(false);
  const [comment, setComment] = useState('');
  const [sections, setSections] = useState<Section[]>([]);
  const [selected, setSelected] = useState(0);
  const [splitAt, setSplitAt] = useState(2);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [osmInspection, setOsmInspection] = useState('OSM-geometrier har inte hämtats.');
  const [osmLoading, setOsmLoading] = useState(false);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [candidateSummaries, setCandidateSummaries] = useState<Array<{ length: number; startWay: string; endWay: string }>>([]);
  const [comparisonResult, setComparisonResult] = useState('Ingen GKM/OSM-jämförelse har körts.');
  const section = sections[selected];
  clickHandler.current = (coordinate, resolution) => {
    const geometry = proposed.current.getFeatures()[0]?.getGeometry();
    if (!geometry || (state !== 'splitting' && state !== 'selecting')) return;
    const points = geometry.getCoordinates();
    let closest = -1, distance = Infinity;
    for (let i = 0; i < points.length - 1; i++) {
      const d = squaredDistance(coordinate, closestOnSegment(coordinate, [points[i], points[i + 1]]));
      if (d < distance) { distance = d; closest = i; }
    }
    if (closest < 0 || distance > (12 * resolution) ** 2) {
      setMessage('Klicka närmare den gröna förbindelsen.'); return;
    }
    const sectionIndex = sections.findIndex(part => closest >= part.start && closest < part.end);
    if (sectionIndex < 0) return;
    if (state === 'selecting') {
      setSelected(sectionIndex);
      setMessage('Delsträckan är vald. Ändra dess taggar i panelen.');
      return;
    }
    const a = points[closest], b = points[closest + 1];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const fraction = Math.max(0, Math.min(1, ((coordinate[0] - a[0]) * dx + (coordinate[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    if (fraction < 0.01 || fraction > 0.99) {
      setMessage('Klicka mellan två befintliga brytpunkter, inte på en ändpunkt.'); return;
    }
    const inserted = [a[0] + fraction * dx, a[1] + fraction * dy];
    const boundary = closest + 1;
    const updated = [...points.slice(0, boundary), inserted, ...points.slice(boundary)];
    const parts = sections.flatMap((part, i) => {
      const start = part.start >= boundary ? part.start + 1 : part.start;
      const end = part.end >= boundary ? part.end + 1 : part.end;
      if (i !== sectionIndex) return [{ ...part, start, end }];
      return [
        { start, end: boundary, tags: { ...part.tags } },
        { start: boundary, end, tags: { ...part.tags } },
      ];
    });
    geometry.setCoordinates(updated);
    setSections(parts);
    setSelected(sectionIndex + 1);
    setMessage('Linjen är delad här. Den nya delsträckan är vald, ange dess taggar.');
  };
  const initialize = (count: number) => { setSections([{ start: 0, end: count - 1, tags: defaults() }]); setSelected(0); };
  const updateTag = (key: keyof Tags, value: string) => setSections(parts => parts.map((part, i) =>
    i === selected ? { ...part, tags: { ...part.tags, [key]: value } } : part));
  const split = () => {
    if (!section || splitAt <= section.start || splitAt >= section.end) return;
    setSections(parts => parts.flatMap((part, i) => i === selected
      ? [{ ...part, end: splitAt }, { ...part, start: splitAt, tags: { ...part.tags } }] : [part]));
    setSelected(selected + 1);
  };
  const merge = () => {
    if (selected < 1) return;
    setSections(parts => parts.flatMap((part, i) =>
      i === selected - 1 ? [{ ...part, end: parts[i + 1].end }] : i === selected ? [] : [part]));
    setSelected(selected - 1);
  };
  const reconcile = () => {
    const points = proposed.current.getFeatures()[0]?.getGeometry()?.getCoordinates() ?? [];
    const old = beforeEdit.current;
    if (old.length >= 2 && points.length >= 2 && old.length !== points.length) {
      setSections(parts => {
        const boundaries = parts.slice(1).map(part => {
          const previous = old[part.start];
          if (!previous) return -1;
          let nearest = -1, distance = Infinity;
          points.forEach((point, i) => {
            const d = squaredDistance(point, previous);
            if (d < distance) { nearest = i; distance = d; }
          });
          return nearest;
        });
        if (boundaries.some((index, i) => index <= 0 || index >= points.length - 1 || (i > 0 && index <= boundaries[i - 1]))) {
          setMessage('Brytpunkterna ändrades. Delsträckornas gränser kunde inte bevaras säkert.');
          return [{ start: 0, end: points.length - 1, tags: parts[0]?.tags ?? defaults() }];
        }
        return parts.map((part, i) => ({
          ...part,
          start: i === 0 ? 0 : boundaries[i - 1],
          end: i === parts.length - 1 ? points.length - 1 : boundaries[i],
        }));
      });
      setSelected(0);
      return;
    }
    const count = proposed.current.getFeatures()[0]?.getGeometry()?.getCoordinates().length ?? 0;
    setSections(parts => count < 2 ? [] : parts.length && parts[parts.length - 1].end === count - 1
      ? parts : [{ start: 0, end: count - 1, tags: parts[0]?.tags ?? defaults() }]);
    setSelected(0);
  };

  useEffect(() => {
    if (!target.current) return;
    const format = new GeoJSON();
    const reference = referenceSource.current;
    const referenceLayer = new VectorLayer({
      source: reference,
      style: feature => new Style({
        stroke: new Stroke({
          color: feature.get('reference_kind') === 'gkm' ? '#2563eb' : '#ea580c',
          width: 5,
          lineDash: feature.get('reference_kind') === 'otp' ? [8, 5] : undefined,
        }),
      }),
    });
    const proposalLayer = new VectorLayer({
      source: proposed.current,
      style: new Style({ stroke: new Stroke({ color: '#16a34a', width: 5 }) }),
    });
    const highlightLayer = new VectorLayer({
      source: highlightSource.current,
      style: [
        new Style({ stroke: new Stroke({ color: '#ffffff', width: 10 }) }),
        new Style({ stroke: new Stroke({ color: '#c026d3', width: 6 }) }),
      ],
    });
    const osmWaysLayer = new VectorLayer({ source: osmWaysSource.current, style: new Style({ stroke: new Stroke({ color: '#7c3aed', width: 4, lineDash: [9, 5] }) }) });
    const candidateLayer = new VectorLayer({ source: candidateSource.current, style: new Style({ stroke: new Stroke({ color: '#dc2626', width: 7 }) }) });
    const missingLayer = new VectorLayer({ source: missingGkmSource.current, style: new Style({ stroke: new Stroke({ color: '#0891b2', width: 8 }) }) });
    const instance = new OLMap({
      target: target.current,
      layers: [new TileLayer({ source: new OSM() }), referenceLayer, osmWaysLayer, candidateLayer, missingLayer, proposalLayer, highlightLayer],
      view: new View({ center: [1300000, 8100000], zoom: 5 }),
    });
    map.current = instance;
    instance.on('singleclick', event => clickHandler.current(event.coordinate, instance.getView().getResolution() ?? 1));
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}review-data.json`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Granskningsdata saknas.');
        return response.json() as Promise<ReviewData>;
      })
      .then(data => {
        setReviewData(data);
        for (const kind of ['gkm', 'otp'] as const) {
          const features = data[kind].features.filter(feature => feature.properties?.case_id === CASES[0].id);
          const parsed = format.readFeatures({ type: 'FeatureCollection', features }, {
            featureProjection: 'EPSG:3857',
            dataProjection: 'EPSG:4326',
          });
          parsed.forEach(feature => feature.set('reference_kind', kind));
          reference.addFeatures(parsed);
        }
        const extent = reference.getExtent();
        if (!extent || isEmpty(extent)) {
          setMessage('Kunde inte hitta Amhultfallet i granskningsdata.');
        } else {
          instance.getView().fit(extent, { padding: [70, 70, 70, 70], maxZoom: 18 });
        }
      })
      .catch(error => {
        if (!controller.signal.aborted) setMessage(String(error));
      });
    return () => {
      controller.abort();
      if (draw.current) instance.removeInteraction(draw.current);
      if (modify.current) instance.removeInteraction(modify.current);
      if (snap.current) instance.removeInteraction(snap.current);
      draw.current = null;
      modify.current = null;
      snap.current = null;
      instance.setTarget(undefined);
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const source = highlightSource.current;
    source.clear();
    const geometry = proposed.current.getFeatures()[0]?.getGeometry();
    if (!geometry || !sections[selected]) return;
    const part = sections[selected];
    source.addFeature(new Feature(new LineString(geometry.getCoordinates().slice(part.start, part.end + 1))));
  }, [sections, selected, hasProposal, state]);

  function removeInteractions() {
    if (!map.current) return;
    if (draw.current) map.current.removeInteraction(draw.current);
    if (modify.current) map.current.removeInteraction(modify.current);
    if (snap.current) map.current.removeInteraction(snap.current);
    draw.current = null;
    modify.current = null;
    snap.current = null;
  }

  function enableReferenceSnapping() {
    if (!map.current) return;
    // Snap must be added after Draw/Modify so it handles pointer events first.
    if (!snapEnabled) return;
    // Conservative snapping: only existing reference vertices, not entire edges.
    // A small tolerance avoids collapsing successive clicks onto the same edge.
    const interaction = new Snap({ source: referenceSource.current, pixelTolerance: 5, edge: false, vertex: true });
    map.current.addInteraction(interaction);
    snap.current = interaction;
  }

  async function compareGkmWithOsm() {
    if (comparisonLoading) return;
    const gkm = referenceSource.current.getFeatures()
      .filter(f => f.get('reference_kind') === 'gkm')
      .flatMap(f => {
        const geometry = f.getGeometry();
        if (geometry instanceof LineString) return [geometry];
        if (geometry instanceof MultiLineString) return geometry.getLineStrings();
        return [];
      });
    if (!gkm.length) { setComparisonResult('Inga GKM-linjer är inlästa för Amhult.'); return; }
    setComparisonLoading(true);
    setCandidateSummaries([]);
    missingGkmSource.current.clear();
    setComparisonResult('Hämtar gångbara OSM-vägar runt GKM-geometrierna...');
    try {
      const extent = referenceSource.current.getExtent();
      if (!extent || isEmpty(extent)) throw new Error('GKM-referenserna saknar giltig kartutbredning.');
      const sw = toLonLat([extent[0], extent[1]]), ne = toLonLat([extent[2], extent[3]]);
      // Read the locally extracted OSM network. The file is generated from the
      // Sweden PBF and served as a static asset by Vite.
      const response = await fetch(`/${selectedCase.file}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Kunde inte läsa lokal OSM-fil (HTTP ${response.status}). Kontrollera public/${selectedCase.file}. Skapa först OSM-utdraget för valt testfall.`);
      const data: { type?: string; features?: Array<{ type?: string; geometry?: { type?: string; coordinates?: number[][] }; properties?: Record<string, string | number | number[]> }> } = await response.json();
      if (data.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
        throw new Error('Den lokala OSM-filen är inte en giltig GeoJSON FeatureCollection.');
      }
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
      osmVertices.current = osmFeatures.flatMap(f => f.line.getCoordinates().map(point => ({ point, way: String(f.properties.osm_id ?? 'okänd') })));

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
      // Diagnostic: identify which OSM ways suppress missing-path candidates.
      // Sample points along the GKM line and report the nearest OSM way.
      const diagnostic: string[] = [];
      for (const geometry of gkm) {
        for (const fraction of [0.25, 0.5, 0.75]) {
          const point = geometry.getCoordinateAt(fraction);
          const matches = osmFeatures.map(f => ({
            properties: f.properties,
            distance: Math.sqrt(squaredDistance(point, f.line.getClosestPoint(point))) / scale,
          })).sort((a, b) => a.distance - b.distance).slice(0, 3);
          diagnostic.push(`${Math.round(fraction * 100)} % av GKM: ${matches.map(m => `OSM ${m.properties.osm_id ?? '?'} (${m.properties.highway ?? 'okänd'}, ${m.distance.toFixed(1)} m, foot=${m.properties.foot ?? 'ej angivet'}, access=${m.properties.access ?? 'ej angivet'})`).join('; ')}`);
        }
      }
      missingGkmSource.current.clear();
      candidates.forEach(line => missingGkmSource.current.addFeature(new Feature(line)));
      setCandidateSummaries(candidates.map(line => {
        const coords = line.getCoordinates();
        const nearestWay = (point: number[]) => {
          let best = '', distance = Infinity;
          for (const feature of osmFeatures) {
            const d = squaredDistance(point, feature.line.getClosestPoint(point));
            if (d < distance) { best = String(feature.properties.osm_id ?? 'okänd'); distance = d; }
          }
          return best;
        };
        return {
          length: line.getLength() / scale,
          startWay: nearestWay(coords[0]),
          endWay: nearestWay(coords[coords.length - 1]),
        };
      }));
      setComparisonResult(`Jämförde ${gkm.length} GKM-dellinjer med ${osm.length} OSM-vägar. Hittade ${candidates.length} preliminära kandidater, varav ${continuityCandidates.length} från lokal nätverksjämförelse. Turkos visar kandidaterna. Nätverkskandidaterna avgränsas med mittpunkterna i överlappande lokala fönster längs GKM, för att minska övermarkering vid ändarna. Gränserna är preliminära och behöver granskas innan ett redigerbart förslag skapas. Nätverksgrafen använder ursprungliga OSM-nod-ID:n, men närmaste nod till GKM är fortfarande en geometrisk approximation. Analysen är preliminär. Toleransen är preliminär och OSM:s tillträdesregler har bara filtrerats förenklat. Nätverkskontroll: ${networkDiagnostics.join(' | ')}. Närmaste OSM-vägar vid tre punkter längs GKM: ${diagnostic.join(' | ')}`);
    } catch (error) {
      setComparisonResult(`Jämförelsen misslyckades: ${String(error)}. Inga befintliga förslag har ändrats.`);
    } finally {
      setComparisonLoading(false);
    }
  }

  async function inspectOsmWays() {
    if (osmLoading) return;
    setOsmLoading(true);
    setOsmInspection('Hämtar de två OSM-vägarna för kontroll...');
    try {
      const ids = ['1566480399', '868843476'];
      const lines = await Promise.all(ids.map(async id => {
        const response = await fetch(`https://api.openstreetmap.org/api/0.6/way/${id}/full`);
        if (!response.ok) throw new Error(`OSM-väg ${id}: HTTP ${response.status}`);
        const xml = new DOMParser().parseFromString(await response.text(), 'application/xml');
        if (xml.querySelector('parsererror')) throw new Error(`Ogiltigt XML för väg ${id}`);
        const nodes = new Map<string, number[]>();
        xml.querySelectorAll('node').forEach(node => {
          const key = node.getAttribute('id');
          const lon = Number(node.getAttribute('lon')), lat = Number(node.getAttribute('lat'));
          if (key && Number.isFinite(lon) && Number.isFinite(lat)) nodes.set(key, fromLonLat([lon, lat]));
        });
        const way = [...xml.querySelectorAll('way')].find(element => element.getAttribute('id') === id);
        if (!way) throw new Error(`OSM-väg ${id} saknas i svaret`);
        const points = [...way.querySelectorAll('nd')].map(nd => nodes.get(nd.getAttribute('ref') ?? ''));
        if (points.length < 2 || points.some(point => !point)) throw new Error(`Ofullständiga noder för väg ${id}`);
        return new LineString(points as number[][]);
      }));
      const candidates: { a: number[]; b: number[]; distance: number }[] = [];
      for (const a of lines[0].getCoordinates()) {
        const b = lines[1].getClosestPoint(a);
        candidates.push({ a, b, distance: Math.sqrt(squaredDistance(a, b)) });
      }
      for (const b of lines[1].getCoordinates()) {
        const a = lines[0].getClosestPoint(b);
        candidates.push({ a, b, distance: Math.sqrt(squaredDistance(a, b)) });
      }
      candidates.sort((a, b) => a.distance - b.distance);
      const best = candidates[0];
      if (!best || !Number.isFinite(best.distance)) throw new Error('Kunde inte beräkna avståndet.');
      osmWaysSource.current.clear();
      candidateSource.current.clear();
      lines.forEach(line => osmWaysSource.current.addFeature(new Feature(line)));
      candidateSource.current.addFeature(new Feature(new LineString([best.a, best.b])));
      const osmExtent = osmWaysSource.current.getExtent();
      if (osmExtent && !isEmpty(osmExtent)) {
        map.current?.getView().fit(osmExtent, { padding: [70, 70, 70, 70], maxZoom: 19 });
      }
      setOsmInspection(`OSM-geometrier hämtade. Väg ${ids[0]}: ${lines[0].getCoordinates().length} noder. Väg ${ids[1]}: ${lines[1].getCoordinates().length} noder. Närmaste beräknade kandidat: cirka ${best.distance.toFixed(1)} meter i kartprojektionen. Lila streckade linjer visar OSM-vägarna, röd linje visar närmaste geometriska kandidat. Detta bekräftar inte att en gångförbindelse finns eller är möjlig.`);
    } catch (error) {
      setOsmInspection(`OSM-kontroll misslyckades: ${String(error)}. Inga ritade förslag har ändrats.`);
    } finally {
      setOsmLoading(false);
    }
  }

  function useCandidate(index: number) {
    const feature = missingGkmSource.current.getFeatures()[index];
    const geometry = feature?.getGeometry();
    if (!(geometry instanceof LineString) || geometry.getCoordinates().length < 2) {
      setMessage('Kandidaten saknar giltig linjegeometri.');
      return;
    }
    if (hasProposal && !window.confirm('Ersätta det nuvarande förslaget? Spara först som GeoJSON om du vill behålla det.')) return;
    removeInteractions();
    proposed.current.clear();
    proposed.current.addFeature(new Feature<LineString>(geometry.clone()));
    initialize(geometry.getCoordinates().length);
    setHasProposal(true);
    setState('idle');
    setComment('');
    setMessage('Kandidaten har kopierats till ett separat grönt utkast. Justera brytpunkterna och granska anslutningarna. Ingen OSM-data har ändrats.');
  }

  function snapProposalEndpointsToOsm() {
    const geometry = proposed.current.getFeatures()[0]?.getGeometry();
    if (!geometry || !osmVertices.current.length) {
      setMessage('Inget förslag eller inga lokalt inlästa OSM-noder finns att ansluta till.');
      return;
    }
    const points = geometry.getCoordinates().map(p => [...p]);
    if (points.length < 2) return;
    const centerLat = toLonLat(points[0])[1];
    const scale = 1 / Math.cos(centerLat * Math.PI / 180);
    const nearest = (p: number[]) => {
      let best: { point: number[]; way: string; distance: number } | null = null;
      for (const vertex of osmVertices.current) {
        const distance = Math.sqrt(squaredDistance(p, vertex.point));
        if (!best || distance < best.distance) best = { ...vertex, distance };
      }
      return best;
    };
    const start = nearest(points[0]), end = nearest(points[points.length - 1]);
    if (!start || !end) return;
    const maxDistance = 8 * scale;
    if (start.distance > maxDistance || end.distance > maxDistance) {
      setMessage(`Ingen automatisk ändring. Närmaste OSM-brytpunkt ligger ${(start.distance / scale).toFixed(1)} m från start och ${(end.distance / scale).toFixed(1)} m från slut. Maxavstånd för detta test är 8 m.`);
      return;
    }
    if (squaredDistance(start.point, end.point) < 0.001) {
      setMessage('Ingen ändring, båda ändpunkterna skulle hamna på samma OSM-brytpunkt.');
      return;
    }
    const confirmed = window.confirm(`Föreslå anslutning till befintliga OSM-brytpunkter?\nStart: väg ${start.way}, ${(start.distance / scale).toFixed(1)} m\nSlut: väg ${end.way}, ${(end.distance / scale).toFixed(1)} m\n\nDetta bekräftar inte att förbindelsen är ruttbar. Granska geometri och tillträde manuellt.`);
    if (!confirmed) return;
    removeInteractions();
    points[0] = [...start.point];
    points[points.length - 1] = [...end.point];
    geometry.setCoordinates(points);
    setState('idle');
    setMessage(`Förslagets ändpunkter flyttades till befintliga OSM-brytpunkter på väg ${start.way} och ${end.way}. Kontrollera anslutningarnas topologi och gångbarhet manuellt innan godkännande.`);
  }

  function startDrawing() {
    if (!map.current) return;
    removeInteractions();
    proposed.current.clear();
    setHasProposal(false);
    const interaction = new Draw({ source: proposed.current, type: 'LineString' });
    interaction.on('drawend', event => {
      initialize((event.feature.getGeometry() as LineString).getCoordinates().length);
      setHasProposal(true);
      setState('idle');
      setMessage('Förslaget är ritat. Du kan nu justera brytpunkterna eller dela upp det i delsträckor.');
      map.current?.removeInteraction(interaction);
      draw.current = null;
    });
    map.current.addInteraction(interaction);
    enableReferenceSnapping();
    draw.current = interaction;
    setState('drawing');
    setMessage('Klicka för brytpunkter och dubbelklicka för att avsluta. Snappning sker endast mot befintliga referensbrytpunkter inom 5 pixlar när den är aktiverad.');
  }

  function editProposal() {
    if (!map.current || !hasProposal) return;
    removeInteractions();
    const interaction = new Modify({ source: proposed.current });
    interaction.on('modifystart', () => { beforeEdit.current = proposed.current.getFeatures()[0]?.getGeometry()?.getCoordinates().map(p => [...p]) ?? []; });
    interaction.on('modifyend', reconcile);
    map.current.addInteraction(interaction);
    enableReferenceSnapping();
    modify.current = interaction;
    setState('editing');
    setMessage('Dra en brytpunkt för att justera förslaget. Valfri snappning mot referensbrytpunkter (5 pixlar).');
  }

  function mapMode(mode: 'splitting' | 'selecting') {
    if (!hasProposal) return;
    removeInteractions();
    setState(mode);
    setMessage(mode === 'splitting'
      ? 'Klicka på den gröna linjen där taggningen ska ändras. Klicka två gånger för att avgränsa exempelvis ett tak.'
      : 'Klicka på en delsträcka för att redigera dess taggar.');
  }

  function cancel() {
    removeInteractions();
    setState('idle');
    setMessage('Ritläget är avslutat. Eventuellt färdigt förslag finns kvar.');
  }

  function reset() {
    removeInteractions();
    proposed.current.clear();
    setHasProposal(false);
    setSections([]);
    setState('idle');
    setMessage('Förslaget är återställt. GKM och OTP är oförändrade.');
  }

  function changeCase(nextId: string) {
    if (!reviewData || nextId === caseId) return;
    if (hasProposal && !window.confirm('Byta testfall? Det aktuella utkastet rensas. Spara det som GeoJSON först om du vill behålla det.')) return;
    removeInteractions();
    proposed.current.clear();
    highlightSource.current.clear();
    osmWaysSource.current.clear();
    candidateSource.current.clear();
    missingGkmSource.current.clear();
    osmVertices.current = [];
    setHasProposal(false);
    setSections([]);
    setSelected(0);
    setComment('');
    setState('idle');
    setCandidateSummaries([]);
    setComparisonResult('Ingen GKM/OSM-jämförelse har körts för valt testfall.');
    setOsmInspection('OSM-geometrier har inte hämtats för valt testfall.');
    referenceSource.current.clear();
    const format = new GeoJSON();
    for (const kind of ['gkm', 'otp'] as const) {
      const features = reviewData[kind].features.filter(feature => feature.properties?.case_id === nextId);
      const parsed = format.readFeatures({ type: 'FeatureCollection', features }, {
        featureProjection: 'EPSG:3857', dataProjection: 'EPSG:4326',
      });
      parsed.forEach(feature => feature.set('reference_kind', kind));
      referenceSource.current.addFeatures(parsed);
    }
    setCaseId(nextId);
    const extent = referenceSource.current.getExtent();
    if (extent && !isEmpty(extent)) {
      map.current?.getView().fit(extent, { padding: [70, 70, 70, 70], maxZoom: 18 });
      setMessage('Testfallet är inläst. Kör jämförelsen när dess lokala OSM-underlag har skapats.');
    } else {
      setMessage('Testfallet saknas i review-data.json eller saknar geometri.');
    }
  }

  function saveDraft() {
    const feature = proposed.current.getFeatures()[0];
    if (!feature || state === 'drawing') return;
    const format = new GeoJSON();
    const geojson = format.writeFeaturesObject([feature], {
      featureProjection: 'EPSG:3857',
      dataProjection: 'EPSG:4326',
    });
    geojson.features[0].properties = {
      case_id: caseId,
      comment,
      status: 'draft',
      source: 'walking-route-drawing-prototype',
      tagged_sections: sections,
    };
    const blob = new Blob([JSON.stringify(geojson, null, 2)], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `walking-route-proposal-${caseId}.geojson`;
    link.click();
    URL.revokeObjectURL(url);
    setMessage('Utkastet har laddats ned som GeoJSON. Ingen serverdata har ändrats.');
  }

  async function openDraft(file: File | undefined) {
    if (!file) return;
    try {
      const json: unknown = JSON.parse(await file.text());
      if (!json || typeof json !== 'object' || !('type' in json) || json.type !== 'FeatureCollection'
        || !('features' in json) || !Array.isArray(json.features) || json.features.length !== 1) {
        throw new Error('Filen måste innehålla exakt ett GeoJSON-förslag.');
      }
      const item: unknown = json.features[0];
      if (!item || typeof item !== 'object' || !('properties' in item) || !item.properties
        || typeof item.properties !== 'object' || !('case_id' in item.properties)
        || item.properties.case_id !== caseId || !('status' in item.properties)
        || item.properties.status !== 'draft' || !('geometry' in item) || !item.geometry
        || typeof item.geometry !== 'object' || !('type' in item.geometry)
        || item.geometry.type !== 'LineString') {
        throw new Error('Filen är inte ett utkast för valt testfall med linjegeometri.');
      }
      const parsed = new GeoJSON().readFeatures(json, {
        featureProjection: 'EPSG:3857',
        dataProjection: 'EPSG:4326',
      });
      if (parsed.length !== 1 || !(parsed[0].getGeometry() instanceof LineString)
        || (parsed[0].getGeometry() as LineString).getCoordinates().length < 2) {
        throw new Error('Linjegeometrin är ogiltig.');
      }
      const geometry = parsed[0].getGeometry() as LineString;
      if (geometry.getCoordinates().some(point => point.length < 2 || !point.every(Number.isFinite))) {
        throw new Error('Linjen innehåller ogiltiga koordinater.');
      }
      removeInteractions();
      proposed.current.clear();
      const feature = new Feature<LineString>(geometry.clone());
      proposed.current.addFeature(feature);
      setComment('comment' in item.properties && typeof item.properties.comment === 'string' ? item.properties.comment : '');
      const saved = (item.properties as Record<string, unknown>).tagged_sections;
      const count = geometry.getCoordinates().length;
      if (Array.isArray(saved) && saved.length > 0 && saved.every((part: unknown, i: number) => {
        if (!part || typeof part !== 'object') return false;
        const p = part as Section;
        return Number.isInteger(p.start) && Number.isInteger(p.end) && p.start < p.end &&
          !!p.tags && typeof p.tags.highway === 'string' && typeof p.tags.surface === 'string' &&
          typeof p.tags.covered === 'string' && (i === 0 ? p.start === 0 : p.start === saved[i - 1].end);
      }) && saved[saved.length - 1].end === count - 1) setSections(saved as Section[]);
      else initialize(count);
      setSelected(0);
      setHasProposal(true);
      setState('idle');
      map.current?.getView().fit(geometry.getExtent(), { padding: [70, 70, 70, 70], maxZoom: 18 });
      setMessage('Utkastet har öppnats. Du kan fortsätta justera linjen.');
    } catch (error) {
      setMessage(`Kunde inte öppna utkastet: ${String(error)}`);
    }
  }

  return (
    <section style={{ display: 'grid', gap: 12 }}>
      <h2>Ritprototyp, {selectedCase.label}</h2>
      <label>Testfall <select value={caseId} onChange={e => changeCase(e.target.value)}>
        {CASES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select></label>
      <div><button type="button" disabled={comparisonLoading} onClick={() => { void compareGkmWithOsm(); }}>{comparisonLoading ? 'Jämför...' : 'Hitta GKM-sträckor som saknas i OSM'}</button><p role="status">{comparisonResult}</p></div>
      {candidateSummaries.length > 0 && <div>
        <strong>Preliminära kandidater för manuell granskning</strong>
        {candidateSummaries.map((candidate, index) => <div key={index} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }}>
          <span>Kandidat {index + 1}: {candidate.length.toFixed(1)} m. Närmaste OSM-väg vid start: {candidate.startWay}, vid slut: {candidate.endWay} (geometrisk närhet, inte verifierade anslutningar).</span>
          <button type="button" onClick={() => useCandidate(index)}>Använd som redigerbart förslag</button>
        </div>)}
      </div>}
      <div><button type="button" onClick={() => { void inspectOsmWays(); }} disabled={osmLoading}>{osmLoading ? 'Hämtar OSM...' : 'Kontrollera OSM-geometrier'}</button><p role="status">{osmInspection}</p></div>
      <p>Turkos: preliminära GKM-delsträckor utan OSM-motsvarighet. Lila streckad: hämtade OSM-vägar. Röd: beräknad geometrisk kandidat, inte godkänd gångväg. Blå: GKM. Orange streckad: OTP. Grön: ditt förslag. <strong>Lila med vit kant: vald delsträcka.</strong> Snappning gäller bara referenslinjernas befintliga brytpunkter (5 pixlar), inte hela linjerna.</p>
      <label><input type="checkbox" checked={snapEnabled} onChange={e => setSnapEnabled(e.target.checked)} disabled={state === 'drawing' || state === 'editing'} /> Snappa mot GKM/OTP-brytpunkter vid ritning och justering</label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button onClick={startDrawing}>Rita förslag</button>
        <button onClick={editProposal} disabled={!hasProposal || state === 'drawing'}>Justera brytpunkter</button>
        <button onClick={snapProposalEndpointsToOsm} disabled={!hasProposal || state === 'drawing' || !osmVertices.current.length}>Föreslå OSM-anslutningar</button>
        <button onClick={() => mapMode('splitting')} disabled={!hasProposal}>Dela här på kartan</button>
        <button onClick={() => mapMode('selecting')} disabled={!hasProposal}>Välj delsträcka på kartan</button>
        <button onClick={cancel} disabled={state === 'idle'}>Avbryt ritläge</button>
        <button onClick={reset} disabled={!hasProposal && state === 'idle'}>Återställ</button>
      </div>
      {hasProposal && <fieldset style={{ display: 'grid', gap: 8 }}>
        <legend>Taggar per delsträcka, {sections.length} delsträckor</legend>
        <p><strong>Vald delsträcka: {selected + 1} av {sections.length}.</strong> Den visas i lila med vit kant. Övriga delsträckor visas gröna. Klicka på ett segment nedan för att välja det.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {sections.map((part, i) => <button key={i} type="button" onClick={() => setSelected(i)}
            aria-pressed={selected === i}
            style={{ border: selected === i ? '3px solid #c026d3' : '1px solid #16a34a', fontWeight: selected === i ? 'bold' : 'normal', padding: '6px 10px' }}>
            {selected === i ? '✓ Vald: ' : ''}Del {i + 1} ({part.tags.covered ? `covered=${part.tags.covered}` : 'covered ej satt'})
          </button>)}
        </div>
        <label>Delsträcka <select value={selected} onChange={e => setSelected(Number(e.target.value))}>
          {sections.map((p, i) => <option key={i} value={i}>{i + 1}: punkt {p.start + 1} till {p.end + 1}</option>)}
        </select></label>
        {section && <>
          <label>highway <select value={section.tags.highway} onChange={e => updateTag('highway', e.target.value)}>
            <option value="footway">footway</option><option value="path">path</option>
            <option value="pedestrian">pedestrian</option><option value="">Ej fastställt</option>
          </select></label>
          <label>surface <select value={section.tags.surface} onChange={e => updateTag('surface', e.target.value)}>
            <option value="">Ej fastställt</option><option value="asphalt">asphalt</option>
            <option value="paving_stones">paving_stones</option><option value="gravel">gravel</option>
          </select></label>
          <label>covered <select value={section.tags.covered} onChange={e => updateTag('covered', e.target.value)}>
            <option value="">Ej fastställt</option><option value="yes">yes</option><option value="no">no</option>
          </select></label>
          <label>Dela vid brytpunkt, punktnummer <input type="number" min={section.start + 2}
            max={section.end} value={splitAt} onChange={e => setSplitAt(Number(e.target.value))} /></label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={split} disabled={state === 'drawing' || splitAt <= section.start || splitAt >= section.end}>Dela</button>
            <button onClick={merge} disabled={state === 'drawing' || selected === 0}>Slå ihop med föregående</button>
          </div>
          <small>Den valda delsträckan markeras i rosa på kartan. En geometrisk brytpunkt delar inte automatiskt taggningen. Vid förändrat antal brytpunkter återställs delsträckorna till en för att undvika felaktig koppling. Ingen OSM-export.</small>
        </>}
      </fieldset>}
      <label htmlFor="proposal-comment">Kommentar till förslaget</label>
      <textarea id="proposal-comment" value={comment} onChange={event => setComment(event.target.value)} rows={2} placeholder="Beskriv varför gångvägen föreslås" />
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <button onClick={saveDraft} disabled={!hasProposal || state === 'drawing'}>Spara utkast (GeoJSON)</button>
        <label>Öppna utkast (GeoJSON) <input type="file" accept=".geojson,.json,application/geo+json" onChange={event => { void openDraft(event.target.files?.[0]); event.target.value = ''; }} /></label>
      </div>
      <p role="status">{message}</p>
      <div ref={target} style={{ height: '65vh', minHeight: 400, width: '100%' }} />
      <small>Experimentell komponent. Utkast sparas enbart som nedladdad fil, ingen serverlagring eller OSM-export.</small>
    </section>
  );
}
