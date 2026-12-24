/** The mailboxes of a website, and what programs for mail have to be told to reach them. */
import { Array, Number, Option, Redacted, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Facts, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { minimumLength } from "#domain/Password";
import { NewMailbox, OwnServiceView } from "#domain/Services";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { hrefOf, visit as going } from "./Address.ts";
import { Tabs, titleOf } from "./Frame.ts";
import { OpenPanel } from "./OpenPanel.ts";
import { GetMailboxes, Mailboxes } from "./Queries.ts";
import { rightsOf } from "./Rights.ts";
import { sizeOf, usedOf } from "./Used.ts";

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

/** Where programs find their mail: the ports on which every connection is encrypted from its beginning. */
const ports = { IMAP: 993, POP3: 995, SMTP: 465 } as const;

const Message = UiSchema.TaggedEnum({ Added: {} });

export const Mail = Html.component({
  name: "Mail",
  props: Schema.Struct({
    service: OwnServiceView,
    /** Whether the form for a new mailbox is open. */
    isAdding: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    mailboxes: {
      query: GetMailboxes,
      args: ({ props: { service } }) => (service.abilities.listsMailboxes ? { params: { id: service.id } } : undefined),
    },
  },
})
  .make({
    init: () => null,
    update: { Added: ($) => $.run(going($.props.service, "mail").pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { list, mail: own, panel, parts, title } = texts.services;
      const { isAdding, service } = h.props;
      const { id, server } = service;
      const { makesMailboxes, seesMailboxes, shortcuts } = rightsOf(visit, service);
      const hasWebmail = Array.contains(shortcuts, "webmail");
      const name = titleOf(words, service);
      const all = Option.getOrNull(AsyncResult.value(h.queries.mailboxes));

      const form = MailboxForm(h, {
        props: {
          success: own.done,
          subject: id,
          initial: { name: "", password: Redacted.make(""), quotaMegabytes: null },
        },
        onEmit: { Sent: () => Message.Added() },
        view: (written) => {
          const fields = Fields.of(h, words, written);
          return fields.form(
            // A panel that makes mailboxes has a domain, and the service is called by that.
            fields.text(fields.cell("name"), { label: own.name(name) }),
            fields.password(fields.cell("password"), {
              label: own.password,
              hint: own.passwordHint(format.number(minimumLength)),
              autocomplete: "new-password",
            }),
            fields.optionalInteger(fields.cell("quotaMegabytes"), {
              label: own.quota,
              none: own.usualQuota,
              unit: own.megabytes,
            }),
            fields.finish(own.save, hrefOf(service, "mail")),
          );
        },
      });

      return Page(h, {
        props: { title: parts.mail, headTitle: title(parts.mail, name), isPrivate: true },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                makesMailboxes &&
                  LinkButton(h, {
                    label: own.create,
                    icon: "add",
                    href: hrefOf(service, "mail", { form: "mailbox" }),
                    look: "main",
                  }),
                hasWebmail &&
                  OpenPanel(h, { props: { id, to: "webmail", label: panel.shortcut.webmail, look: "side" } }),
              ],
            }),
            service.isWebsite && Tabs(h, words, texts, rightsOf(visit, service), service, "mail"),
            all !== null &&
              Figures(h, [
                [parts.mail, format.number(all.length)],
                [own.used, sizeOf(words, Number.sumAll(Array.map(all, Struct.get("usedMegabytes"))))],
              ]),
            seesMailboxes &&
              h.div.attr("aria-live", "polite").children(
                AsyncResult.isFailure(h.queries.mailboxes)
                  ? h.p.class("faint").children(own.unknown)
                  : Loaded(h, words, h.queries.mailboxes, (mailboxes) =>
                      Table(h, words, {
                        rows: mailboxes,
                        key: ({ address }) => address,
                        empty: { text: own.none, add: null },
                        columns: [
                          { name: own.address, cell: ({ address }) => address },
                          {
                            name: own.used,
                            cell: ({ quotaMegabytes, usedMegabytes }) =>
                              usedOf(words, texts, usedMegabytes, quotaMegabytes),
                          },
                          {
                            name: list.status,
                            cell: ({ suspended }) => suspended && Status(h, "warn", own.suspended),
                          },
                        ],
                      }),
                    ),
              ),
            server !== null &&
              Part(
                h,
                { title: own.programs },
                Facts(h, [
                  ...Array.map(Struct.keys(ports), (protocol) => {
                    const at = `${server.hostname}:${ports[protocol]}`;
                    return [
                      `${protocol} (SSL)`,
                      Copyable(h, { key: protocol, props: { text: at, isName: true } }),
                    ] as const;
                  }),
                  [own.username, own.ownAddress],
                ]),
              ),
            Front(h, {
              props: { title: isAdding && makesMailboxes ? own.create : null, name: "form" },
              slots: { form },
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetMailboxes.layer, AddMailbox.layer]));
