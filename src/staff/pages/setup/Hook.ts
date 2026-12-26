/** A hook: where it leads, what it tells of, and what has become of that. */
import { Array, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Button } from "#components/Button";
import * as Fields from "#components/Fields";
import { Filter, FilterChoice } from "#components/Filter";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { DeliveryStatus, needsOfHook, SigningSecret } from "#domain/Hooks";
import { HookId, SecretId } from "#domain/Ids";
import { Replacement } from "#domain/Secrets";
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
  GetHookChoices,
  HookInputs,
  HookState,
  leadingTo,
  RedirectForm,
  RedirectHook,
  TestButton,
  TestHook,
} from "./HookForm.ts";
import { FreshSecret, ReplacementInputs, SecretList } from "./SecretParts.ts";

const group = "hooks";

class GetHook extends UiHttpApi.QueryService<GetHook>()("staff/GetHook", { ...queries, group, endpoint: "get" }) {}
class ListDeliveries extends UiHttpApi.QueryService<ListDeliveries>()("staff/ListDeliveries", {
  ...queries,
  group,
  endpoint: "deliveries",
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
class ReplaceSecret extends UiHttpApi.CommandService<ReplaceSecret>()("staff/ReplaceHookSecret", {
  ...commands,
  group,
  endpoint: "replaceSecret",
}) {}
class EndSecret extends UiHttpApi.CommandService<EndSecret>()("staff/EndHookSecret", {
  ...commands,
  group,
  endpoint: "endSecret",
}) {}
class SendFailed extends UiHttpApi.CommandService<SendFailed>()("staff/SendFailed", {
  ...commands,
  group,
  endpoint: "sendFailed",
}) {}

const args = (id: HookId) => ({ params: { id } });
const CopyButton = Action.make("CopyButton", HookId, { command: CopyHook, args });
const RemoveButton = Action.make("RemoveButton", HookId, {
  command: RemoveHook,
  args,
  backTo: () => StaffRoute.Connections.href({ search: { kind: "hook" } }),
});
const ReplaceForm = Form.about("ReplaceForm", HookId, {
  input: Replacement,
  command: ReplaceSecret,
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});
const EndButton = Action.make("EndButton", Schema.Struct({ id: HookId, secret: SecretId }), {
  command: EndSecret,
  needs: "settings.delete",
  args: (params) => ({ params }),
});
const SendFailedButton = Action.make("SendFailedButton", HookId, { command: SendFailed, args });

const { Hook: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({
  Copied: { id: HookId },
  Replaced: { fresh: SigningSecret },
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
      args: ({ props: { route } }) => ({ params: route.params, query: Struct.omit(route.search, ["copied", "do"]) }),
    },
  },
})
  .make({
    init: () => ({ fresh: null }),
    update: {
      Copied: ($, { id }) => $.run(address.push({ params: { id }, search: { copied: "yes" } }).pipe(Command.asNoop)),
      Replaced: (_, { fresh }) => ({ fresh }),
      Kept: ($) => $.set({ fresh: null }).run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h, { fresh }) => {
      const { texts, visit, words } = h.reads;
      const { connections, hooks: own, logs, profile } = texts;
      const { common } = words.messages;
      const { before, copied, do: open, ...filter } = h.props.route.search;

      return LoadedPage(h, words, AsyncResult.all({ hook: h.queries.hook, choices: h.queries.choices }), (loaded) => {
        const { choices, hook } = loaded;
        const { channel, name: place } = hook.place;
        const { id } = hook;
        const subject = id;
        const mayChange = Array.every(needsOfHook(hook), visit.may);

        const here = StaffRoute.Hook.href({ params: { id } });
        const secret =
          fresh === null
            ? ReplaceForm(h, {
                props: { subject, initial: { days: 7 }, success: null },
                onEmit: { Sent: ({ result }) => Message.Replaced({ fresh: result }) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return ReplacementInputs(words, texts, fields, fields.cell("days"), here);
                },
              })
            : FreshSecret(h, texts, {
                name: connections.shared.signing,
                secret: fresh.secret,
                next: h.div(Button(h, { label: connections.shared.kept, onPress: Message.Kept() })),
              });

        const deliveries = h.section.class("stack").children(
          h.h2(own.deliveries),
          Filter(
            h,
            FilterChoice({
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
                empty: { text: own.noDeliveries, add: null },
                columns: [
                  {
                    name: own.event,
                    cell: (delivery) =>
                      h.a
                        .attr("href", StaffRoute.HookDelivery.href({ params: { id: delivery.id } }))
                        .children(activityText(words, delivery.event)),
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
                Head(h, {
                  title: page.title(h.h1),
                  state: HookState(h, texts, hook),
                  about: `${own.channels[channel]} – ${place}`,
                  actions: mayChange
                    ? [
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
                        }),
                      ]
                    : [],
                }),
                copied !== undefined &&
                  !hook.enabled &&
                  h.p.class("notice").attr("role", "status").children(own.copied),
                hook.failingSince !== null &&
                  h.p.class("notice notice-bad").children(own.failing(words.format.instant(hook.failingSince))),
                !mayChange && h.p.class("notice").children(own.beyond),
                mayChange && deliveries,
                mayChange &&
                  h.section.class("card stack").children(
                    h.h2(own.events),
                    EditForm(h, {
                      props: { subject, initial: filled(hook) },
                      view: (form) => {
                        const fields = Fields.of(h, words, form);
                        return fields.form(
                          ...HookInputs(h, words, texts, fields, form.whole, { channel, choices, may: visit.may }),
                          fields.save(),
                        );
                      },
                    }),
                  ),
                mayChange &&
                  h.section.class("card stack").children(
                    h.h2(own.redirect),
                    RedirectForm(h, {
                      props: { subject, initial: leadingTo[channel] },
                      view: (form) => {
                        const fields = Fields.of(h, words, form);
                        return fields.form(...DestinationInputs(fields, texts, form.whole), fields.save("side"));
                      },
                    }),
                  ),
                mayChange &&
                  channel === "Program" &&
                  SecretList(h, words, texts, {
                    secrets: hook.secrets,
                    name: connections.shared.signing,
                    replacing: StaffRoute.Hook.href({ params: { id }, search: { do: "secret" } }),
                    ending: (former) =>
                      EndButton(h, {
                        key: former.id,
                        props: {
                          subject: { id, secret: former.id },
                          label: connections.shared.end,
                          look: "text",
                          doubt: { question: connections.shared.ending, consequence: profile.keys.consequence },
                        },
                      }),
                  }),
                Front(h, {
                  props: {
                    title: open === undefined ? null : connections.shared.replacing,
                    name: "do",
                  },
                  slots: { form: open === undefined ? null : secret },
                }),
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
      ReplaceSecret.layer,
      EndSecret.layer,
      SendFailed.layer,
    ]),
  );
