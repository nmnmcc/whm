/** What a program for mail has to be told: for a mailbox of whoever reads, or what is the same for all. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { SelectField } from "#components/Control";
import { Copyable } from "#components/Copyable";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { usualPorts } from "#domain/MailAccounts";

import { queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ListMailboxes extends UiHttpApi.QueryService<ListMailboxes>()("customer/ListMailboxes", {
  ...queries,
  group: "services",
  endpoint: "allMailboxes",
}) {}

const Message = UiSchema.TaggedEnum({ Chose: { address: Schema.String } });

export const MailSettings = Html.component({
  name: "MailSettings",
  model: Schema.Struct({ chosen: Schema.NullOr(Schema.String) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    mailboxes: {
      query: ListMailboxes,
      args: ({ reads: { visit } }) =>
        visit.session !== null && mayAccess(visit.session, "services.access") ? {} : undefined,
    },
  },
})
  .make({
    init: () => ({ chosen: null }),
    update: { Chose: (_, { address }) => ({ chosen: address }) },
    view: (h, { chosen }) => {
      const { texts, words } = h.reads;
      const own = texts.content.help.mail;
      const mailboxes = Option.getOrElse(AsyncResult.value(h.queries.mailboxes), Array.empty);
      const found = Option.getOrNull(
        Option.orElse(
          Array.findFirst(mailboxes, ({ mailbox }) => mailbox === chosen),
          () => Array.head(mailboxes),
        ),
      );
      const copyable = (key: string, text: string) => Copyable(h, { key, props: { text, isName: true } });
      const server = (key: string) => (found === null ? own.anyServer : copyable(key, found.hostname));
      const port = (key: string, number: number) =>
        Copyable(h, { key, props: { text: own.port(`${number}`), copied: `${number}` } });
      return h.div.class("stack").children(
        found !== null &&
          SelectField(h, words, {
            id: "mailbox",
            name: "mailbox",
            label: own.mailbox,
            isRequired: true,
            value: found.mailbox,
            options: Array.map(mailboxes, ({ mailbox }) => ({ value: mailbox, label: mailbox })),
            onPick: (address) => Message.Chose({ address }),
          }),
        Facts(h, [
          [own.username, found === null ? own.wholeAddress : copyable("username", found.mailbox)],
          [own.incomingServer, server("incoming")],
          [own.incomingPort, port("IMAP", usualPorts.imap.implicit)],
          [own.outgoingServer, server("outgoing")],
          [own.outgoingPort, port("SMTP", usualPorts.smtp.implicit)],
        ]),
      );
    },
  })
  .pipe(Component.provide(ListMailboxes.layer));
