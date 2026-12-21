import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ListPlaces } from "#components/Address";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { ExportId } from "#domain/Ids";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { AddExport, AddForm, blank, ExportInputs } from "./ExportForm.ts";

const { Export: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: { id: ExportId } });

export const NewExport = Html.component({
  name: "NewExport",
  props: Schema.Struct({ route: StaffRoute.subset(["NewExport"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { places: { query: ListPlaces, args: () => ({}) } },
})
  .make({
    init: () => null,
    // There it is downloaded.
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const codes = AsyncResult.getOrElse(
        AsyncResult.map(h.queries.places, ({ countries }) => countries),
        () => [],
      );
      return Page(h, {
        props: { title: texts.titles.NewExport },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: texts.reports.exports.about }),
            AddForm(h, {
              props: { subject: null, initial: blank },
              onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
              view: (form) => ExportInputs(h, words, texts, form, { back: StaffRoute.Exports.href(), codes }),
            }),
          ),
      });
    },
  })
  .pipe(Component.provide(AddExport.layer));
