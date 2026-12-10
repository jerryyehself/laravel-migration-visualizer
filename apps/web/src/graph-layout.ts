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
  const known = new Set(sorted.map(node => node.name));
  const pairs = [...new Map(edges.filter(e => e.from !== e.to && known.has(e.from) && known.has(e.to))
    .map(e => [routeKey(e.from, e.to), e])).values()].sort((a, b) => compare(routeKey(a.from, a.to), routeKey(b.from, b.to)));
  // R14.3: lay out each group of tables linked by foreign keys on its own, then pack the groups
  // into rows. One dagre run over everything stacks unlinked tables into a single tall column.
  const parent = new Map(sorted.map(node => [node.name, node.name]));
  const root = (name: string): string => { let at = name; while (parent.get(at) !== at) at = parent.get(at)!; return at; };
  for (const edge of pairs) { const a = root(edge.from), b = root(edge.to); if (a !== b) parent.set(a < b ? b : a, a < b ? a : b); }
  const groups = new Map<string, LayoutNode[]>();
  for (const node of sorted) { const key = root(node.name); if (!groups.has(key)) groups.set(key, []); groups.get(key)!.push(node); }
  const blocks = [...groups.values()].map(members => {
    const names = new Set(members.map(node => node.name));
    return placeGroup(members, pairs.filter(edge => names.has(edge.from)), nodeWidth);
  }).sort((a, b) => b.count - a.count || b.height - a.height || compare(a.first, b.first));

  // Shelf packing: rows about as wide as a 16:10 rectangle of the total area, never narrower than
  // the widest group.
  const GAP = 60;
  const area = blocks.reduce((sum, block) => sum + (block.width + GAP) * (block.height + GAP), 0);
  const rowWidth = Math.max(...blocks.map(block => block.width), Math.sqrt(area * 1.6), 0);
  const positions = new Map<string, Point>();
  const routes = new Map<string, Point[]>();
  let x = MARGIN, y = MARGIN, rowHeight = 0, width = 0, height = 0;
  for (const block of blocks) {
    if (x > MARGIN && x - MARGIN + block.width > rowWidth) { x = MARGIN; y += rowHeight + GAP; rowHeight = 0; }
    for (const [name, at] of block.positions) positions.set(name, { x: at.x + x, y: at.y + y });
    for (const [key, points] of block.routes) routes.set(key, points.map(p => ({ x: p.x + x, y: p.y + y })));
    width = Math.max(width, x + block.width); height = Math.max(height, y + block.height);
    x += block.width + GAP; rowHeight = Math.max(rowHeight, block.height);
  }
  return { positions, routes, width: Math.max(550, width + MARGIN), height: Math.max(180, height + MARGIN) };
}

/** One linked group through dagre, positions relative to the group's top-left corner. */
function placeGroup(members: readonly LayoutNode[], pairs: readonly LayoutEdge[], nodeWidth: number) {
  // Table names become graph keys inside dagre; opaque ids keep names such as __proto__ inert.
  const ids = new Map(members.map((node, i) => [node.name, `n${i}`]));
  const g = new graphlib.Graph();
  g.setGraph({ rankdir: 'LR', nodesep: 50, ranksep: 120, marginx: 0, marginy: 0 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const node of members) g.setNode(ids.get(node.name)!, { width: nodeWidth, height: node.height });
  for (const edge of pairs) g.setEdge(ids.get(edge.from)!, ids.get(edge.to)!);
  runDagre(g);
  const positions = new Map<string, Point>();
  let left = Infinity, top = Infinity, right = 0, bottom = 0;
  for (const node of members) {
    const at = g.node(ids.get(node.name)!);
    const point = { x: at.x - nodeWidth / 2, y: at.y - node.height / 2 };
    positions.set(node.name, point);
    left = Math.min(left, point.x); top = Math.min(top, point.y);
    right = Math.max(right, point.x + nodeWidth); bottom = Math.max(bottom, point.y + node.height);
  }
  for (const [name, at] of positions) positions.set(name, { x: at.x - left, y: at.y - top });
  const routes = new Map<string, Point[]>();
  for (const edge of pairs) {
    const points = g.edge(ids.get(edge.from)!, ids.get(edge.to)!)?.points;
    if (points?.length) routes.set(routeKey(edge.from, edge.to), points.map((p: Point) => ({ x: p.x - left, y: p.y - top })));
  }
  return { positions, routes, width: right - left, height: bottom - top, count: members.length, first: members[0].name };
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
