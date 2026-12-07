/**
 * How the reading workspace is arranged. Both layouts render the same reading state
 * (step, side, selection, search and view); switching only changes where things sit.
 * - files:  migration list on the left, canvas in the middle, details on the right.
 * - canvas: canvas across the full width, migrations as a bottom step strip,
 *           details in a drawer the reader opens when needed.
 */
export type WorkspaceLayout = 'files' | 'canvas';
