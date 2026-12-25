#!/usr/bin/env node
/** The program `wsctl`: it serves the installation, and does what only whoever runs it may do. */
import { NodeCrypto, NodeDns, NodeRuntime, NodeServices } from "@effect/platform-node";
import { Array, Config, Console, Effect, Layer, Logger, Option, Path, Redacted, Schema, Stdio } from "effect";
import { Argument, Command, Flag, Prompt } from "effect/cli";
import { SecureRandom } from "effect/crypto";
import { Base64 } from "effect/encoding";

import * as Ending from "#cli/Ending";
import { doctor, status } from "#cli/Examining";
import * as Importing from "#cli/Importing";
import { migrate, rollback } from "#cli/Updating";
import { work } from "#cli/Working";
import { Installation } from "#domain/Installation";
import { endonyms, Language } from "#domain/Language";
import { ModuleName } from "#domain/Modules";
import { NewPassword } from "#domain/Password";
import { addressIn } from "#domain/Site";
import { CurrencyCode, Email, Line, ZoneName } from "#domain/Text";
import { Actor, system } from "#server/Actor";
import * as Credentials from "#server/Credentials";
import { Dumper } from "#server/database/Dumper";
import * as Postgres from "#server/database/Postgres";
import * as Thread from "#server/documents/Thread";
import * as Ground from "#server/Ground";
import * as Server from "#server/http/Server";
import * as Inbound from "#server/Inbound";
import * as Installations from "#server/Installations";
import * as Imap from "#server/mail/Imap";
import * as Smtp from "#server/mail/Smtp";
import * as Drivers from "#server/modules/Drivers";
import * as Internet from "#server/modules/Internet";
import * as Undici from "#server/modules/Undici";
import * as Observability from "#server/Observability";
import { operation } from "#server/Operation";
import * as Installed from "#server/plugins/Installed";
import * as Loader from "#server/plugins/Loader";
import * as Scaffold from "#server/plugins/Scaffold";
import * as Program from "#server/Program";
import { Releases } from "#server/Releases";
import * as Requirements from "#server/Requirements";
import { Leaks } from "#server/security/Leaks";
import { OpenId } from "#server/security/OpenId";
import { Passwords } from "#server/security/Passwords";
import { Reach } from "#server/security/Reach";
import * as Settings from "#server/Settings";
import { Site } from "#server/Site";
import * as Ssh from "#server/stores/Ssh";
import { Storage } from "#server/stores/Storage";
import * as Tries from "#server/Tries";
import * as Versions from "#server/Versions";

import packageJson from "../package.json" with { type: "json" };

/** What every command works with that touches the installation. Files may lie in stores elsewhere. */
const core = Program.core.pipe(
  Layer.provideMerge(Installed.layer),
  Layer.provideMerge(
    Layer.mergeAll(
      Passwords.layer,
      Leaks.layer,
      OpenId.layer,
      Storage.layer,
      Ssh.layer,
      Dumper.layer,
      Postgres.layer,
      Tries.layer,
    ),
  ),
  Layer.provideMerge(Undici.layer),
  Layer.provideMerge(Layer.merge(Reach.layer, Postgres.layerClient)),
);

/** What only the server does: it speaks to other systems, prints documents, and fetches and sends mails. */
const outside = Layer.mergeAll(Program.mails, Drivers.layer, Ground.layer).pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      Imap.layer,
      Smtp.outgoing,
      Thread.layer,
      Layer.provideMerge(Internet.layer, NodeDns.layer),
      Releases.layer,
    ),
  ),
  Layer.provideMerge(core),
);

