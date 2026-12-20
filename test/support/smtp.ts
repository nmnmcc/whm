/** A mail server that keeps what it takes, and answers as a test says. */
import * as NodeSocketServer from "@effect/platform-node/NodeSocketServer";
import { Array, ConfigProvider, Effect, Layer, Ref, Stream, String } from "effect";
import { Socket } from "effect/socket";

import { Mailer } from "#server/mail/Mailer";
import * as Smtp from "#server/mail/Smtp";

/** What it says at the start, to each command, and in the end to a letter. */
const usual = {
  start: "220 mail.example",
  EHLO: "250-mail.example\r\n250 AUTH PLAIN XOAUTH2",
  AUTH: "235 Welcome",
  MAIL: "250 OK",
  RCPT: "250 OK",
  DATA: "354 Go on",
  letter: "250 Taken",
  QUIT: "221 Bye",
};

export type Answers = Partial<typeof usual>;

const serve = Effect.fnUntraced(function* (changes: Answers) {
  const answers: Readonly<Record<string, string>> = { ...usual, ...changes };
  const taken = yield* Ref.make<ReadonlyArray<string>>([]);
  /** What the clients have said, apart from the letters. */
  const commands = yield* Ref.make<ReadonlyArray<string>>([]);
  const server = yield* NodeSocketServer.make({ port: 0, host: "127.0.0.1" });

  const converse = Effect.fnUntraced(function* (socket: Socket.Socket) {
    const { write } = yield* socket.writer;
    const say = (key: string) => write(`${answers[key] ?? "502 What?"}\r\n`);
    /** The lines of the letter that is being read, if one is. */
    const letter = yield* Ref.make<ReadonlyArray<string> | null>(null);
    const read = Stream.runForEach(Socket.toStream(socket).pipe(Stream.decodeText, Stream.splitLines), (line) =>
      Effect.gen(function* () {
        const lines = yield* Ref.get(letter);
        if (lines === null) {
          const command = String.slice(0, 4)(line);
          if (command === "DATA") yield* Ref.set(letter, []);
          yield* Ref.update(commands, Array.append(line));
          return yield* say(command);
        }
        if (line !== ".") return yield* Ref.set(letter, Array.append(lines, line));
        yield* Ref.set(letter, null);
        yield* Ref.update(taken, Array.append(Array.join(lines, "\r\n")));
        return yield* say("letter");
      }),
    );
    // Nothing can be written before something reads.
    yield* Effect.all([read, say("start")], { concurrency: "unbounded" });
  }, Effect.scoped);

  yield* Effect.forkScoped(server.run(converse));
  const port = server.address._tag === "InetAddressV4" ? server.address.port : 0;
  const said = Ref.get(commands);
  return {
    port,
    taken: Ref.get(taken),
    commands: said,
    /** With which words each client has shown who it is. */
    proofs: Effect.map(said, Array.filter(String.startsWith("AUTH"))),
  };
});

/** The mailer, and the letters that have arrived at the server to which it speaks. */
export const start = Effect.fnUntraced(function* (changes: Answers = {}) {
  const server = yield* serve(changes);
  const env = {
    WSCTL_SMTP_HOST: "127.0.0.1",
    WSCTL_SMTP_PORT: `${server.port}`,
    WSCTL_SMTP_TLS: "none",
    WSCTL_MAIL_FROM: "wsctl@example.com",
  };
  const config = ConfigProvider.layer(ConfigProvider.fromEnv({ env }));
  const services = yield* Layer.build(Smtp.layer.pipe(Layer.provide(config)));
  return { ...server, mailer: yield* Effect.provideContext(Mailer, services) };
});
