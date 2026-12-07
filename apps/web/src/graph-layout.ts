import { graphlib, layout as runDagre } from '@dagrejs/dagre';

// Layered ERD layout (R10.3, dagre chosen 2026-12-07). Pure geometry: it receives table names,
// heights and foreign-key pairs, never columns or schema data, and returns positions and routes.
export interface Point { x: number; y: number }
export interface LayoutNode { name: string; height: number }
export interface LayoutEdge { from: string; to: string }
export interface LayeredLayout {
  positions: Map<string, Point>;
  /** Edge polylines keyed by routeKey(from, to); valid only while both tables keep these positions. */
  routes: Map<string, Point[]>;
  width: number;
  height: number;
}

export const routeKey = (from: string, to: string) => JSON.stringify([from, to]);
const MARGIN = 30;
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

/**
 * Lay out tables left to right: a referencing table sits left of the table it references, so an
 * arrow leaves the right edge of the child and enters the left edge of the parent, as edgePath draws.
 * Input order does not matter; nodes and edges are sorted first, so the result is deterministic.
 */
export function layeredLayout(nodes: readonly LayoutNode[], edges: readonly LayoutEdge[], nodeWidth: number): LayeredLayout {
  const sorted = [...nodes].sort((a, b) => compare(a.name, b.name));
  // Table names become graph keys inside dagre; opaque ids keep names such as __proto__ inert.
  const ids = new Map(sorted.map((node, i) => [node.name, `n${i}`]));
  const g = new graphlib.Graph();
  g.setGraph({ rankdir: 'LR', nodesep: 50, ranksep: 120, marginx: MARGIN, marginy: MARGIN });
  g.setDefaultEdgeLabel(() => ({}));
  for (const node of sorted) g.setNode(ids.get(node.name)!, { width: nodeWidth, height: node.height });
  const pairs = [...new Map(edges.filter(e => e.from !== e.to && ids.has(e.from) && ids.has(e.to))
    .map(e => [routeKey(e.from, e.to), e])).values()].sort((a, b) => compare(routeKey(a.from, a.to), routeKey(b.from, b.to)));
  for (const edge of pairs) g.setEdge(ids.get(edge.from)!, ids.get(edge.to)!);
  runDagre(g);

  const positions = new Map<string, Point>();
  let width = 0, height = 0;
  for (const node of sorted) {
    const at = g.node(ids.get(node.name)!);
    const x = at.x - nodeWidth / 2, y = at.y - node.height / 2;
    positions.set(node.name, { x, y });
    width = Math.max(width, x + nodeWidth); height = Math.max(height, y + node.height);
  }
  const routes = new Map<string, Point[]>();
  for (const edge of pairs) {
    const points = g.edge(ids.get(edge.from)!, ids.get(edge.to)!)?.points;
    if (points?.length) routes.set(routeKey(edge.from, edge.to), points.map((p: Point) => ({ x: p.x, y: p.y })));
  }
  return { positions, routes, width: Math.max(550, width + MARGIN), height: Math.max(180, height + MARGIN) };
}

/** A smooth SVG path through a dagre route. */
export function routePath(points: readonly Point[]): string {
  if (points.length < 3) return `M ${points.map(p => `${p.x} ${p.y}`).join(' L ')}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const mid = { x: (points[i].x + points[i + 1].x) / 2, y: (points[i].y + points[i + 1].y) / 2 };
    d += ` Q ${points[i].x} ${points[i].y} ${mid.x} ${mid.y}`;
  }
  const last = points[points.length - 1];
  return `${d} L ${last.x} ${last.y}`;
}
