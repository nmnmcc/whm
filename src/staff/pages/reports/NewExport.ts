import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ListPlaces } from "#components/Address";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { kindsFor } from "#domain/Exports";
import { ExportId } from "#domain/Ids";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AddExport, AddForm, blankOf, ExportInputs } from "./ExportForm.ts";

const { Export: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: { id: ExportId } });

export const NewExport = Html.component({
  name: "NewExport",
  props: Schema.Struct({ route: StaffRoute.subset(["NewExport"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { places: { query: ListPlaces, args: () => ({}) } },
})
  .make({
    init: () => null,
    // There it is downloaded.
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const kinds = kindsFor(visit.may);
      const codes = AsyncResult.getOrElse(
        AsyncResult.map(h.queries.places, ({ countries }) => countries),
        () => [],
      );
      return Page(h, {
        props: { title: texts.titles.NewExport },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: texts.reports.exports.about }),
            Array.isReadonlyArrayNonEmpty(kinds) &&
              AddForm(h, {
                props: { subject: null, initial: blankOf(kinds) },
                onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
                view: (form) => ExportInputs(h, words, texts, form, { back: StaffRoute.Exports.href(), codes, kinds }),
              }),
          ),
      });
    },
  })
  .pipe(Component.provide(AddExport.layer));
