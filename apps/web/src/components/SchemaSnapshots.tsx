import type { SourceNavigation, StructureQuery } from '../operation-sources';
import type { Dispatch,SetStateAction } from 'react';
import type { GraphLayout,GraphView } from '../comparison-layout';
import { useId, useState } from 'react';
import type { ProjectAnalysis } from '@lmv/migration-core';
import { schemaSnapshotChoices } from '../schema-snapshots';
import { SchemaGraph } from './SchemaGraph';
import { SchemaComparison } from './SchemaComparison';

export function SchemaSnapshots({ result, onSource, onSelectionChange, selectedId, onSelectSnapshot, focusTarget, selection, onSelectObject, hideDetails, showSelector = true, layout,view,onViewChange,hideControls, emphasis }: { emphasis?: readonly string[] | null; selection?:StructureQuery; onSelectObject?:(query:StructureQuery | undefined)=>void; hideDetails?:boolean; layout?:GraphLayout; view?:GraphView; onViewChange?:Dispatch<SetStateAction<GraphView>>; hideControls?:boolean; showSelector?:boolean; selectedId?: string; onSelectSnapshot?: (id:string)=>void; focusTarget?: {query:StructureQuery; request:number}; result: ProjectAnalysis; onSource?: SourceNavigation; onSelectionChange?: () => void }) {
  const id = useId();
  const [selected, setSelected] = useState('final');
  const choices = schemaSnapshotChoices(result);
  const active = choices.find(choice => choice.id === (selectedId ?? selected)) ?? choices[0];
  // R14.3: a single before/after view also marks what this migration changed.
  const sided = /^(before|after)-(\d+)$/.exec(active.id);
  const sideDiff = sided ? result.migrations[Number(sided[2])]?.diff ?? undefined : undefined;
  const side = sided?.[1] === 'before' ? 'before' : 'after';
  const shortLabel = active.id === 'final' ? '最終結構' : active.id === 'initial' ? '初始結構' : side === 'before' ? '套用前' : '套用後';
  return <section aria-label="結構圖">
    {showSelector && <><label htmlFor={id}>選擇時點</label>
    <select id={id} value={active.id} onChange={event => { onSelectionChange?.(); setSelected(event.target.value); onSelectSnapshot?.(event.target.value); }}>
      {choices.map(choice => <option key={choice.id} value={choice.id}>{choice.label}{choice.schema === null ? '（未知）' : ''}</option>)}
    </select></>}
    {active.schema === null ? <section aria-label={`${active.label} ERD`}>
      <h2 className={hideControls ? 'graph-label' : undefined}>{hideControls ? shortLabel : active.label}</h2><p className="unavailable" role="status">{active.unavailable}</p>
    </section> : active.comparison ? <SchemaComparison step={active.comparison} selection={selection} onSelectObject={onSelectObject} hideDetails={hideDetails} layout={layout} view={view} onViewChange={onViewChange} hideControls={hideControls} emphasis={emphasis} analysis={result} onSource={onSource} onSelectionChange={onSelectionChange} /> : <SchemaGraph emphasis={emphasis} initialSelection={focusTarget?.query ?? selection} schema={active.schema} uncertain={active.uncertain} title={hideControls ? shortLabel : `${active.label} ERD`} diff={sideDiff} side={side} selection={selection} onSelectObject={onSelectObject} hideDetails={hideDetails} layout={layout} view={view} onViewChange={onViewChange} hideControls={hideControls} analysis={result} onSource={onSource} onSelectionChange={onSelectionChange} />}
  </section>;
}
