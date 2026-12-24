/** Trials of the setup of a product: the form that begins one, and the list of those that were. */
import { Array, Duration, Number, Option, pipe, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Part } from "#components/Record";
import { Status } from "#components/Show";
import { Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { ProductId, TrialId } from "#domain/Ids";
import { PanelName } from "#domain/Modules";
import { TrialInput, type TrialView } from "#domain/Trials";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCatalogChoices } from "./Parts.ts";

export class ListTrials extends UiHttpApi.QueryService<ListTrials>()("staff/ListTrials", {
  ...queries,
  group: "trials",
  endpoint: "trials",
}) {}
export class TryProduct extends UiHttpApi.CommandService<TryProduct>()("staff/TryProduct", {
  ...commands,
  group: "trials",
  endpoint: "tryProduct",
}) {}

const TryForm = Form.about("TryForm", ProductId, {
  input: TrialInput,
  command: TryProduct,
  args: (payload, id) => ({ params: { id }, payload }),
  needs: "catalog.change",
});

const { ProductTrial: trialPage } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Tried: { trial: TrialId } });

/** The form in front of a page of a product. It leads to the trial once it is known how that went. */
export const Trying = Html.component({
  name: "Trying",
  props: Schema.Struct({
    id: ProductId,
    panel: PanelName,
    /** The domain of the trial before, which is as good for the next. */
    domain: Schema.NullOr(Schema.String),
    isOpen: Schema.Boolean,
    /** Where the page is without this form. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { choices: { query: GetCatalogChoices, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: {
      Tried: ($, { trial }) => $.run(trialPage.push({ params: { id: $.props.id, trial } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { back, domain, id, isOpen, panel } = h.props;
      const { texts, visit, words } = h.reads;
      const own = texts.catalog.trials;
      return Front(h, {
        props: { title: isOpen ? own.start : null, name: "do" },
        slots: {
          form: !isOpen
            ? null
            : Loaded(h, words, h.queries.choices, ({ servers }) =>
                TryForm(h, {
                  props: {
                    subject: id,
                    initial: { domain: domain ?? `trial.${new URL(visit.site.url).hostname}`, serverId: null },
                    success: null,
                  },
                  onEmit: { Sent: ({ result }) => Message.Tried({ trial: result }) },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    const usable = Array.filter(servers, ({ module }) => module === panel);
                    return fields.form(
                      fields.text(fields.cell("domain"), { label: own.domain }),
                      usable.length > 1 &&
                        fields.optionalSelect(fields.cell("serverId"), {
                          label: own.server,
                          none: own.next,
                          options: Array.map(usable, (server) => ({ value: server.id, label: server.name })),
                        }),
                      h.p.class("faint small").children(own.consequence),
                      fields.finish(own.start, back),
                    );
                  },
                }),
              ),
        },
      });
    },
  })
  .pipe(Component.provide([GetCatalogChoices.layer, TryProduct.layer]));

/** How long the panel was at work on a trial, without what came after it. */
export const durationOf = ({ steps }: TrialView): number =>
  Number.sumAll(Array.map(steps, ({ step, took }) => (step === "terminate" ? 0 : took)));

/** The step at which a trial has failed, if it did at one. */
export const failureOf = ({ steps }: TrialView) =>
  Array.findFirst(steps, ({ step, trouble }) => trouble !== null && step !== "terminate");

export const TrialState = <M>(h: Html.H<M>, { catalog: { trials: own } }: StaffTexts, { result }: TrialView) =>
  result === null
    ? Status(h, "info", own.running)
    : Status(h, result === "passed" ? "good" : "bad", own.results[result]);

/** The trials of a product, of which the page may show one. */
export const TrialTable = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  {
    current,
    id,
    trials,
  }: { readonly id: ProductId; readonly trials: ReadonlyArray<TrialView>; readonly current?: TrialId },
) => {
  const own = texts.catalog.trials;
  const { format } = words;
  return Table(h, words, {
    rows: trials,
    key: (trial) => trial.id,
    current,
    empty: { text: own.none, add: null },
    columns: [
      {
        name: own.startedAt,
        cell: (trial) =>
          trial.id === current
            ? h.strong(format.instant(trial.startedAt))
            : h.a
                .attr("href", StaffRoute.ProductTrial.href({ params: { id, trial: trial.id } }))
                .children(format.instant(trial.startedAt)),
      },
      { name: own.server, cell: ({ server }) => server.name },
      {
        name: texts.logs.calls.took,
        isNumber: true,
        cell: (trial) => format.duration(Duration.millis(durationOf(trial))),
      },
      {
        name: own.step,
        cell: (trial) => Option.match(failureOf(trial), { onNone: () => null, onSome: ({ step }) => own.steps[step] }),
      },
      { name: own.result, isShort: true, cell: (trial) => TrialState(h, texts, trial) },
    ],
  });
};

/** What stands about trials on the page of a product's setup. */
export const Trials = Html.component({
  name: "Trials",
  props: Schema.Struct({ id: ProductId, panel: PanelName, isTrying: Schema.Boolean }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { trials: { query: ListTrials, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { id, isTrying, panel } = h.props;
      const { texts, visit, words } = h.reads;
      const own = texts.catalog.trials;
      const here = StaffRoute.ProductDelivery.href({ params: { id } });
      return Loaded(h, words, h.queries.trials, (trials) =>
        Part(
          h,
          {
            title: own.title,
            more:
              visit.may("catalog.change") &&
              Opening(h, {
                props: {
                  label: own.start,
                  href: StaffRoute.ProductDelivery.href({ params: { id }, search: { do: "try" } }),
                },
              }),
          },
          TrialTable(h, words, texts, { id, trials }),
          Trying(h, {
            props: {
              id,
              panel,
              domain: pipe(Array.head(trials), Option.match({ onNone: () => null, onSome: ({ domain }) => domain })),
              isOpen: isTrying,
              back: here,
            },
          }),
        ),
      );
    },
  })
  .pipe(Component.provide(ListTrials.layer));
