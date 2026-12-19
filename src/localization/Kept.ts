/** What takes long to make, and is asked for again and again. */
import { Iterable, Option } from "effect";

/**
 * Makes each thing once and keeps it, up to `most` of them. Then the oldest
 * goes, since people can ask for things of which there is no end.
 */
export const kept = <Input, Made extends object>(
  most: number,
  keyOf: (input: Input) => string,
  make: (input: Input) => Made,
): ((input: Input) => Made) => {
  const all = new Map<string, Made>();
  return (input) => {
    const key = keyOf(input);
    const known = all.get(key);
    if (known !== undefined) return known;
    const made = make(input);
    all.set(key, made);
    if (all.size > most) Option.map(Iterable.head(all.keys()), (oldest) => all.delete(oldest));
    return made;
  };
};
