/** The element of `map` under `id`, or undefined when the map has none of its
 *  own. An id comes from a file, an agent or a person: `map['__proto__']` is
 *  what every object inherits from, and changing it changes them all. */
export function own<T>(map: Record<string, T> | undefined, id: string): T | undefined {
  return map && Object.prototype.hasOwnProperty.call(map, id) ? map[id] : undefined
}
