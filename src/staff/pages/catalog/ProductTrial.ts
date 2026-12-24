/** One trial of the setup of a product: how each step went, and where one failed, the settings that may be why. */
import { Array, DateTime, Duration, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import { LoadedPage } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Beside, Figures, Head, Part } from "#components/Record";
import { Facts, Moment, Status } from "#components/Show";
import { failed, idle, Outcome, pending, Submission } from "#components/Submission";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ProductId, TrialId } from "#domain/Ids";
import { HostName } from "#domain/Text";
import type { StepTaken, TrialView } from "#domain/Trials";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AccountInputs } from "./DeliveryInputs.ts";
import { drafted, DraftForm, GetProductDraft, SaveProductDraft } from "./Drafts.ts";
import { GetCatalogChoices, GetProduct } from "./Parts.ts";
import { ListPackageServers } from "./ServerPackages.ts";
import { durationOf, failureOf, ListTrials, Trying, TrialState, TrialTable, TryProduct } from "./Trials.ts";

class GetTrial extends UiHttpApi.QueryService<GetTrial>()("staff/GetTrial", {
  ...queries,
  group: "trials",
  endpoint: "trial",
}) {}
class EndTrial extends UiHttpApi.CommandService<EndTrial>()("staff/EndTrial", {
  ...commands,
  group: "trials",
  endpoint: "endTrial",
}) {}

const EndButton = Action.make("EndTrial", Schema.Struct({ id: ProductId, trial: TrialId }), {
  command: EndTrial,
  args: (params) => ({ params }),
});

const { ProductTrial: trialPage } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({
  /** The settings were saved, so that the product is tried again with them. */
  Saved: { domain: HostName },
  Tried: { trial: TrialId },
  Failed: { failure: Failure },
});

