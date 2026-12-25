/** Finding one of many places to go to, which are in groups with names, by a few letters of what somebody looks for. */
import { Array, pipe, String } from "effect";

interface Searched {
  readonly title: string;
  readonly contents: ReadonlyArray<string>;
}

/** Whether each of the words that somebody looks for stands in something. Without words that is so everywhere. */
export const finding = (text: string) => {
  const wanted = pipe(text, String.toLowerCase, String.split(/\s+/u), Array.filter(String.isNonEmpty));
  return (said: string): boolean => {
    const all = String.toLowerCase(said);
    return Array.every(wanted, (word) => String.includes(word)(all));
  };
};

/** The places where each of the words stands, and what of their contents has been found. Without words these are all. */
export const placesIn = <P extends Searched, Named extends { readonly title: string }>(
  groups: ReadonlyArray<Named & { readonly places: ReadonlyArray<P> }>,
  text: string,
) => {
  const isIn = finding(text);
  return pipe(
    groups,
    Array.map(({ places, title, ...group }) => ({
      ...group,
      title,
      places: pipe(
        places,
        Array.map((place) => ({
          ...place,
          contents: isIn(`${title} ${place.title}`) ? [] : Array.filter(place.contents, isIn),
          isShown: isIn(`${title} ${place.title} ${Array.join(place.contents, " ")}`),
        })),
        Array.filter(({ isShown }) => isShown),
      ),
    })),
    Array.filter(({ places }) => Array.isReadonlyArrayNonEmpty(places)),
  );
};
