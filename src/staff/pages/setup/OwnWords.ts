/** The texts of wsctl that customers read, in two languages beside each other, with what the operator says in their place. */
import { Array, Option, Schema, String, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Table } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { endonyms, Language } from "#domain/Language";
import { OwnTextInput, placesIn, TextArea, TextView, type UsualText } from "#domain/OwnWords";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListTexts extends UiHttpApi.QueryService<ListTexts>()("staff/ListTexts", {
  ...queries,
  group: "look",
  endpoint: "texts",
}) {}
/** The text that is changed, in every language. */
class FindText extends UiHttpApi.QueryService<FindText>()("staff/FindText", {
  ...queries,
  group: "look",
  endpoint: "texts",
}) {}
class SaveText extends UiHttpApi.CommandService<SaveText>()("staff/SaveText", {
  ...commands,
  group: "look",
  endpoint: "saveText",
}) {}

const TextForm = Form.about("TextForm", OwnTextInput.fields.id, {
  input: OwnTextInput.mapFields(Struct.pick(["words"])),
  command: SaveText,
  args: ({ words }, id) => ({ payload: { id, words } }),
});

/** The language beside that of the house, before another one is chosen. */
const beside = (house: Language): Language => (house === "en" ? "de" : "en");

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { OwnWords: address } = Router.navigable(StaffRoute);

export const OwnWords = Html.component({
  name: "OwnWords",
  props: Schema.Struct({ route: StaffRoute.subset(["OwnWords"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    found: {
      query: ListTexts,
      args: ({ props: { route }, reads: { words } }) => ({
        query: {
          ...Struct.pick(route.search, ["area", "search", "view"]),
          languages: [words.house, route.search.language ?? beside(words.house)],
        },
      }),
    },
    open: {
      query: FindText,
      args: ({ props: { route } }) =>
        route.search.edit === undefined
          ? undefined
          : { query: { languages: Language.literals, view: "all" as const, search: route.search.edit } },
    },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) => $.run(address.push({ search: Struct.omit($.props.route.search, ["edit"]) }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const own = texts.setup.ownWords;
      const { edit, ...narrowed } = h.props.route.search;
      const { area, language = beside(words.house), search, view = "own" } = narrowed;
      const here = StaffRoute.OwnWords.href;
      const states = { own: null, usual: null, outdated: own.outdated, wrong: own.wrong } as const;

      const said = ({ words: all }: UsualText, of: Language) =>
        Option.match(
          Array.findFirst(all, (word) => word.language === of),
          {
            onNone: () => "–",
            onSome: ({ own: text, state, usual }) =>
              h.div.children(
                h.span
                  .attr("lang", of)
                  .class(text === null && "faint")
                  .children(text ?? usual),
                states[state] !== null && h.div.class("small late").children(states[state]),
              ),
          },
        );

      return Page(h, {
        props: { title: texts.titles.OwnWords },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, { title: page.title(h.h1) }),
            Loaded(h, words, h.queries.found, ({ counts, texts: found }) =>
              h.div.class("stack").children(
                Views(
                  h,
                  texts.titles.OwnWords,
                  Array.map(TextView.literals, (each) => ({
                    label: own.views[each],
                    count: words.format.number(counts[each]),
                    href: here({
                      search: { ...Struct.omit(narrowed, ["view"]), ...(each === "own" ? {} : { view: each }) },
                    }),
                    isCurrent: each === view,
                  })),
                ),
                Filter(
                  h,
                  FilterText({ label: own.search, name: "search", value: search }),
                  FilterChoice({
                    label: own.area,
                    name: "area",
                    value: area,
                    options: Array.map(TextArea.literals, (value) => ({ value, label: own.areas[value] })),
                  }),
                  FilterChoice({
                    label: common.language,
                    name: "language",
                    value: language,
                    options: Array.map(
                      Array.filter(Language.literals, (value) => value !== words.house),
                      (value) => ({ value, label: endonyms[value] }),
                    ),
                  }),
                ),
                Table(h, words, {
                  rows: found,
                  key: ({ id }) => id,
                  empty: { text: common.notFound, add: null },
                  columns: [
                    {
                      name: endonyms[words.house],
                      cell: (text) =>
                        h.a
                          .attr("href", here({ search: { ...narrowed, edit: text.id } }))
                          .children(said(text, words.house)),
                    },
                    { name: endonyms[language], cell: (text) => said(text, language) },
                    { name: own.area, isShort: true, cell: ({ area: of }) => own.areas[of] },
                  ],
                }),
                counts[view] > found.length &&
                  h.p.class("faint").children(own.more(words.format.number(counts[view] - found.length))),
              ),
            ),
            Front(h, {
              props: { title: edit === undefined ? null : own.edit, name: "edit" },
              slots: {
                form:
                  edit !== undefined &&
                  Loaded(h, words, h.queries.open, ({ texts: found }) =>
                    Option.match(
                      Array.findFirst(found, ({ id }) => id === edit),
                      {
                        onNone: () => h.p(common.notFound),
                        onSome: ({ id, words: all }) =>
                          TextForm(h, {
                            key: id,
                            props: {
                              subject: id,
                              initial: {
                                words: Array.reduce(all, {}, (some, { language: of, own: text }) =>
                                  text === null ? some : { ...some, [of]: text },
                                ),
                              },
                            },
                            onEmit: { Sent: () => Message.Saved() },
                            view: (form) => {
                              const fields = Fields.of(h, words, form);
                              const cell = fields.cell("words");
                              return fields.form(
                                ...Array.map(all, ({ language: of, state, usual }) =>
                                  fields.optionalText(
                                    {
                                      path: `words.${of}`,
                                      value: cell.value[of] ?? null,
                                      // What is left out stays as it was, so what is empty is said.
                                      set: (text) => cell.set({ ...cell.value, [of]: text ?? "" }),
                                    },
                                    {
                                      label: endonyms[of],
                                      none: usual,
                                      hint: Array.join(
                                        Array.filter(
                                          [
                                            Array.isReadonlyArrayNonEmpty(placesIn(usual)) ? own.textHint : "",
                                            states[state] ?? "",
                                          ],
                                          String.isNonEmpty,
                                        ),
                                        " · ",
                                      ),
                                    },
                                  ),
                                ),
                                fields.finish(common.save, here({ search: narrowed })),
                              );
                            },
                          }),
                      },
                    ),
                  ),
              },
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListTexts.layer, FindText.layer, SaveText.layer]));
