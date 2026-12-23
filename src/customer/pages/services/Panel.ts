/**
 * What a control panel says of a service, and what can be done there without signing in to it. The panel may be slow or
 * not answer at all, so each part comes by itself.
 */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Option, Redacted, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Query, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Everything } from "#components/Everything";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Part } from "#components/Record";
import { Badge, Facts } from "#components/Show";
import { Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { minimumLength } from "#domain/Password";
import { NewMailbox } from "#domain/Services";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { commands, outside } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { GetAbilities } from "./Abilities.ts";
import { Machine } from "./Machine.ts";

class GetUsage extends UiHttpApi.QueryService<GetUsage>()("customer/GetUsage", {
  ...outside,
  group: "services",
  endpoint: "usage",
  staleTime: "5 minutes",
}) {}
/** What a new mailbox makes old. The rest of the panel stays as it is, as each part of it asks the panel again. */
const Mailboxes = Query.Tag("mailboxes");
class GetMailboxes extends UiHttpApi.QueryService<GetMailboxes>()("customer/GetMailboxes", {
  ...outside,
  group: "services",
  endpoint: "mailboxes",
  staleTime: "5 minutes",
  tags: [Everything, Mailboxes],
}) {}
class AddMailbox extends UiHttpApi.CommandService<AddMailbox>()("customer/AddMailbox", {
  ...commands,
  group: "services",
  endpoint: "addMailbox",
  invalidates: () => [Mailboxes],
}) {}
const MailboxForm = Form.about("MailboxForm", ServiceId, {
  input: NewMailbox,
  command: AddMailbox,
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});
const sizeOf = ({ format }: Wording, megabytes: number) => format.fileSize(megabytes * 2 ** 20);

/** How much of a size is used, and of which limit. */
const usedOf =
  (words: Wording, { services: { panel: own } }: CustomerTexts) =>
  (megabytes: number | null, limit: number | null) =>
    megabytes === null
      ? null
      : limit === null
        ? own.unlimited(sizeOf(words, megabytes))
        : own.of(sizeOf(words, megabytes), sizeOf(words, limit));

const Usage = Html.component({
  name: "Usage",
  props: Schema.Struct({ id: ServiceId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { usage: { query: GetUsage, args: ({ props: { id } }) => ({ params: { id } }) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, words } = h.reads;
    const { panel: own } = texts.services;
    const used = usedOf(words, texts);
    return h.div.attr("aria-live", "polite").children(
      AsyncResult.match(h.queries.usage, {
        onInitial: () => h.p.class("loading").children(words.messages.common.loading),
        onFailure: () => h.p.class("faint").children(own.unknown),
        onSuccess: ({ value: { diskLimit, diskMegabytes, trafficLimit, trafficMegabytes } }) =>
          Facts(h, [
            [own.disk, used(diskMegabytes, diskLimit)],
            [own.traffic, used(trafficMegabytes, trafficLimit)],
          ]),
      }),
    );
  },
});

/** The mailboxes of the account, among which a new one appears. */
const MailboxList = Html.component({
  name: "MailboxList",
  props: Schema.Struct({ id: ServiceId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { mailboxes: { query: GetMailboxes, args: ({ props: { id } }) => ({ params: { id } }) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, words } = h.reads;
    const { panel: own } = texts.services;
    const used = usedOf(words, texts);
    return h.div.attr("aria-live", "polite").children(
      AsyncResult.match(h.queries.mailboxes, {
        onInitial: () => h.p.class("loading").children(words.messages.common.loading),
        onFailure: () => h.p.class("faint").children(own.mailboxesUnknown),
        onSuccess: ({ value }) =>
          Table(h, words, {
            rows: value,
            key: ({ address }) => address,
            empty: { text: own.noMailboxes, add: null },
            columns: [
              {
                name: own.mailboxAddress,
                cell: ({ address, suspended }) =>
                  suspended ? h.span(`${address} `, Badge(h, "warn", own.mailboxSuspended)) : address,
              },
              {
                name: own.mailboxUsed,
                cell: ({ quotaMegabytes, usedMegabytes }) => used(usedMegabytes, quotaMegabytes),
                needsName: true,
              },
            ],
          }),
      }),
    );
  },
});

const { Service: page } = Router.navigable(CustomerRoute);

const Message = UiSchema.TaggedEnum({ Added: {} });

export const Panel = Html.component({
  name: "Panel",
  props: Schema.Struct({
    id: ServiceId,
    /** What the service is called, where reinstalling its machine is asked for once more. */
    title: Schema.String,
    /** Whether the reader may see and make its mailboxes. */
    mayOpen: Schema.Boolean,
    /** Whether they may have something done to the machine. */
    mayChange: Schema.Boolean,
    /** Whether the form for a new mailbox is open. */
    isAdding: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { abilities: { query: GetAbilities, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: { Added: ($) => $.run(page.push({ params: { id: $.props.id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { panel: own } = texts.services;
      const { id, isAdding, mayChange, mayOpen, title } = h.props;

      const mailboxForm = MailboxForm(h, {
        props: {
          success: own.mailboxDone,
          subject: id,
          initial: { name: "", password: Redacted.make(""), quotaMegabytes: null },
        },
        onEmit: { Sent: () => Message.Added() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            // A panel that makes mailboxes has a domain, and the title is that domain.
            fields.text(fields.cell("name"), { label: own.mailboxName(title) }),
            fields.password(fields.cell("password"), {
              label: own.mailboxPassword,
              hint: own.mailboxPasswordHint(words.format.number(minimumLength)),
              autocomplete: "new-password",
            }),
            fields.optionalInteger(fields.cell("quotaMegabytes"), {
              label: own.mailboxQuota,
              none: own.mailboxUsualQuota,
              unit: own.megabytes,
            }),
            fields.finish(own.mailboxSave, CustomerRoute.Service.href({ params: { id } })),
          );
        },
      });

      return Option.match(AsyncResult.value(h.queries.abilities), {
        // Whether it answers is said where one signs in to it.
        onNone: () =>
          AsyncResult.isFailure(h.queries.abilities) && !mayOpen
            ? h.p.class("faint").children(own.unreachable)
            : h.div.attr("hidden", ""),
        onSome: ({ actions, listsMailboxes, mailboxes, usage }) => {
          const hasMachine = mayChange && Array.isReadonlyArrayNonEmpty(actions);
          const hasMailboxes = mayOpen && (listsMailboxes || mailboxes);
          if (!usage && !hasMachine && !hasMailboxes) return h.div.attr("hidden", "");
          return h.div.class("stack stack-l").children(
            usage && Part(h, { title: own.usage }, Usage(h, { props: { id } })),
            hasMachine && Machine(h, { props: { id, title, actions } }),
            hasMailboxes &&
              Part(
                h,
                {
                  title: own.mailboxes,
                  more:
                    mailboxes &&
                    LinkButton(h, {
                      label: own.newMailbox,
                      color: "outlined",
                      href: CustomerRoute.Service.href({ params: { id }, search: { form: "mailbox" } }),
                    }),
                },
                listsMailboxes && MailboxList(h, { props: { id } }),
              ),
            Front(h, {
              key: "mailbox",
              props: { title: isAdding && mayOpen && mailboxes ? own.newMailbox : null, name: "form" },
              slots: { form: mailboxForm },
            }),
          );
        },
      });
    },
  })
  .pipe(Component.provide([GetAbilities.layer, GetUsage.layer, GetMailboxes.layer, AddMailbox.layer]));
