// R12.4: Laravel naming conventions used when a migration leaves a name implicit.
// Laravel's inflector covers far more irregular words than this; every name produced here is
// reported as an inference so a person can check it.

/** Str::snake: `OrderItem` → `order_item`. */
export function snake(value: string): string {
  return value.replace(/([a-z\d])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toLowerCase();
}

const irregular = new Map([['person', 'people'], ['child', 'children'], ['man', 'men'], ['woman', 'women'], ['mouse', 'mice'], ['goose', 'geese'], ['foot', 'feet'], ['tooth', 'teeth']]);
const uncountable = new Set(['equipment', 'information', 'rice', 'money', 'species', 'series', 'fish', 'sheep', 'deer', 'news', 'data', 'media', 'metadata', 'feedback', 'software', 'hardware', 'audio', 'staff']);

/** Str::plural of the last snake_case word: `order_item` → `order_items`, `category` → `categories`. */
export function plural(value: string): string {
  const parts = value.split('_'), word = parts.pop()!;
  const lower = word.toLowerCase();
  let result: string;
  if (uncountable.has(lower)) result = word;
  else if (irregular.has(lower)) result = irregular.get(lower)!;
  else if (/[^aeiou]y$/i.test(word)) result = `${word.slice(0, -1)}ies`;
  else if (/(s|x|z|ch|sh)$/i.test(word)) result = `${word}es`;
  else result = `${word}s`;
  return [...parts, result].join('_');
}

