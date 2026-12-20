/** Many places to go to, in groups with names. Typing a few letters is the quickest way to one of them. */
import { Icon } from "@nmnmcc/material/Icon";
import { List, ListIcon, ListItemLink } from "@nmnmcc/material/List";
import { Array, pipe, Schema, String } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Words } from "./Words.ts";

const Group = Schema.Struct({
  title: Schema.String,
  places: Schema.Array(
    Schema.Struct({
      title: Schema.String,
      about: Schema.String,
      icon: Schema.String,
      href: Schema.String,
      /** What is there. It is only shown to whoever looks for it. */
      contents: Schema.Array(Schema.String),
    }),
  ),
});
type Group = typeof Group.Type;

const Message = UiSchema.TaggedEnum({ Typed: { text: Schema.String } });

/** The places where each of the words stands, and what of their contents has been found. */
const found = (groups: ReadonlyArray<Group>, text: string): ReadonlyArray<Group> => {
  const wanted = pipe(text, String.toLowerCase, String.split(/\s+/u), Array.filter(String.isNonEmpty));
  const isIn = (said: string) => {
    const all = String.toLowerCase(said);
    return Array.every(wanted, (word) => String.includes(word)(all));
  };
  return pipe(
    groups,
    Array.map(({ places, title }) => ({
      title,
      places: pipe(
        places,
        Array.map((place) => ({
          ...place,
          contents: isIn(`${title} ${place.title} ${place.about}`) ? [] : Array.filter(place.contents, isIn),
          isShown: isIn(`${title} ${place.title} ${place.about} ${Array.join(place.contents, " ")}`),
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
    const shown = found(groups, text);
    return h.div.class("stack stack-l").children(
      h.label.class("search").children(
        Icon(h, "search"),
        h.input
          .attrs({ type: "search", placeholder: label, "aria-label": label, autocomplete: "off" })
          .value(text)
          .on("input", ({ value }) => Message.Typed({ text: value })),
      ),
      Array.isReadonlyArrayEmpty(shown)
        ? h.p.class("empty").attr("role", "status").children(h.reads.words.messages.common.notFound)
        : h.div.class("directory").children(
            ...Array.map(shown, ({ places, title }) =>
              h.section
                .key(title)
                .class("stack")
                .children(
                  h.h2(title),
                  List(h, { label: title, variant: "segmented" }).children(
                    ...Array.map(places, (place) =>
                      ListItemLink(h, {
                        headline: place.title,
                        supportingText: Array.isReadonlyArrayNonEmpty(place.contents)
                          ? h.reads.words.format.list(place.contents)
                          : place.about,
                        leading: [ListIcon(h, place.icon)],
                        href: place.href,
                      }).key(place.href),
                    ),
                  ),
                ),
            ),
          ),
    );
  },
});
