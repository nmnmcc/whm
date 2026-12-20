/** A hook: where it leads, what it tells of, and what has become of that. */
import { Array, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import { Filter, FilterChoice } from "#components/Filter";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts, Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { DeliveryStatus, needsOfHook, SigningSecret } from "#domain/Hooks";
import { HookId } from "#domain/Ids";
import { activityText } from "#localization/ActivityText";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import {
  DeliveryBadge,
  DestinationInputs,
  EditForm,
  EditHook,
  filled,
  FreshSecret,
  GetHookChoices,
  HookInputs,
  HookState,
  leadingTo,
  RedirectForm,
  RedirectHook,
} from "./HookForm.ts";

const group = "hooks";

class GetHook extends UiHttpApi.QueryService<GetHook>()("staff/GetHook", { ...queries, group, endpoint: "get" }) {}
class ListDeliveries extends UiHttpApi.QueryService<ListDeliveries>()("staff/ListDeliveries", {
  ...queries,
  group,
  endpoint: "deliveries",
}) {}
class TestHook extends UiHttpApi.CommandService<TestHook>()("staff/TestHook", {
  ...commands,
  group,
  endpoint: "test",
}) {}
class CopyHook extends UiHttpApi.CommandService<CopyHook>()("staff/CopyHook", {
  ...commands,
  group,
  endpoint: "copy",
}) {}
class RemoveHook extends UiHttpApi.CommandService<RemoveHook>()("staff/RemoveHook", {
  ...commands,
  group,
  endpoint: "remove",
}) {}
class RenewSecret extends UiHttpApi.CommandService<RenewSecret>()("staff/RenewSecret", {
  ...commands,
  group,
  endpoint: "renewSecret",
}) {}
class ForgetSecret extends UiHttpApi.CommandService<ForgetSecret>()("staff/ForgetSecret", {
  ...commands,
  group,
  endpoint: "forgetFormerSecret",
}) {}
class SendFailed extends UiHttpApi.CommandService<SendFailed>()("staff/SendFailed", {
  ...commands,
  group,
  endpoint: "sendFailed",
}) {}

const args = (id: HookId) => ({ params: { id } });
const TestButton = Action.make("TestButton", HookId, { command: TestHook, args });
const CopyButton = Action.make("CopyButton", HookId, { command: CopyHook, args });
const RemoveButton = Action.make("RemoveButton", HookId, { command: RemoveHook, args });
const RenewButton = Action.make("RenewButton", HookId, { command: RenewSecret, args });
const ForgetButton = Action.make("ForgetButton", HookId, { command: ForgetSecret, args });
const SendFailedButton = Action.make("SendFailedButton", HookId, { command: SendFailed, args });

const { Hook: address, Hooks: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({
  Copied: { id: HookId },
  Removed: {},
  Renewed: { fresh: SigningSecret },
  Kept: {},
});

export const Hook = Html.component({
  name: "Hook",
  props: Schema.Struct({ route: StaffRoute.subset(["Hook"]) }),
  /** A new secret keeps the whole model out of what the browser remembers. */
  model: Schema.Struct({ fresh: Schema.NullOr(SigningSecret) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    hook: { query: GetHook, args: ({ props: { route } }) => ({ params: route.params }) },
    choices: { query: GetHookChoices, args: () => ({}) },
    deliveries: {
      query: ListDeliveries,
      args: ({ props: { route } }) => ({ params: route.params, query: Struct.omit(route.search, ["copied"]) }),
    },
  },
})
  .make({
    init: () => ({ fresh: null }),
    update: {
      Copied: ($, { id }) => $.run(address.push({ params: { id }, search: { copied: "yes" } }).pipe(Command.asNoop)),
      Removed: ($) => $.run(list.push().pipe(Command.asNoop)),
      Renewed: (_, { fresh }) => ({ fresh }),
      Kept: () => ({ fresh: null }),
    },
    view: (h, { fresh }) => {
      const { texts, visit, words } = h.reads;
      const { hooks: own, logs } = texts;
      const { common } = words.messages;
      const { before, copied, ...filter } = h.props.route.search;

      return LoadedPage(h, words, AsyncResult.all({ hook: h.queries.hook, choices: h.queries.choices }), (loaded) => {
        const { choices, hook } = loaded;
        const { channel, name: place } = hook.place;
        const { id } = hook;
        const subject = id;
        const mayChange = Array.every(needsOfHook(hook.events), visit.may);

        const secrets = h.section.class("card stack").children(
          h.h2(own.signature),
          h.p(own.signatureHint),
          fresh !== null &&
            FreshSecret(
              h,
              texts,
              fresh.secret,
              h.button.class("button").attr("type", "button").on("click", Message.Kept()).children(own.onward),
            ),
          hook.hasFormerSecret
            ? h.div.class("stack").children(h.p(own.former), ForgetButton(h, { props: { subject, label: own.forget } }))
            : h.div.class("stack").children(
                h.p(own.renewHint),
                RenewButton(h, {
                  props: { subject, label: own.renew },
                  onEmit: { Done: ({ result }) => Message.Renewed({ fresh: result }) },
                }),
              ),
        );

        const deliveries = h.section.class("stack").children(
          h.h2(own.deliveries),
          Filter(
            h,
            words,
            StaffRoute.Hook.href({ params: { id } }),
            FilterChoice(h, words, {
              label: own.state,
              name: "status",
              value: filter.status,
              options: Array.map(DeliveryStatus.literals, (value) => ({ value, label: own.status[value] })),
            }),
          ),
          Loaded(h, words, h.queries.deliveries, (page) =>
            h.div.class("stack").children(
              Table(h, words, {
                rows: page.entries,
                key: (delivery) => delivery.id,
                empty: own.noDeliveries,
                columns: [
                  {
                    name: own.event,
                    cell: (delivery) =>
                      h.a
                        .attr("href", StaffRoute.Delivery.href({ params: { id: delivery.id } }))
                        .children(activityText(delivery.event, texts, words.format)),
                  },
                  { name: own.customer, cell: ({ customer }) => customer?.name ?? null },
                  { name: own.state, cell: ({ status }) => DeliveryBadge(h, texts, status) },
                  { name: logs.when, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                ],
              }),
              Pager(h, words, before, nextOf(page), (more) =>
                StaffRoute.Hook.href({ params: { id }, search: { ...filter, ...more } }),
              ),
            ),
          ),
          hook.failed > 0 && SendFailedButton(h, { props: { subject, label: own.resendAll, success: own.resent } }),
        );

        return Page(h, {
          props: { title: hook.name },
          view: (page) =>
            h.section
              .key(id)
              .class("stack-l stack")
              .children(
                h.div.class("stack").children(
                  h.div.class("row").children(page.title(h.h1), HookState(h, texts, hook)),
                  copied !== undefined &&
                    !hook.enabled &&
                    h.p.class("notice").attr("role", "status").children(own.copied),
                  hook.failingSince !== null &&
                    h.p.class("notice notice-bad").children(own.failing(words.format.instant(hook.failingSince))),
                  Facts(h, [[own.channel, `${own.channels[channel]} – ${place}`]]),
                  mayChange
                    ? h.div.class("row").children(
                        TestButton(h, { props: { subject, label: own.test, success: own.tested } }),
                        CopyButton(h, {
                          props: { subject, label: own.copy },
                          onEmit: { Done: ({ result }) => Message.Copied({ id: result }) },
                        }),
                        RemoveButton(h, {
                          props: {
                            subject,
                            label: common.remove,
                            look: "bad",
                            doubt: { question: own.question(hook.name), consequence: own.consequence },
                          },
                          onEmit: { Done: () => Message.Removed() },
                        }),
                      )
                    : h.p.class("notice").children(own.beyond),
                ),
                mayChange && deliveries,
                mayChange &&
                  h.section.class("card stack").children(
                    h.h2(own.tells),
                    EditForm(h, {
                      props: { subject, initial: filled(hook) },
                      view: (form) => {
                        const fields = Fields.of(h, words, form);
                        return fields.form(
                          ...HookInputs(h, words, texts, fields, form.whole, { channel, choices, may: visit.may }),
                          fields.submit(common.save),
                        );
                      },
                    }),
                  ),
                mayChange &&
                  h.section.class("card stack").children(
                    h.h2(own.redirect),
                    h.p(own.redirectHint),
                    RedirectForm(h, {
                      props: { subject, initial: leadingTo[channel] },
                      view: (form) => {
                        const fields = Fields.of(h, words, form);
                        return fields.form(...DestinationInputs(fields, texts, form.whole), fields.submit(common.save));
                      },
                    }),
                  ),
                mayChange && channel === "Program" && secrets,
              ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetHook.layer,
      GetHookChoices.layer,
      ListDeliveries.layer,
      EditHook.layer,
      RedirectHook.layer,
      TestHook.layer,
      CopyHook.layer,
      RemoveHook.layer,
      RenewSecret.layer,
      ForgetSecret.layer,
      SendFailed.layer,
    ]),
  );
