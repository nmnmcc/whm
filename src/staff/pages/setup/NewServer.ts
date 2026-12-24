/** A server is tried before it is added: what is asked beyond the way in comes only once wsctl was let in. */
import { Array, Option, Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { ServerId } from "#domain/Ids";
import type { ServerTrial } from "#domain/Servers";
import { moduleName } from "#localization/Cells";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import {
  accessValues,
  AddForm,
  AddInputs,
  AddServer,
  Entering,
  foundPlace,
  ListPanels,
  TryForm,
  TryInputs,
  TryServer,
} from "./ServerForm.ts";
import { TrialResult, TrialState, Tried } from "./ServerTrial.ts";

const { Server: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({
  Tried: Tried.fields,
  /** The way in is to be another one after all. */
  Reopened: {},
  Added: { id: ServerId },
});

const read = Schema.decodeOption(Entering);

/** What was sent has been read by the same schema, so it reads again. */
const told = (trial: ServerTrial, values: Parameters<typeof read>[0]) =>
  Option.getOrUndefined(Option.map(read(values), (access) => Message.Tried({ access, trial })));

export const NewServer = Html.component({
  name: "NewServer",
  props: Schema.Struct({ route: StaffRoute.subset(["NewServer"]) }),
  model: Schema.Struct({
    /** What was tried last. */
    tried: Schema.NullOr(Tried),
    /** Whether the way in stands, and the rest is asked. */
    isSettled: Schema.Boolean,
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { panels: { query: ListPanels, args: () => ({}) } },
})
  .make({
    init: () => ({ tried: null, isSettled: false }),
    update: {
      Tried: (_, tried) => ({ tried, isSettled: tried.trial.trouble === null }),
      Reopened: ($) => ({ ...$.model, isSettled: false }),
      Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)),
    },
    view: (h, { isSettled, tried }) => {
      const { texts, visit, words } = h.reads;
      const own = texts.setup.servers;
      const { trial: texted } = own;
      return Page(h, {
        props: { title: texts.titles.NewServer },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            Loaded(h, words, h.queries.panels, (panels) => {
              const first = Array.findFirst(panels, ({ enabled }) => enabled);
              if (Option.isNone(first)) {
                return h.p
                  .class("notice")
                  .children(
                    own.noPanels,
                    " ",
                    h.a.attr("href", StaffRoute.Plugins.href()).children(texts.titles.Plugins),
                  );
              }
              if (isSettled && tried !== null) {
                const { access, trial } = tried;
                return h.div.class("stack stack-l").children(
                  Part(
                    h,
                    { title: own.access, more: TrialState(h, words, texts, trial) },
                    Facts(h, [
                      [own.panel, moduleName(access.module, words.naming)],
                      [own.hostname, access.hostname],
                      [own.port, `${trial.port}`],
                      [own.username, access.username],
                    ]),
                    Button(h, { label: texted.change, onPress: Message.Reopened() }),
                  ),
                  AddForm(h, {
                    props: { subject: access, initial: foundPlace(trial) },
                    onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
                    // The first currency is the default one, in which the operator thinks.
                    view: (form) =>
                      AddInputs(h, words, texts, form, Array.head(visit.site.currencies), StaffRoute.Servers.href()),
                  }),
                );
              }
              return h.div.class("columns columns-l").children(
                TryForm(h, {
                  props: {
                    subject: null,
                    initial: accessValues(tried?.access ?? null, first.value.name),
                    success: null,
                  },
                  onEmit: { Sent: ({ result, values }) => told(result, values) },
                  view: (form) =>
                    TryInputs(h, words, texts, form, panels, tried && TrialState(h, words, texts, tried.trial)),
                }),
                tried &&
                  TrialResult(h, {
                    props: tried,
                    onEmit: { Tried: (again) => Message.Tried({ access: again.access, trial: again.trial }) },
                  }),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListPanels.layer, AddServer.layer, TryServer.layer]));
