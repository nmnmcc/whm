/** The pages below the mails to customers, for whoever reads one and may open them. */
import { Effect } from "effect";

import { mayRead } from "#domain/Vocabulary";

import { Office } from "../Operation.ts";
import { contactsPage, networkPage } from "../Site.ts";

/** Where owners choose which mails of their account they get, if the operator lets them, and how the network is. */
export const usualPages = Effect.fnUntraced(function* (reader: {
  readonly isOwner: boolean;
  readonly isCustomer: boolean;
}) {
  const { settings } = yield* Office;
  const mails = { what: "mails", page: yield* contactsPage } as const;
  const network = { what: "network", page: yield* networkPage } as const;
  return [
    ...(reader.isOwner && settings.chooseMails ? [mails] : []),
    ...(mayRead(settings.networkReaders, reader.isCustomer) ? [network] : []),
  ];
});
