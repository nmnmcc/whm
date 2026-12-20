/** Small documents in XML, as some systems want to be asked in. */
import { Array, Predicate, Record, type Schema, Stream, String } from "effect";
import { Xml } from "effect/encoding";

export const element = (name: string, ...children: Xml.Element["children"]): Xml.Element => ({
  name,
  attributes: {},
  children,
});

export const write = (document: Xml.Element) =>
  Stream.make<ReadonlyArray<Xml.Event>>(
    { _tag: "Declaration", version: "1.0", encoding: "UTF-8" },
    ...Xml.toEvents(document),
  ).pipe(Stream.pipeThroughChannel(Xml.encodeString()), Stream.mkString);

/** The elements at a path from the root, in which `*` stands for any name. */
export const elementsAt = (path: ReadonlyArray<string>, text: string) =>
  Stream.make(text).pipe(
    Stream.pipeThroughChannel(Xml.decodeString()),
    Stream.pipeThroughChannel(Xml.elements(path)),
    Stream.runCollect,
  );

export const elementsIn = ({ children }: Xml.Element): ReadonlyArray<Xml.Element> =>
  Array.filter(children, (child): child is Xml.Element => !Predicate.isString(child));

/** The text of an element, or its elements by their names. */
export const contentOf = (parent: Xml.Element): Schema.Json => {
  const elements = elementsIn(parent);
  return Array.isReadonlyArrayNonEmpty(elements)
    ? Record.fromEntries(Array.map(elements, (child) => [child.name, contentOf(child)]))
    : String.trim(Array.join(Array.filter(parent.children, Predicate.isString), ""));
};
