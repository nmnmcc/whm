/** Mails that administrators send to themselves, to see whether they arrive and how they look. The log does not have them. */
import { Effect } from "effect";
import { SecureRandom } from "effect/crypto";

import { NotFound } from "#domain/Errors";
import type { Language } from "#domain/Language";
import { companyCountry } from "#domain/Settings";
import type { Rendition } from "#domain/Templates";

import { Actor, adminId } from "../Actor.ts";
import { Database } from "../database/Database.ts";
import { asked, Office } from "../Operation.ts";
import { Site } from "../Site.ts";
import { wordingFor } from "../Wording.ts";
import { compose } from "./Letter.ts";
import { Mailer, type Route } from "./Mailer.ts";

/** The administrator who asks for it. */
export const whoAsks = Effect.gen(function* () {
  const { read } = yield* Database;
  const id = yield* Effect.mapError(Effect.fromOption(adminId(yield* Actor)), () => new NotFound());
  return yield* asked(read.query.admins.findFirst({ where: { id } }));
});

type Admin = Effect.Success<typeof whoAsks>;

export const sendTrial = Effect.fn("Trial.send")(function* (
  route: Route | null,
  { email, name }: Admin,
  language: Language,
  rendition: Rendition,
) {
  const { settings } = yield* Office;
  const mailer = yield* Mailer;
  const random = yield* SecureRandom.SecureRandom;
  yield* mailer.send(route, {
    ...rendition,
    id: yield* random.uuidV4(),
    references: [],
    from: { name: settings.companyName, address: null },
    to: { address: email, name },
    copies: [],
    recipient: email,
    replyTo: null,
    language,
    unsubscribe: null,
    enclosures: [],
  });
});

/** Sends a mail that says which way it came. */
export const tryWay = Effect.fn("Trial.tryWay")(function* (route: Route | null, way: string) {
  const { settings } = yield* Office;
  const { url } = yield* Site;
  const admin = yield* whoAsks;
  const { language, name, timeZone } = admin;
  const wording = wordingFor({ language, region: companyCountry(settings), timeZone }, settings);
  const { rendition } = compose(
    {
      purpose: "Customer",
      draft: wording.messages.mail.trial,
      facts: { way },
      reader: name,
      ticket: undefined,
      isAnswerable: false,
      unsubscribe: null,
    },
    wording,
    settings,
    url,
  );
  yield* sendTrial(route, admin, language, rendition);
});