export const ProductTrial = Html.component({
  name: "ProductTrial",
  props: Schema.Struct({ route: StaffRoute.subset(["ProductTrial"]) }),
  model: Schema.Struct({ submission: Submission }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    trial: { query: GetTrial, args: ({ props: { route } }) => ({ params: route.params }) },
    trials: { query: ListTrials, args: ({ props: { route } }) => ({ params: { id: route.params.id } }) },
    product: { query: GetProduct, args: ({ props: { route } }) => ({ params: { id: route.params.id } }) },
    draft: { query: GetProductDraft, args: ({ props: { route } }) => ({ params: { id: route.params.id } }) },
    choices: { query: GetCatalogChoices, args: () => ({}) },
    servers: { query: ListPackageServers, args: () => ({}) },
  },
})
  .make({
    init: () => ({ submission: idle }),
    update: ($, message) => {
      const { id } = $.props.route.params;
      return Message.match(message, {
        Saved: ({ domain }) =>
          $.set({ submission: pending }).run(
            TryProduct.make({ params: { id }, payload: { domain, serverId: null } }).pipe(
              Command.match({
                onSuccess: (trial) => Message.Tried({ trial }),
                onFailure: (failure) => Message.Failed({ failure }),
              }),
            ),
          ),
        Tried: ({ trial }) =>
          $.set({ submission: idle }).run(trialPage.push({ params: { id, trial } }).pipe(Command.asNoop)),
        Failed: ({ failure }) => ({ submission: failed(failure) }),
      });
    },
    view: (h, { submission }) => {
      const { texts, visit, words } = h.reads;
      const { params, search } = h.props.route;
      const { id } = params;
      const { format } = words;
      const own = texts.catalog.trials;
      const here = StaffRoute.ProductTrial.href({ params });
      const mayChange = visit.may("catalog.change");

      const deletion = ({ endsAt, goneAt }: TrialView) =>
        goneAt !== null ? own.gone(format.instant(goneAt)) : endsAt === null ? own.clearing : Moment(h, words, endsAt);

      const log = (steps: ReadonlyArray<StepTaken>) =>
        Part(
          h,
          { title: own.log },
          Table(h, words, {
            rows: Array.reverse(steps),
            key: ({ step }) => step,
            empty: { text: own.running, add: null },
            columns: [
              {
                name: texts.logs.when,
                cell: ({ at }) => h.time.attr("datetime", DateTime.formatIso(at)).children(format.time(at)),
              },
              { name: own.what, cell: ({ step }) => own.steps[step] },
              {
                name: texts.logs.calls.took,
                isNumber: true,
                cell: ({ took }) => format.duration(Duration.millis(took)),
              },
              {
                name: own.result,
                isShort: true,
                cell: ({ trouble }) =>
                  trouble === null
                    ? Status(h, "good", texts.logs.calls.succeeded)
                    : Status(h, "bad", texts.logs.calls.failed),
              },
            ],
          }),
        );

      const { choices, draft, product, servers, trial, trials } = h.queries;
      return LoadedPage(h, words, AsyncResult.all({ choices, draft, product, servers, trial, trials }), (known) => {
        const { admin, domain, endsAt, result, server, startedAt, steps, username } = known.trial;
        const values = drafted(known.product, known.draft);
        const failure = Option.getOrNull(failureOf(known.trial));
        // What was tried is the panel of that time, and what is tried next is that of now.
        const { delivery } = values;
        const waiting = known.draft.changes.length;
        const responses = Array.filter(steps, ({ trouble }) => trouble !== null);

        const settings =
          failure?.step === "create" &&
          mayChange &&
          delivery._tag === "Account" &&
          Part(
            h,
            { title: own.settings },
            DraftForm(h, {
              props: { subject: { id, tab: "ProductDelivery" }, initial: values, success: null },
              onEmit: { Sent: () => Message.Saved({ domain }) },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                return fields.form(
                  ...AccountInputs(h, words, texts, form, {
                    panels: known.choices.panels,
                    servers: known.servers,
                  }),
                  Outcome(h, words, submission),
                  fields.finish(own.saveAndTry, StaffRoute.ProductDelivery.href({ params: { id } })),
                );
              },
            }),
          );

        return Page(h, {
          props: { title: own.at(format.instant(startedAt)) },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: TrialState(h, texts, known.trial),
                actions: [
                  mayChange &&
                    delivery._tag === "Account" &&
                    Opening(h, {
                      props: {
                        label: own.again,
                        href: StaffRoute.ProductTrial.href({ params, search: { do: "try" } }),
                        look: settings === false ? "main" : "side",
                      },
                    }),
                  mayChange &&
                    result === "passed" &&
                    waiting > 0 &&
                    Opening(h, {
                      key: "publish",
                      props: {
                        label: texts.catalog.products.publish(format.count(waiting)),
                        href: StaffRoute.Product.href({ params: { id }, search: { do: "publish" } }),
                      },
                    }),
                  mayChange &&
                    endsAt !== null &&
                    EndButton(h, { props: { subject: params, label: own.end, success: own.ended } }),
                ],
              }),
              Figures(h, [
                [
                  own.product,
                  h.a
                    .attr("href", StaffRoute.Product.href({ params: { id } }))
                    .children(words.translate(known.product.name)),
                ],
                [
                  own.server,
                  visit.sees("Server")
                    ? h.a.attr("href", StaffRoute.Server.href({ params: { id: server.id } })).children(server.name)
                    : server.name,
                ],
                [texts.logs.calls.took, format.duration(Duration.millis(durationOf(known.trial)))],
                [own.admin, admin],
                failure === null || failure.step !== "create"
                  ? [own.deletion, deletion(known.trial)]
                  : [own.step, own.steps[failure.step]],
              ]),
              Beside(
                h,
                [
                  ...Array.map(responses, ({ step, trouble }) =>
                    h.section
                      .key(step)
                      .class("card stack")
                      .children(h.h2(own.answer(own.steps[step])), h.pre(trouble ?? "")),
                  ),
                  h.section.class("card stack").children(
                    h.h2(own.account),
                    Facts(h, [
                      [own.domain, format.host(domain)],
                      [own.username, username],
                    ]),
                  ),
                ],
                settings,
                log(steps),
                Part(
                  h,
                  { title: own.history },
                  TrialTable(h, words, texts, { id, trials: known.trials, current: params.trial }),
                ),
              ),
              delivery._tag === "Account" &&
                Trying(h, {
                  props: { id, panel: delivery.plan.name, domain, isOpen: search.do === "try", back: here },
                }),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      ListTrials.layer,
      GetTrial.layer,
      GetProduct.layer,
      GetProductDraft.layer,
      GetCatalogChoices.layer,
      ListPackageServers.layer,
      SaveProductDraft.layer,
      TryProduct.layer,
      EndTrial.layer,
    ]),
  );
