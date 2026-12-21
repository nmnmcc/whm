/** Servers that take files by SFTP, such as copies of everything. Only a machine of its own speaks it, and the demo none. */
import { Context, type Effect, type Redacted } from "effect";

import type { SftpTarget } from "#domain/Backups";

import type { ModuleError } from "../modules/ModuleError.ts";
import type { Place } from "./Storage.ts";

export class Sftp extends Context.Service<
  Sftp,
  {
    /** Signs in with a key of its own, which the server knows. */
    readonly place: (server: SftpTarget, privateKey: Redacted.Redacted) => Place;
    /** Makes a key to sign in with, and the line that a server needs to know it, as `authorized_keys` holds it. */
    readonly makeKey: (
      comment: string,
    ) => Effect.Effect<{ readonly privateKey: Redacted.Redacted; readonly publicKey: string }, ModuleError>;
  }
>()("wsctl/server/stores/Sftp") {}
