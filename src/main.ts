#!/usr/bin/env node
/** The program `whm`: it serves the installation, and does what only whoever runs it may do. */
import { NodeCrypto, NodeRuntime, NodeServices } from "@effect/platform-node";
import { Array, Config, Console, Effect, Layer, Logger, Option, Redacted, Schema, Stdio } from "effect";
import { Argument, CliError, Command, Flag, Prompt } from "effect/cli";
import { SecureRandom } from "effect/crypto";
import { Base64 } from "effect/encoding";
import { PersistedQueue, RateLimiter } from "effect/persistence";

import { Installation } from "#domain/Installation";
import { endonyms, Language } from "#domain/Language";
import { NewPassword } from "#domain/Password";
import { CountryCode, CurrencyCode, Email, Line, ZoneName } from "#domain/Text";
import { Actor, system } from "#server/Actor";
import { Storage } from "#server/Attachments";
import * as Credentials from "#server/Credentials";
import { Database, layerClient, migrations } from "#server/database/Database";
import * as Documents from "#server/documents/Documents";
import { Printer } from "#server/documents/Printer";
import * as Fulfilment from "#server/Fulfilment";
import * as Server from "#server/http/Server";
import * as Inbound from "#server/Inbound";
import * as Installations from "#server/Installations";
import { Jobs } from "#server/Jobs";
import { Mailer } from "#server/mail/Mailer";
import * as Drivers from "#server/modules/Drivers";
import { Http } from "#server/modules/Http";
import { operation } from "#server/Operation";
import { Postman } from "#server/Postman";
import { Passwords } from "#server/security/Passwords";
import { Vault } from "#server/security/Vault";
import { Site } from "#server/Site";
import * as Worker from "#server/Worker";

import packageJson from "../package.json" with { type: "json" };

const queue = PersistedQueue.layer.pipe(
  Layer.provideMerge(PersistedQueue.layerStoreSql({ tableName: "jobs" })),
  Layer.orDie,
);

/** What every command works with that touches the installation. */
const core = Layer.mergeAll(
  Jobs.layer,
  Fulfilment.layer,
  Passwords.layer,
  Site.layer,
  Storage.layer,
  Vault.layer,
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
).pipe(Layer.provideMerge(queue), Layer.provideMerge(Database.layer), Layer.provideMerge(layerClient));

/** What only the server does: it speaks to other systems, prints documents and sends mails. */
const outside = Postman.layer.pipe(
  Layer.provideMerge(Documents.enclosures),
  Layer.provideMerge(Layer.mergeAll(Mailer.layer, Printer.layer, Drivers.layer.pipe(Layer.provide(Http.layer)))),
  Layer.provideMerge(core),
);

/** The log is for people in a terminal, and has one line for each event elsewhere, where programs read it. */
const log = Layer.unwrap(
  Stdio.Stdio.use(({ stdoutIsTerminal }) =>
    Effect.map(stdoutIsTerminal, (isTerminal) =>
      Logger.layer([isTerminal ? Logger.consolePretty() : Logger.consoleLogFmt, Logger.tracerLogger]),
    ),
  ),
);

const serve = Command.make("serve", {}, () =>
  Layer.mergeAll(Server.layer, Worker.layer, PersistedQueue.layerCleanup()).pipe(
    Layer.provide(outside),
    Layer.provide(log),
    Layer.launch,
  ),
).pipe(Command.withDescription("Serve the installation, and do its work in the background"));

const migrate = Command.make("migrate", {}, () => migrations).pipe(
  Command.withDescription("Bring the database up to date, as is needed before each new version is served"),
  Command.provide(layerClient),
);

/** Asks for what is not given as a flag, until it fits. */
const asked = <A>(
  name: string,
  schema: Schema.Codec<A, string>,
  { description, message, usual }: { readonly description: string; readonly message: string; readonly usual?: string },
) =>
  Flag.String(name).pipe(
    Flag.withDescription(description),
    Flag.withFallbackPrompt(
      Prompt.String({
        message,
        ...(usual === undefined ? {} : { default: usual }),
        validate: (text) =>
          Schema.decodeEffect(schema)(text).pipe(
            Effect.as(text),
            Effect.mapError(({ message: problem }) => problem),
          ),
      }),
    ),
    Flag.withSchema(schema),
  );

