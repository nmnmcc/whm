import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ListPlaces } from "#components/Address";
import { LinkButton } from "#components/Button";
import { Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Rights } from "#components/Rights";
import { Words } from "#components/Words";
import { changingOf, ExportKind } from "#domain/Exports";
import { ExportId } from "#domain/Ids";
import { addressIn } from "#domain/Site";

import { addresses, commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { needs } from "./Dispatches.ts";
import { DispatchForm } from "./DispatchForm.ts";
import { EditExport, EditForm, ExportInputs, filled } from "./ExportForm.ts";

class GetExport extends UiHttpApi.QueryService<GetExport>()("staff/GetExport", {
  ...queries,
  group: "reports",
  endpoint: "export",
}) {}
class RemoveExport extends UiHttpApi.CommandService<RemoveExport>()("staff/RemoveExport", {
  ...commands,
  group: "reports",
  endpoint: "removeExport",
}) {}

const Menu = More.make("Menu", ExportId, {
  remove: More.doing({
    command: RemoveExport,
    args: (id: ExportId) => ({ params: { id } }),
    backTo: () => StaffRoute.Exports.href(),
  }),
});

const Message = UiSchema.TaggedEnum({ Sent: {} });

/** Where each export stands with the times at which it goes out. */
const { Exports: list } = Router.navigable(StaffRoute);

export const Export = Html.component({
  name: "Export",
  props: Schema.Struct({ route: StaffRoute.subset(["Export"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    wanted: { query: GetExport, args: ({ props: { route } }) => ({ params: route.params }) },
    places: { query: ListPlaces, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.run(list.push({}).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const own = texts.reports.exports;
      const { sending } = texts.reports;
      const maySend = visit.may(needs);
      const isSending = maySend && h.props.route.search.do === "send";
      const codes = AsyncResult.getOrElse(
        AsyncResult.map(h.queries.places, ({ countries }) => countries),
        () => [],
      );
      return LoadedPage(h, words, h.queries.wanted, (wanted) =>
        Page(h, {
          props: { title: wanted.name },
          view: (page) =>
            // What can be done with it is what may be done with its kind of records.
            Rights(h, {
              props: { granted: visit.session?.permissions ?? [], usual: changingOf(wanted.kind) },
              view: () =>
                h.section.class("stack stack-l").children(
                  Head(h, {
                    title: page.title(h.h1),
                    about: own.kinds[wanted.kind],
                    actions: [
                      LinkButton(h, {
                        label: own.download,
                        icon: "download",
                        href: addressIn(visit.site, addresses.reports.exportFile({ params: { id: wanted.id } })),
                      }).attrs({ rel: "external", download: "" }),
                      maySend &&
                        LinkButton(h, {
                          label: sending.open,
                          icon: "schedule",
                          href: StaffRoute.Export.href({ params: { id: wanted.id }, search: { do: "send" } }),
                        }),
                      Menu(h, {
                        props: {
                          subject: wanted.id,
                          entries: [
                            {
                              name: "remove",
                              label: words.messages.common.remove,
                              icon: "delete",
                              isBad: true,
                              doubt: {
                                question: texts.catalog.question(wanted.name),
                                consequence: texts.catalog.consequence,
                              },
                            },
                          ],
                        },
                      }),
                    ],
                  }),
                  EditForm(h, {
                    props: { subject: wanted.id, initial: filled(wanted) },
                    view: (form) =>
                      ExportInputs(h, words, texts, form, {
                        codes,
                        // It keeps its own, which those who may change no other still see.
                        kinds: Array.filter(
                          ExportKind.literals,
                          (kind) => kind === wanted.kind || visit.may(changingOf(kind)),
                        ),
                      }),
                  }),
                  Front(h, {
                    props: { name: "do", title: isSending ? sending.open : null },
                    slots: {
                      form: isSending
                        ? DispatchForm(h, {
                            props: {
                              known: null,
                              reports: [],
                              exports: [wanted.id],
                              back: StaffRoute.Export.href({ params: { id: wanted.id } }),
                            },
                            onEmit: { Finished: () => Message.Sent() },
                          })
                        : null,
                    },
                  }),
                ),
            }),
        }),
      );
    },
  })
  .pipe(Component.provide([GetExport.layer, RemoveExport.layer, EditExport.layer]));
