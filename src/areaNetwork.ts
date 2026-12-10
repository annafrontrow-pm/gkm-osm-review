import LineString from 'ol/geom/LineString';

export type AreaEdge = { line: LineString; caseIds: string[] };
export type AreaNetwork = { edges: AreaEdge[]; sharedEdges: number; inputEdges: number };

// Conservative first stage: only identical source edges are shared.
// Do not snap nearby coordinates: separate parallel walkways must remain separate.
export function buildAreaNetwork(routes: Array<{ caseId: string; line: LineString }>): AreaNetwork {
  const edges = new Map<string, { line: LineString; caseIds: Set<string> }>();
  let inputEdges = 0;
  const keyOf = (p: number[]) => p.map(v => v.toFixed(5)).join(',');
  for (const route of routes) {
    const coords = route.line.getCoordinates();
    for (let i = 1; i < coords.length; i++) {
      const a = coords[i - 1], b = coords[i];
      if (a[0] === b[0] && a[1] === b[1]) continue;
      inputEdges++;
      const ak = keyOf(a), bk = keyOf(b);
      const key = ak < bk ? ak + '|' + bk : bk + '|' + ak;
      let edge = edges.get(key);
      if (!edge) {
        edge = { line: new LineString([a, b]), caseIds: new Set<string>() };
        edges.set(key, edge);
      }
      edge.caseIds.add(route.caseId);
    }
  }
  const result = [...edges.values()].map(e => ({ line: e.line, caseIds: [...e.caseIds].sort() }));
  return { edges: result, sharedEdges: result.filter(e => e.caseIds.length > 1).length, inputEdges };
}
