/** What administrators note down for themselves. Those who may do everything read the notebooks of others, too. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { Notebook as Written } from "#domain/Notes";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

const group = "planning";

class GetNotebook extends UiHttpApi.QueryService<GetNotebook>()("staff/GetNotebook", {
  ...queries,
  group,
  endpoint: "notebook",
}) {}
class GetNotebookOf extends UiHttpApi.QueryService<GetNotebookOf>()("staff/GetNotebookOf", {
  ...queries,
  group,
  endpoint: "notebookOf",
}) {}
class WriteNotebook extends UiHttpApi.CommandService<WriteNotebook>()("staff/WriteNotebook", {
  ...commands,
  group,
  endpoint: "write",
}) {}

const WriteForm = Form.make("WriteForm", { input: Written, command: WriteNotebook, args: (payload) => ({ payload }) });

export const Notebook = Html.component({
  name: "Notebook",
  props: Schema.Struct({ route: StaffRoute.subset(["Notebook"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    own: { query: GetNotebook, args: ({ props: { route } }) => (route.search.of === undefined ? {} : undefined) },
    other: {
      query: GetNotebookOf,
      args: ({ props: { route } }) => (route.search.of === undefined ? undefined : { params: { id: route.search.of } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { notebook: own } = texts.planning;
      return Page(h, {
        props: { title: texts.titles.Notebook },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, { title: page.title(h.h1) }),
            h.props.route.search.of === undefined
              ? Loaded(h, words, h.queries.own, (initial) =>
                  WriteForm(h, {
                    props: { subject: null, initial, success: own.saved },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return fields.form(
                        fields.area(fields.cell("text"), { label: own.text, rows: 20 }),
                        fields.save(),
                      );
                    },
                  }),
                )
              : Loaded(h, words, h.queries.other, ({ name, text }) =>
                  h.div
                    .class("stack")
                    .children(
                      h.h2(own.of(name)),
                      text === "" ? h.p.class("empty").children(own.empty) : h.p.class("written").children(text),
                    ),
                ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetNotebook.layer, GetNotebookOf.layer, WriteNotebook.layer]));