const serve = Command.make("serve", {}, () =>
  Layer.merge(Server.layer, Program.background).pipe(
    Layer.provideMerge(outside),
    // Nobody can have the same happen again to see where it was, as with the other commands.
    Layer.tapCause((cause) => (Ending.isMistake(cause) ? Effect.logError("wsctl ends", cause) : Effect.void)),
    (all) => Requirements.after([], all),
    Layer.provide(Observability.layer),
    Layer.build,
    Effect.flatMap((running) =>
      Effect.provideContext(Effect.andThen(Effect.forkScoped(Installations.invite), Requirements.overtaken), running),
    ),
    Effect.scoped,
  ),
).pipe(Command.withDescription("Serve the installation, and do its work in the background"));

/** The answer is all that stands in the output, so that programs can read it. */
const atWork = Layer.merge(outside, Layer.succeed(Actor, system)).pipe(
  Layer.provideMerge(Layer.succeed(Logger.LogToStderr, true)),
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
  const given = yield* Config.option(Config.schema(NewPassword, "WSCTL_ADMIN_PASSWORD"));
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
  ).pipe(
    Effect.catchTag("QuitError", () => Effect.fail(new Ending.Ended({ code: Ending.codes.left }))),
    Effect.flatMap((password) => Schema.decodeEffect(NewPassword)(password)),
  );
});

const ownZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;

