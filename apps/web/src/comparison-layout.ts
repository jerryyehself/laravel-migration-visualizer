import type { SchemaState } from '@lmv/migration-core';
import { schemaGraph, graphFit, NODE_WIDTH, type Point } from './schema-graph';
import { layeredLayout, routeKey } from './graph-layout';
/** routes: dagre edge polylines by routeKey(from, to), for edges whose tables keep their layout position. */
export interface GraphLayout { positions: Map<string, Point>; width: number; height: number; routes?: Map<string, Point[]> }
export interface GraphView { focused?: string; zoom: number; pan: Point; positions: Map<string, Point> }
export function initialGraphView(layout: { width: number; height: number }): GraphView {
  return { zoom: graphFit(layout.width, layout.height), pan: { x: 20, y: 20 }, positions: new Map() };
}
// Union only names, visual heights and foreign-key pairs for geometry, never columns or schema data.
export function comparisonLayout(before: SchemaState, after: SchemaState): GraphLayout {
  return geometryLayout([before,after]);
}
export function geometryLayout(schemas: readonly (SchemaState|null)[]):GraphLayout {
  const heights = new Map<string, number>();
  const edges = new Map<string, { from: string; to: string }>();
  for (const schema of schemas) if(schema !== null) {
    const graph = schemaGraph(schema);
    for (const node of graph.nodes) heights.set(node.name, Math.max(heights.get(node.name) ?? 0, node.height));
    for (const edge of graph.edges) edges.set(routeKey(edge.from, edge.to), { from: edge.from, to: edge.to });
  }
  const placed = layeredLayout([...heights].map(([name, height]) => ({ name, height })), [...edges.values()], NODE_WIDTH);
  return { positions: placed.positions, routes: placed.routes, width: placed.width, height: placed.height };
}
