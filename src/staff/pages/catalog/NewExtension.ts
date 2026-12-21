import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { AddExtension, AddForm, blank, ExtensionInputs } from "./ExtensionForm.ts";
import { GetCatalogChoices, ListCurrencies } from "./Parts.ts";

const { Extensions: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: {} });

export const NewExtension = Html.component({
  name: "NewExtension",
  props: Schema.Struct({ route: StaffRoute.subset(["NewExtension"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    currencies: { query: ListCurrencies, args: () => ({}) },
    others: { query: GetCatalogChoices, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Added: ($) => $.run(list.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { currencies, others } = h.queries;
      return Page(h, {
        props: { title: texts.titles.NewExtension },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, AsyncResult.all({ currencies, others }), (data) =>
              AddForm(h, {
                props: { subject: null, initial: blank(data.others.registrars[0] ?? null) },
                onEmit: { Sent: () => Message.Added() },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return form.root(h.form.class("stack stack-l")).children(
                    h.div
                      .class("form")
                      .children(fields.text(fields.cell("extension"), { label: texts.catalog.extensions.extension })),
                    ...ExtensionInputs(h, words, texts, form, fields, {
                      ...data,
                      extension: form.whole.value.extension,
                    }),
                  );
                },
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListCurrencies.layer, GetCatalogChoices.layer, AddExtension.layer]));
