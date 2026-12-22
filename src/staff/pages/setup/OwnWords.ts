/** The texts of wsctl that customers read, each with what the operator says in its place. */
import { Array, Option, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Filter, FilterText } from "#components/Filter";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { endonyms, Language } from "#domain/Language";
import { OwnTextInput } from "#domain/OwnWords";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListTexts extends UiHttpApi.QueryService<ListTexts>()("staff/ListTexts", {
  ...queries,
  group: "look",
  endpoint: "texts",
}) {}
class SaveText extends UiHttpApi.CommandService<SaveText>()("staff/SaveText", {
  ...commands,
  group: "look",
  endpoint: "saveText",
}) {}

const TextForm = Form.about("TextForm", OwnTextInput.mapFields(Struct.pick(["id", "language"])), {
  input: OwnTextInput.mapFields(Struct.pick(["text"])),
  command: SaveText,
  args: ({ text }, subject) => ({ payload: { ...subject, text } }),
});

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
        query: { language: words.house, ...Struct.omit(route.search, ["edit"]) },
      }),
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
      const { language = words.house, search } = narrowed;
      const here = StaffRoute.OwnWords.href;
      return Page(h, {
        props: { title: texts.titles.OwnWords },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p(own.intro),
            h.nav
              .class("tabs")
              .attr("aria-label", common.language)
              .children(
                Array.map(Language.literals, (each) =>
                  h.a
                    .key(each)
                    .attrs({
                      href: here({ search: { ...narrowed, language: each } }),
                      lang: each,
                      "aria-current": each === language ? "page" : undefined,
                    })
                    .children(endonyms[each]),
                ),
              ),
            Filter(h, FilterText({ label: own.search, name: "search", value: search })),
            Loaded(h, words, h.queries.found, ({ count, texts: found }) => {
              const open = Option.getOrUndefined(Array.findFirst(found, ({ id }) => id === edit));
              return h.div.class("stack").children(
                Front(h, {
                  props: { title: open === undefined ? null : own.edit, name: "edit" },
                  slots: {
                    form:
                      open !== undefined &&
                      TextForm(h, {
                        key: `${language} ${open.id}`,
                        props: { subject: { id: open.id, language }, initial: { text: open.own ?? open.usual } },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => {
                          const fields = Fields.of(h, words, form);
                          return fields.form(
                            h.p
                              .class("faint")
                              .children(own.usually, " ", h.span.attr("lang", language).children(open.usual)),
                            fields.area(fields.cell("text"), { label: own.text, hint: own.textHint, rows: 4 }),
                            fields.finish(common.save, here({ search: narrowed })),
                          );
                        },
                      }),
                  },
                }),
                Table(h, words, {
                  rows: found,
                  key: ({ id }) => id,
                  empty: { add: null },
                  columns: [
                    {
                      name: own.usual,
                      cell: ({ id, usual }) =>
                        h.a
                          .attrs({ href: here({ search: { ...narrowed, edit: id } }), lang: language })
                          .children(usual),
                    },
                    { name: own.yours, cell: ({ own: said }) => h.span.attr("lang", language).children(said) },
                    { name: own.key, cell: ({ id }) => h.code.class("faint").children(id) },
                  ],
                }),
                count > found.length &&
                  h.p.class("faint").children(own.more(words.format.number(count - found.length))),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListTexts.layer, SaveText.layer]));
