/** Opens mailboxes by IMAP. */
import { Array, Effect, Layer, Option, Order, Predicate, Schema } from "effect";
import { ImapFlow } from "imapflow";

import { ModuleError, refused, unreachable } from "../modules/ModuleError.ts";
import { authOf, explainedBy, type Login, patience } from "./Login.ts";
import { Mailboxes } from "./Mailboxes.ts";

const Failure = Schema.Struct({
  authenticationFailed: Schema.optional(Schema.Boolean),
  /** What the server said. */
  responseText: Schema.optional(Schema.String),
  message: Schema.String,
});

const explain = explainedBy(
  Failure,
  ({ authenticationFailed = false, message, responseText }) =>
    new ModuleError({ reason: authenticationFailed ? "Refused" : "Unreachable", detail: responseText ?? message }),
);

const attempt = <A>(run: () => Promise<A>) => Effect.tryPromise({ try: run, catch: explain });

/** How many mails are looked at in one go. */
const most = 50;

/** In bytes. Nothing that is asked for is longer, so a server that sends more is not listened to. */
const largest = 48 * 1024 * 1024;

const clientOf = (login: Login) => {
  const client = new ImapFlow({
    host: login.hostname,
    port: login.port,
    secure: login.encryption === "implicit",
    ...(login.encryption === "implicit" ? {} : { doSTARTTLS: login.encryption === "starttls" }),
    ...authOf(login),
    ...patience,
    clientInfo: { name: "wsctl" },
    logger: false,
    disableAutoIdle: true,
    maxLiteralSize: largest,
    maxLineLength: largest,
    maxResponseSize: 2 * largest,
  });
  // Whatever is asked of a connection that breaks fails as well, and says so.
  client.on("error", () => undefined);
  return client;
};

const open = Effect.fn("Imap.open")(function* (login: Login) {
  const client = yield* Effect.acquireRelease(
    Effect.sync(() => clientOf(login)),
    (opened) => Effect.ignore(attempt(() => (opened.usable ? opened.logout() : Promise.resolve(opened.close())))),
  );
  yield* Effect.onInterrupt(
    attempt(() => client.connect()),
    () => Effect.sync(() => client.close()),
  );
  const { readOnly, uidValidity } = yield* attempt(() => client.mailboxOpen("INBOX"));
  if (readOnly === true) return yield* refused("Nothing can be deleted from this mailbox.");
  return {
    validity: uidValidity,
    besides: Effect.fnUntraced(function* (known: ReadonlyArray<number>) {
      const found = yield* attempt(() => client.search({ deleted: false }, { uid: true }));
      if (!Array.isArray(found)) return yield* unreachable("The mails of this mailbox cannot be listed.");
      const uids = Array.sort(Array.difference(found, known), Order.Number);
      const first = Array.take(uids, most);
      const sizes = Array.isArrayNonEmpty(first)
        ? yield* attempt(() =>
            client.fetchAll(
              Array.join(Array.map(first, globalThis.String), ","),
              { uid: true, size: true },
              { uid: true },
            ),
          )
        : [];
      return {
        mails: Array.map(
          Array.sortWith(sizes, ({ uid }) => uid, Order.Number),
          ({ size = 0, uid }) => ({ uid, size }),
        ),
        isMore: uids.length > most,
        gone: Array.difference(known, found),
      };
    }),
    read: (uid: number, bytes: number) =>
      Effect.map(
        attempt(() => client.fetchOne(`${uid}`, { source: { start: 0, maxLength: bytes } }, { uid: true })),
        (mail) =>
          mail === false || Predicate.isUndefined(mail.source)
            ? Option.none()
            : Option.some(new Uint8Array(mail.source)),
      ),
    isOpen: Effect.sync(() => client.usable),
    remove: (uid: number) =>
      Effect.flatMap(
        attempt(() => client.messageDelete(`${uid}`, { uid: true })),
        (isDone) => (isDone ? Effect.void : unreachable("A mail cannot be deleted from the mailbox.")),
      ),
  };
});

export const layer = Layer.succeed(Mailboxes, Mailboxes.of({ open }));
