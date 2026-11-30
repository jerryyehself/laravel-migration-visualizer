/**
 * Why the normalizer refused a piece of PHP, as a stable, countable code.
 *
 * Format: `category:detail`, optionally followed by `:subject`, the Laravel method or
 * modifier being processed when the rejection happened, for example
 * `modifier:after`, `blueprint-method:morphs`, `argument:expression:string`.
 * Messages stay human-readable and may change; reasons are the contract for statistics.
 * The full list is documented in docs/compatibility.zh-TW.md.
 */
export class Rejection extends Error {
  subject?: string;
  constructor(readonly kind: string, message: string) { super(message); this.name = 'Rejection'; }
  get reason(): string { return this.subject === undefined ? this.kind : `${this.kind}:${this.subject}`; }
}

export function reject(kind: string, message: string): never {
  throw new Rejection(kind, message);
}

// Only generic kinds take a subject; named kinds such as modifier:after already carry one.
const subjectKinds = /^(argument|combination|inference):/;

/** Run `work`, attributing a generic rejection to `subject` unless an inner call already did. */
export function within<T>(subject: string, work: () => T): T {
  try { return work(); }
  catch (error) {
    if (error instanceof Rejection && error.subject === undefined && subjectKinds.test(error.kind)) error.subject = subject;
    throw error;
  }
}

/** The reason for any error raised while normalizing; non-rejections are unexpected AST shapes. */
export function reasonOf(error: unknown): string {
  return error instanceof Rejection ? error.reason : 'syntax:unexpected-shape';
}
