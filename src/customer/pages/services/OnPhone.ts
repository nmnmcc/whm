/** How a mailbox gets onto a telephone: as a picture that it reads, or as a file from which it sets itself up. */
import { Array, Option, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { DownloadButton } from "#components/Button";
import { SelectField } from "#components/Control";
import { QrCode } from "#components/QrCode";
import { Part } from "#components/Record";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { usualPorts } from "#domain/MailAccounts";
import { HostName } from "#domain/Text";

import { addresses } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const Message = UiSchema.TaggedEnum({ Chose: { address: Schema.String } });

export const OnPhone = Html.component({
  name: "OnPhone",
  props: Schema.Struct({ id: ServiceId, hostname: HostName, mailboxes: Schema.NonEmptyArray(Schema.String) }),
  model: Schema.Struct({ chosen: Schema.NullOr(Schema.String) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
}).make({
  init: () => ({ chosen: null }),
  update: { Chose: (_, { address }) => ({ chosen: address }) },
  view: (h, { chosen }) => {
    const { texts, visit, words } = h.reads;
    const { mail: own } = texts.services;
    const { hostname, id, mailboxes } = h.props;
    const address = Option.getOrElse(
      Array.findFirst(mailboxes, (one) => one === chosen),
      () => mailboxes[0],
    );
    const settings = [
      address,
      `IMAP ${hostname}:${usualPorts.imap.implicit} SSL`,
      `SMTP ${hostname}:${usualPorts.smtp.implicit} SSL`,
    ];
    return Part(
      h,
      { title: own.phone },
      SelectField(h, words, {
        id: "phone-mailbox",
        name: "phone-mailbox",
        label: own.kinds.mailbox,
        isRequired: true,
        value: address,
        options: Array.map(mailboxes, (one) => ({ value: one, label: one })),
        onPick: (next) => Message.Chose({ address: next }),
      }),
      h.div(QrCode(h, { label: own.code(address), text: Array.join(settings, "\n") })),
      h.div(
        DownloadButton(h, visit.site, {
          label: own.profile,
          path: addresses.services.mailProfile({ params: { id, mailbox: address } }),
        }),
      ),
      h.p.class("faint small").children(own.profileHint),
    );
  },
});