/** A password is never a flag, which everyone on the machine could read in the list of programs. */
const newPassword = Effect.gen(function* () {
  const given = yield* Config.option(Config.schema(NewPassword, "WHM_ADMIN_PASSWORD"));
  if (Option.isSome(given)) return given.value;
  return yield* Prompt.run(
    Prompt.Password({
      message: "Password",
      validate: (text) =>
        Schema.decodeEffect(NewPassword)(Redacted.make(text)).pipe(
          Effect.as(text),
          Effect.mapError(({ message }) => message),
        ),
    }),
  ).pipe(Effect.flatMap((password) => Schema.decodeEffect(NewPassword)(password)));
});

const ownZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;

const install = Command.make(
  "install",
  {
    companyName: asked("company", Line, { description: "Name of the company", message: "Name of the company" }),
    companyCountry: Flag.String("country").pipe(
      Flag.withDescription("Where the company is, as a code of ISO 3166 such as DE"),
      Flag.withSchema(CountryCode),
      Flag.optional,
    ),
    language: Flag.Literals("language", Language.literals).pipe(
      Flag.withDescription("Language of the company, for visitors whose own whm does not speak"),
      Flag.withFallbackPrompt(
        Prompt.Select({
          message: "Language of the company",
          choices: Array.map(Language.literals, (value) => ({ title: endonyms[value], value })),
        }),
      ),
    ),
    timeZone: asked("time-zone", ZoneName, {
      description: "Time zone that decides when a day begins, such as Asia/Tokyo",
      message: "Time zone of the company",
      usual: ownZone,
    }),
    currency: asked("currency", CurrencyCode, {
      description: "Currency of the company, as a code of ISO 4217 such as BRL",
      message: "Currency of the company (ISO 4217)",
    }),
    name: asked("name", Line, { description: "Name of the first administrator", message: "Your name" }),
    email: asked("email", Email, { description: "E-mail address to sign in with", message: "Your e-mail address" }),
  },
  ({ companyCountry, email, name, ...company }) =>
    Effect.gen(function* () {
      yield* migrations;
      const admin = { name, email, password: yield* newPassword };
      const isNew = yield* Installations.install(
        Installation.make({ ...company, companyCountry: Option.getOrNull(companyCountry), admin }),
      );
      const { url } = yield* Site;
      yield* Console.log(isNew ? `Done. Sign in at ${url.origin}/admin` : "There is an administrator already.");
    }),
).pipe(Command.withDescription("Set up a new installation, with its first administrator"), Command.provide(core));

const recover = Command.make(
  "recover",
  { email: Argument.String("email").pipe(Argument.withSchema(Email)) },
  ({ email }) =>
    operation(Credentials.recover(email)).pipe(
      Effect.flatMap((link) => Console.log(`Choose a new password within an hour: ${link}`)),
      Effect.catchTag("NotFound", (cause) =>
        Effect.fail(new CliError.UserError({ cause, userMessage: "No administrator has this address." })),
      ),
    ),
).pipe(
  Command.withDescription("Let an administrator back in who has lost the password or the authenticator"),
  Command.provide(Layer.mergeAll(core, Layer.succeed(Actor, system))),
);

const receive = Command.make("receive", {}, () =>
  // oxlint-disable-next-line effecttsgo/strict-effect-provide -- A mail server has to be told as well that this failed.
  Stdio.Stdio.use(({ stdin }) => Inbound.receive(stdin).pipe(Effect.provide(core), Inbound.forMailServers)),
).pipe(Command.withDescription("Take in a message for the support departments, as mail servers hand one over"));

const keygen = Command.make("keygen", {}, () =>
  SecureRandom.SecureRandom.use((random) => random.randomBytes(32)).pipe(
    Effect.flatMap((key) => Console.log(Base64.encode(key))),
  ),
).pipe(Command.withDescription("Make a key for WHM_SECRET_KEY"));

Command.make("whm").pipe(
  Command.withDescription("Billing, provisioning and support for web hosting providers"),
  Command.withSubcommands([serve, migrate, install, recover, receive, keygen]),
  Command.run({ version: packageJson.version }),
  Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
  NodeRuntime.runMain,
);
