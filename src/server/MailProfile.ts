/**
 * Files from which the mail programs of Apple set themselves up for a mailbox. Such a profile is a property list in XML.
 * It has no password, as whoever opens it is asked for that.
 */
import { Array, Effect, Record, Stream, String } from "effect";
import { SecureRandom } from "effect/crypto";
import type { Xml } from "effect/encoding";

import { usualPorts } from "#domain/MailAccounts";
import type { HostName } from "#domain/Text";

import { element, write } from "./modules/Elements.ts";
import { office } from "./Operation.ts";

type Value = string | number | true | ReadonlyArray<Values>;
interface Values {
  readonly [key: string]: Value;
}

const valueOf = (value: Value): Xml.Element =>
  value === true
    ? element("true")
    : typeof value === "number"
      ? element("integer", `${value}`)
      : typeof value === "string"
        ? element("string", value)
        : element("array", ...Array.map(value, dictionaryOf));

const dictionaryOf = (values: Values): Xml.Element =>
  element("dict", ...Array.flatMap(Record.toEntries(values), ([key, value]) => [element("key", key), valueOf(value)]));

export const make = Effect.fn("MailProfile.make")(function* (address: string, hostname: HostName) {
  const { settings } = yield* office;
  const random = yield* SecureRandom.SecureRandom;
  // One for the same mailbox takes the place of the one before, as it has the same name.
  const identifier = `${hostname}.${String.replaceAll(/[^A-Za-z0-9.-]/g, "-")(address)}`;
  const common = { PayloadVersion: 1, PayloadOrganization: settings.companyName, PayloadDisplayName: address };
  const document: Xml.Element = {
    ...element(
      "plist",
      dictionaryOf({
        ...common,
        PayloadType: "Configuration",
        PayloadIdentifier: identifier,
        PayloadUUID: yield* random.uuidV4(),
        PayloadContent: [
          {
            ...common,
            PayloadType: "com.apple.mail.managed",
            PayloadIdentifier: `${identifier}.mail`,
            PayloadUUID: yield* random.uuidV4(),
            EmailAccountType: "EmailTypeIMAP",
            EmailAccountDescription: address,
            EmailAddress: address,
            IncomingMailServerAuthentication: "EmailAuthPassword",
            IncomingMailServerHostName: hostname,
            IncomingMailServerPortNumber: usualPorts.imap.implicit,
            IncomingMailServerUseSSL: true,
            IncomingMailServerUsername: address,
            OutgoingMailServerAuthentication: "EmailAuthPassword",
            OutgoingMailServerHostName: hostname,
            OutgoingMailServerPortNumber: usualPorts.smtp.implicit,
            OutgoingMailServerUseSSL: true,
            OutgoingMailServerUsername: address,
            OutgoingPasswordSameAsIncomingPassword: true,
          },
        ],
      }),
    ),
    attributes: { version: "1.0" },
  };
  return {
    // It holds nothing but texts and numbers, which is always a document.
    content: Stream.encodeText(Stream.make(yield* Effect.orDie(write(document)))),
    name: `${address}.mobileconfig`,
    type: "application/x-apple-aspen-config",
  };
});
