/** A hook: where it leads, what it tells of, and what has become of that. */
import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Button } from "#components/Button";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded, LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import { Facts, Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { needsOfHook, SigningSecret } from "#domain/Hooks";
import { HookId, SecretId } from "#domain/Ids";
import { endonyms } from "#domain/Language";
import { Replacement } from "#domain/Secrets";
import { activityText } from "#localization/ActivityText";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { LastDays, State } from "./ConnectionParts.ts";
import {
  conditionsOf,
  DeliveryBadge,
  DestinationInputs,
  EditForm,
  EditHook,
  filled,
  GetHookChoices,
  HookInputs,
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
class SendUndelivered extends UiHttpApi.CommandService<SendUndelivered>()("staff/SendUndelivered", {
  ...commands,
  group,
  endpoint: "sendUndelivered",
}) {}

const args = (id: HookId) => ({ params: { id } });
const Menu = More.make("Menu", HookId, {
  copy: More.doing({
    command: CopyHook,
    args,
    leadsTo: (id) => StaffRoute.Hook.href({ params: { id }, search: { copied: "yes" } }),
  }),
  remove: More.doing({
    command: RemoveHook,
    needs: "settings.delete",
    args,
    backTo: () => StaffRoute.Connections.href({ search: { kind: "hook" } }),
  }),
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
const AgainButton = Action.make("AgainButton", HookId, { command: SendUndelivered, args });

const { Hook: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({
  Saved: {},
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
      args: ({ props: { route } }) => {
        const { before, of } = route.search;
        return {
          params: route.params,
          query: {
            ...(before !== undefined && { before }),
            ...(of === undefined && { status: "undelivered" as const }),
          },
        };
      },
    },
  },
})
  .make({
    init: () => ({ fresh: null }),
    update: {
      Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
      Replaced: (_, { fresh }) => ({ fresh }),
      Kept: ($) => $.set({ fresh: null }).run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h, { fresh }) => {
      const { texts, visit, words } = h.reads;
      const { connections, hooks: own, profile } = texts;
      const { format, messages } = words;
      const { common } = messages;
      const { params, search } = h.props.route;
      const { before, of } = search;

      return LoadedPage(h, words, AsyncResult.all({ page: h.queries.hook, choices: h.queries.choices }), (loaded) => {
        const {
          choices,
          page: { hook, standing, undelivered },
        } = loaded;
        const { channel, name: place } = hook.place;
        const { id } = hook;
        const subject = id;
        const mayChange = Array.every(needsOfHook(hook), visit.may);
        const here = StaffRoute.Hook.href({ params });
        const waiting = undelivered.waiting + undelivered.failed;

        const secret = () =>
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

        const edit = () =>
          EditForm(h, {
            props: { subject, initial: filled(hook) },
            onEmit: { Sent: () => Message.Saved() },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                ...HookInputs(h, words, texts, fields, form.whole, { channel, choices, may: visit.may }),
                fields.finish(common.save, here),
              );
            },
          });
        const redirect = () =>
          RedirectForm(h, {
            props: { subject, initial: leadingTo[channel] },
            onEmit: { Sent: () => Message.Saved() },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(...DestinationInputs(fields, texts, form.whole), fields.finish(common.save, here));
            },
          });
        /** What is in front of the page, with what it is called. */
        const front = {
          edit: { title: hook.name, form: edit },
          redirect: { title: own.redirect, form: redirect },
          secret: { title: connections.shared.replacing, form: secret },
        } as const;
        const open = !mayChange || search.do === undefined ? null : front[search.do];

        const deliveries = h.div.class("stack").children(
          Views(h, own.deliveries, [
            {
              label: own.undelivered,
              count: format.number(waiting),
              href: here,
              isCurrent: of === undefined,
            },
            {
              label: common.all,
              href: StaffRoute.Hook.href({ params, search: { of: "all" } }),
              isCurrent: of !== undefined,
            },
          ]),
          Loaded(h, words, h.queries.deliveries, (page) =>
            h.div.class("stack").children(
              Table(h, words, {
                rows: page.entries,
                key: (delivery) => delivery.id,
                empty: { text: of === undefined ? own.allDelivered : own.noDeliveries, add: null },
                columns: [
                  {
                    name: own.event,
                    cell: ({ createdAt, customer, event, id: delivery }) =>
                      h.div.children(
                        h.a
                          .attr("href", StaffRoute.HookDelivery.href({ params: { id: delivery } }))
                          .children(activityText(words, event)),
                        h.div
                          .class("small")
                          .children(Moment(h, words, createdAt), customer !== null && ` · ${customer.name}`),
                      ),
                  },
                  { name: own.attempts, isNumber: true, cell: ({ attempts }) => format.number(attempts) },
                  {
                    name: own.state,
                    isShort: true,
                    cell: (delivery) =>
                      h.div.children(
                        DeliveryBadge(h, texts, delivery),
                        delivery.nextAt !== null &&
                          h.div.class("small").children(own.next, " · ", Moment(h, words, delivery.nextAt)),
                      ),
                  },
                ],
              }),
              Pager(h, words, before, nextOf(page), (more) =>
                StaffRoute.Hook.href({ params, search: { ...(of !== undefined && { of }), ...more } }),
              ),
            ),
          ),
        );

        const conditions = Array.dedupe(
          Array.flatMap(hook.events, (event) => conditionsOf(words, choices, hook.conditions, event)),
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
                  state: State(h, words, texts, standing),
                  about: `${own.channels[channel]} – ${place}`,
                  actions: mayChange
                    ? [
                        waiting > 0 &&
                          AgainButton(h, {
                            props: {
                              subject,
                              label: own.resendAll(format.count(waiting)),
                              success: own.resent,
                              look: "main",
                            },
                          }),
                        TestButton(h, { props: { subject, label: own.test, success: own.tested } }),
                        Opening(h, {
                          key: "edit",
                          props: { label: common.edit, href: StaffRoute.Hook.href({ params, search: { do: "edit" } }) },
                        }),
                        Menu(h, {
                          props: {
                            subject,
                            entries: [
                              {
                                label: own.redirect,
                                icon: "edit",
                                href: StaffRoute.Hook.href({ params, search: { do: "redirect" } }),
                              },
                              { name: "copy", label: own.copy, icon: "copy" },
                              {
                                name: "remove",
                                label: common.remove,
                                icon: "delete",
                                isBad: true,
                                doubt: { question: own.question(hook.name), consequence: own.consequence },
                              },
                            ],
                          },
                        }),
                      ]
                    : [],
                }),
                search.copied !== undefined &&
                  !hook.enabled &&
                  h.p.class("notice").attr("role", "status").children(own.copied),
                hook.failingSince !== null &&
                  h.p.class("notice notice-bad").children(own.failing(format.instant(hook.failingSince))),
                !mayChange && h.p.class("notice").children(own.beyond),
                Figures(h, [
                  [
                    connections.succeededAt,
                    standing.succeededAt === null ? "–" : Moment(h, words, standing.succeededAt),
                  ],
                  [own.undelivered, format.number(waiting)],
                  [own.status.failed, format.number(undelivered.failed)],
                  [own.next, undelivered.nextAt === null ? "–" : Moment(h, words, undelivered.nextAt)],
                ]),
                LastDays(h, words, texts, standing.days),
                h.section.class("card stack").children(
                  h.h2(connections.configuration),
                  Facts(h, [
                    [own.to, place],
                    [own.events, own.count(format.count(hook.events.length))],
                    [own.conditions, Array.isReadonlyArrayNonEmpty(conditions) ? format.list(conditions) : null],
                    [own.language, channel === "Program" ? null : endonyms[hook.language]],
                  ]),
                ),
                mayChange &&
                  channel === "Program" &&
                  SecretList(h, words, texts, {
                    secrets: hook.secrets,
                    name: connections.shared.signing,
                    replacing: StaffRoute.Hook.href({ params, search: { do: "secret" } }),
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
                mayChange && deliveries,
                Front(h, {
                  props: { title: open === null ? null : open.title, name: "do" },
                  slots: { form: h.div.key(search.do ?? "none").children(open === null ? null : open.form()) },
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
      SendUndelivered.layer,
    ]),
  );
