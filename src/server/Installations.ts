/** Makes an empty database an installation that someone can sign in to. */
import { Effect, Option, Predicate, Record } from "effect";

import type { Installation } from "#domain/Installation";
import { usualDecimals } from "#domain/Money";
import type { Settings } from "#domain/Settings";
import { StaffNotice } from "#domain/Vocabulary";
import { catalogs } from "#localization/Catalogs";
import type { Messages } from "#localization/Messages";

import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as NewPasswords from "./NewPasswords.ts";
import { first, known, operation } from "./Operation.ts";

const inEachLanguage = (text: (messages: Messages) => string) => Record.map(catalogs, text);

/**
 * Furnishes a new installation: the first administrator, the currency,
 * departments that customers can write to, and more statuses for tickets.
 * Answers whether there was anything to do. Nothing changes if someone can sign
 * in already.
 */
export const install = Effect.fn("Installations.install")(function* ({
  admin: { password, ...admin },
  currency,
  ...rules
}: Installation) {
  const passwordHash = yield* NewPasswords.hash(password, Option.none());
  const { language } = rules;
  const { full, support } = catalogs[language].installation;
  return yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      if (Predicate.isNotUndefined(yield* writer.query.admins.findFirst({ columns: { id: true } }))) return false;
      const value: Partial<typeof Settings.Encoded> = rules;
      yield* writer.insert(tables.settings).values({ key: "settings", value });
      yield* writer
        .insert(tables.currencies)
        .values({ code: currency, decimals: usualDecimals(currency), isDefault: true })
        .onConflictDoNothing();
      const { id: roleId } = yield* known(
        first(
          writer
            .insert(tables.roles)
            .values({ name: full, permissions: ["all"] })
            .returning(),
        ),
      );
      yield* writer.insert(tables.roles).values({
        name: support,
        permissions: ["customers.change", "services.change", "services.commands", "support.change"],
      });
      yield* writer
        .insert(tables.admins)
        .values({ ...admin, roleId, passwordHash, language, notices: StaffNotice.literals });
      yield* writer.insert(tables.departments).values([
        { name: inEachLanguage(({ installation }) => installation.support), customersOnly: false },
        { name: inEachLanguage(({ installation }) => installation.billing), position: 1 },
      ]);
      yield* writer.insert(tables.ticketStatuses).values([
        { name: inEachLanguage(({ installation }) => installation.onHold), meaning: "held", position: 3 },
        { name: inEachLanguage(({ installation }) => installation.inProgress), meaning: "held", position: 4 },
      ]);
      return true;
    }),
  );
});