const install = Command.make(
  "install",
  {
    companyName: asked("company", Line, { description: "Name of the company", message: "Name of the company" }),
    language: Flag.Literals("language", Language.literals).pipe(
      Flag.withDescription("Language of the company, for visitors whose own wsctl does not speak"),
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
  ({ email, name, ...company }) =>
    Effect.gen(function* () {
      yield* Versions.upgrade([]);
      const administrator = { name, email, language: company.language, password: yield* newPassword };
      const isNew = Option.isSome(
        yield* Installations.install(Installation.make({ ...company, companyTaxId: "", administrator })),
      );
      const { url } = yield* Site;
      yield* Console.log(
        isNew ? `Done. Sign in at ${addressIn({ url: url.href }, "/admin")}` : "There is an administrator already.",
      );
    }),
).pipe(
  Command.withDescription("Set up a new installation, with its first administrator"),
  Command.provide(Requirements.after(Requirements.beforeMigration, core)),
);

const recover = Command.make(
  "recover",
  { email: Argument.String("email").pipe(Argument.withSchema(Email)) },
  ({ email }) =>
    operation(Credentials.recover(email)).pipe(
      Effect.flatMap((link) => Console.log(`Choose a new password within an hour: ${Redacted.value(link)}`)),
      Effect.catchTag("NotFound", () =>
        Effect.fail(new Ending.Ended({ code: Ending.codes.refused, says: "No administrator has this address." })),
      ),
    ),
).pipe(
  Command.withDescription("Let an administrator back in who has lost the password or the authenticator"),
  Command.provide(Requirements.after(Requirements.withoutPages, Layer.merge(core, Layer.succeed(Actor, system)))),
);

const unlock = Command.make("unlock", {}, () =>
  operation(Settings.save({ staffNetworks: [] })).pipe(
    Effect.andThen(Console.log("Staff and their programs get in from every network again.")),
  ),
).pipe(
  Command.withDescription("Let staff in from every network again, if none is left from which they get in"),
  Command.provide(Requirements.after(Requirements.withoutPages, Layer.merge(core, Layer.succeed(Actor, system)))),
);

const receive = Command.make("receive", {}, () =>
  // oxlint-disable-next-line effecttsgo/strict-effect-provide -- A mail server has to be told as well that this failed.
  Stdio.Stdio.use(({ stdin }) => Inbound.receive(stdin).pipe(Effect.provide(core), Inbound.forMailServers)),
).pipe(Command.withDescription("Take in a message for the support departments, as mail servers hand one over"));

/** Says of each plugin whether it loads, and why not. */
const pluginsReport = Effect.flatMap(Installed.all, (candidates) =>
  Effect.forEach(Loader.found(candidates), ({ name, origin, problems, source, version }) =>
    Console.log(
      Array.join(
        [
          `${name} ${version} (${source}, ${origin}): ${Array.isReadonlyArrayEmpty(problems) ? "loads" : "cannot be loaded"}`,
          ...Array.map(problems, (problem) => `  ${problem}`),
        ],
        "\n",
      ),
    ),
  ),
);

const plugins = Command.make("plugins", {}, () => pluginsReport).pipe(
  Command.withDescription("Say of each plugin whether it loads, and why not"),
  Command.withSubcommands([
    Command.make("install", {}, () => Effect.andThen(Installed.install, pluginsReport)).pipe(
      Command.withDescription("Install the npm packages that WSCTL_PLUGINS names, without running their scripts"),
    ),
    Command.make(
      "new",
      {
        name: Argument.String("name").pipe(Argument.withSchema(ModuleName)),
        authority: Flag.Boolean("authority").pipe(
          Flag.withDefault(false),
          Flag.withDescription("One that brings a tax authority"),
        ),
        gateway: Flag.Boolean("gateway").pipe(
          Flag.withDefault(false),
          Flag.withDescription("One that brings a payment provider"),
        ),
        panel: Flag.Boolean("panel").pipe(
          Flag.withDefault(false),
          Flag.withDescription("One that brings a panel or a hypervisor"),
        ),
        registrar: Flag.Boolean("registrar").pipe(
          Flag.withDefault(false),
          Flag.withDescription("One that brings a registrar"),
        ),
      },
      ({ name, ...brings }) =>
        Effect.gen(function* () {
          const [kind, ...others] = Array.filter(Scaffold.kinds, (one) => brings[one]);
          if (kind === undefined || Array.isReadonlyArrayNonEmpty(others)) {
            return yield* new Ending.Ended({
              code: Ending.codes.usage,
              says: "Say what it is to bring: one of --authority, --gateway, --panel and --registrar.",
            });
          }
          const path = yield* Path.Path;
          const into = yield* Scaffold.make(name, kind, path.resolve(".")).pipe(
            Effect.catchReason("PlatformError", "AlreadyExists", () =>
              Effect.fail(
                new Ending.Ended({
                  code: Ending.codes.refused,
                  says: `There is something called ${name} here already.`,
                }),
              ),
            ),
          );
          return yield* Console.log(`${into} has a plugin to go on from. Run pnpm test there.`);
        }),
    ).pipe(Command.withDescription("Write a plugin to go on from into a new folder, with a test that passes")),
  ]),
);

const installed = Requirements.after(Requirements.withoutPages, atWork);

/** Reading another system and writing a sample need no installation. */
const importing = Command.make("import").pipe(
  Command.withDescription("Take over the customers of another system, with all that belongs to them"),
  Command.withSubcommands([
    Command.provide(Importing.whmcs, Layer.provide(Undici.layer, Reach.layer)),
    Importing.sample,
    Command.provide(Importing.tried, installed),
    Command.provide(Importing.run, installed),
  ]),
);

const keygen = Command.make("keygen", {}, () =>
  SecureRandom.SecureRandom.use((random) => random.randomBytes(32)).pipe(
    Effect.flatMap((key) => Console.log(Base64.encode(key))),
  ),
).pipe(Command.withDescription("Make a key for WSCTL_SECRET_KEY"));

Command.make("wsctl").pipe(
  Command.withDescription(packageJson.description),
  Command.withSubcommands([
    serve,
    Command.provide(migrate, Requirements.after(Requirements.beforeMigration, core)),
    Command.provide(rollback, Requirements.after(Requirements.withAnyTables, core)),
    install,
    doctor,
    status,
    Command.provide(work, installed),
    importing,
    recover,
    unlock,
    receive,
    plugins,
    keygen,
  ]),
  Command.provide(Ending.traces),
  Command.run({ version: packageJson.version }),
  Ending.plainly,
  Effect.provide(Layer.mergeAll(Ending.layer, NodeServices.layer, NodeCrypto.layer)),
  NodeRuntime.runMain,
);
