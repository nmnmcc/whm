/** Many places to go to, in groups with names. Typing a few letters is the quickest way to one of them. */
import { Array, pipe, Schema, String } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { SearchInput } from "./Control.ts";
import { IconName } from "./Icon.ts";
import { Lines } from "./Lines.ts";
import { Part } from "./Record.ts";
import { Words } from "./Words.ts";

const Group = Schema.Struct({
  title: Schema.String,
  places: Schema.Array(
    Schema.Struct({
      title: Schema.String,
      icon: IconName,
      href: Schema.String,
      /** What is there. It is only shown to whoever looks for it. */
      contents: Schema.Array(Schema.String),
    }),
  ),
});

const Message = UiSchema.TaggedEnum({ Typed: { text: Schema.String } });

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

export const Directory = Html.component({
  name: "Directory",
  props: Schema.Struct({
    groups: Schema.Array(Group),
    /** What stands in the field, such as what one can look for. */
    label: Schema.String,
  }),
  model: Schema.Struct({ text: Schema.String }),
  message: Message,
  reads: { words: Words },
}).make({
  init: () => ({ text: "" }),
  update: { Typed: (_, { text }) => ({ text }) },
  view: (h, { text }) => {
    const { groups, label } = h.props;
    const shown = placesIn(groups, text);
    return h.div.class("stack stack-l").children(
      SearchInput(h, { label, value: text, onUpdate: (next) => Message.Typed({ text: next }) }),
      Array.isReadonlyArrayEmpty(shown)
        ? h.p.class("empty").attr("role", "status").children(h.reads.words.messages.common.notFound)
        : h.div.class("directory").children(
            ...Array.map(shown, ({ places, title }) =>
              Part(
                h,
                { title },
                Lines(
                  h,
                  title,
                  Array.map(places, ({ contents, href, icon, title: name }) => ({
                    key: href,
                    name,
                    icon,
                    href,
                    about: Array.isReadonlyArrayNonEmpty(contents) ? h.reads.words.format.list(contents) : undefined,
                  })),
                ),
              ).key(title),
            ),
          ),
    );
  },
});
