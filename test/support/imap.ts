/** A mail server that gives out what lies in one mailbox, and lets in who a test says. */
import * as NodeSocketServer from "@effect/platform-node/NodeSocketServer";
import { Array, Effect, Layer, Number, Option, Record, Ref, Result, Stream, String } from "effect";
import { Base64 } from "effect/encoding";
import { Socket } from "effect/socket";

import * as Imap from "#server/mail/Imap";
import type { Login } from "#server/mail/Login";
import { Mailboxes } from "#server/mail/Mailboxes";

export interface Mailbox {
  readonly user: string;
  /** The password, or the token. */
  readonly secret: string;
  /** Mails by their numbers. */
  readonly mails: Readonly<Record<string, string>>;
  /** Nothing can be changed in it. */
  readonly isReadOnly?: boolean;
  /** The numbers of mails that it does not give out. */
  readonly broken?: ReadonlyArray<number>;
}

/** What the secret of somebody looks like on its way, in both forms. */
const proofs = ({ secret, user }: Mailbox) => ({
  PLAIN: `\0${user}\0${secret}`,
  XOAUTH2: `user=${user}\u0001auth=Bearer ${secret}\u0001\u0001`,
});

const capabilities = "IMAP4rev1 UIDPLUS SASL-IR ID AUTH=PLAIN AUTH=XOAUTH2";

const serve = Effect.fnUntraced(function* (mailbox: Mailbox) {
  const mails = yield* Ref.make(mailbox.mails);
  const doomed = yield* Ref.make<ReadonlyArray<number>>([]);
  const server = yield* NodeSocketServer.make({ port: 0, host: "127.0.0.1" });

  const answer = Effect.fnUntraced(function* (command: string, rest: string) {
    const here = yield* Ref.get(mails);
    const uids = Array.map(Record.keys(here), globalThis.Number);
    const numberOf = (uid: number) => uids.indexOf(uid) + 1;
    switch (command) {
      case "AUTHENTICATE": {
        const [method, proof = ""] = String.split(rest, " ");
        const said = Result.getOrElse(Base64.decodeString(proof), () => "");
        const isRight = Array.some(
          Record.toEntries(proofs(mailbox)),
          ([name, right]) => name === method && right === said,
        );
        return isRight ? ["OK Welcome"] : ["NO [AUTHENTICATIONFAILED] Invalid credentials"];
      }
      case "CAPABILITY":
        return [`* CAPABILITY ${capabilities}`, "OK Done"];
      case "SELECT":
        return [
          `* ${uids.length} EXISTS`,
          "* OK [UIDVALIDITY 77] Valid",
          `* OK [UIDNEXT ${Array.reduce(uids, 0, Number.max) + 1}] Next`,
          "* FLAGS (\\Seen \\Deleted)",
          `OK [READ-${mailbox.isReadOnly === true ? "ONLY" : "WRITE"}] Done`,
        ];
      case "UID SEARCH":
        // The order of the answer is up to the server.
        return [`* SEARCH ${Array.join(Array.map(Array.reverse(uids), globalThis.String), " ")}`, "OK Done"];
      case "UID FETCH": {
        const wanted = Array.map(String.split(String.split(rest, " ")[0] ?? "", ","), globalThis.Number);
        const part = Option.map(String.match(/BODY\.PEEK\[\]<(\d+)\.(\d+)>/)(rest), ([, start, length]) => ({
          start: globalThis.Number(start),
          length: globalThis.Number(length),
        }));
        if (Option.isSome(part) && Array.some(mailbox.broken ?? [], (uid) => Array.contains(wanted, uid))) {
          return ["NO Cannot read it"];
        }
        return [
          ...Array.map(Array.intersection(wanted, uids), (uid) => {
            const text = here[uid] ?? "";
            return Option.match(part, {
              onNone: () => `* ${numberOf(uid)} FETCH (UID ${uid} RFC822.SIZE ${text.length})`,
              onSome: ({ length, start }) => {
                const piece = String.slice(start, start + length)(text);
                return `* ${numberOf(uid)} FETCH (UID ${uid} BODY[]<${start}> {${piece.length}}\r\n${piece})`;
              },
            });
          }),
          "OK Done",
        ];
      }
      case "UID STORE": {
        const uid = globalThis.Number(String.split(rest, " ")[0]);
        yield* Ref.update(doomed, Array.append(uid));
        return [`* ${numberOf(uid)} FETCH (UID ${uid} FLAGS (\\Deleted))`, "OK Done"];
      }
      case "UID EXPUNGE": {
        const uid = globalThis.Number(rest);
        if (!Array.contains(yield* Ref.get(doomed), uid)) return ["OK Nothing to do"];
        yield* Ref.set(mails, Record.remove(here, rest));
        return [`* ${numberOf(uid)} EXPUNGE`, "OK Done"];
      }
      case "LOGOUT":
        return ["* BYE", "OK Done"];
      default:
        return ["OK Done"];
    }
  });

  const converse = Effect.fnUntraced(function* (socket: Socket.Socket) {
    const { write } = yield* socket.writer;
    /** A command to which the next line still belongs. */
    const begun = yield* Ref.make("");
    const read = Stream.runForEach(Socket.toStream(socket).pipe(Stream.decodeText, Stream.splitLines), (typed) =>
      Effect.gen(function* () {
        const line = `${yield* Ref.getAndSet(begun, "")}${typed}`;
        // A password comes only when the server asks for it, a token at once.
        if (String.endsWith("AUTHENTICATE PLAIN")(line)) {
          yield* Ref.set(begun, `${line} `);
          return yield* write("+ \r\n");
        }
        const [tag, first = "", ...more] = String.split(line, " ");
        const command = first === "UID" ? `UID ${more[0]}` : first;
        const rest = Array.join(first === "UID" ? Array.drop(more, 1) : more, " ");
        const lines = yield* answer(command, rest);
        // The last line says how it went, and for which command.
        return yield* write(
          Array.join(
            Array.map(lines, (each, index) => `${index === lines.length - 1 ? `${tag} ` : ""}${each}\r\n`),
            "",
          ),
        );
      }),
    );
    yield* Effect.all([read, write(`* OK [CAPABILITY ${capabilities}] Hello\r\n`)], { concurrency: "unbounded" });
  }, Effect.scoped);

  yield* Effect.forkScoped(server.run(converse));
  return { address: server.address, left: Effect.map(Ref.get(mails), Record.keys) };
});

/** Opens a mailbox as wsctl does. Answers it with what is left in it. */
export const open = Effect.fnUntraced(function* (mailbox: Mailbox, proof: NonNullable<Login["as"]>["proof"]) {
  const { address, left } = yield* serve(mailbox);
  const services = yield* Layer.build(Imap.layer);
  const mailboxes = yield* Effect.provideContext(Mailboxes, services);
  const opened = yield* mailboxes.open({
    hostname: "127.0.0.1",
    port: address._tag === "InetAddressV4" ? address.port : 0,
    encryption: "none",
    as: { user: mailbox.user, proof },
  });
  return { opened, left };
});
