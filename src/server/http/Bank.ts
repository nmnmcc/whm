import { type Array, Effect, FileSystem } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as BankEntries from "../BankEntries.ts";
import { foreseen } from "../Consequences.ts";
import { inquiry, operation, withAccount } from "../Operation.ts";

/** The only file of a form. */
const contentOf = ([{ path }]: Array.NonEmptyReadonlyArray<{ readonly path: string }>) =>
  FileSystem.FileSystem.use(({ readFile }) => Effect.orDie(readFile(path)));

export const BankLive = HttpApiBuilder.group(Api, "bank", (handlers) =>
  handlers.handleAll({
    accounts: () => inquiry(BankEntries.accounts),
    look: ({ payload: { file, layout } }) =>
      inquiry(Effect.flatMap(contentOf(file), (content) => BankEntries.look(content, layout))),
    enter: ({ payload }) => Effect.flatMap(contentOf(payload.file), (file) => BankEntries.enter(file, payload.input)),
    entries: ({ query }) => inquiry(BankEntries.list(query)),
    counts: () => inquiry(BankEntries.counts),
    setAside: ({ payload }) => operation(BankEntries.setAside(payload)),
    targets: ({ query }) => inquiry(BankEntries.targets(query)),
    match: ({ payload: { customerId, ...payload } }) => operation(withAccount(customerId)(BankEntries.match(payload))),
    foresee: ({ payload: { customerId, ...payload } }) =>
      foreseen([customerId], withAccount(customerId)(BankEntries.match(payload))),
  }),
);
