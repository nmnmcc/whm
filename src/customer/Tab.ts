/**
 * Keeps a tab in the account that it shows. Who gets into several may choose another one in the next tab, which must not
 * change what this page reads, and least of all what it changes.
 */
import { Effect, type Option, Schema } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";

import { accountHeader, accountInAddress } from "#domain/api/Access";
import { CustomerId } from "#domain/Ids";
import type { CustomerVisit } from "#domain/Site";

const origin = "https://here.invalid";

/** The address of a page as it opens in an account, or in the one that was chosen last. */
export const opening = (address: string, id: CustomerId | null): string => {
  const { hash, pathname, searchParams } = new URL(address, origin);
  if (id === null) searchParams.delete(accountInAddress);
  else searchParams.set(accountInAddress, id);
  return `${pathname}${searchParams.size === 0 ? "" : `?${searchParams}`}${hash}`;
};

/** The account in which the address of a page opens it, if it says so. */
export const openedIn = (address: string): Option.Option<CustomerId> =>
  Schema.decodeUnknownOption(CustomerId)(new URL(address, origin).searchParams.get(accountInAddress));

/** Has a client say with every call which account the page shows. */
export const saying = ({ session }: CustomerVisit) =>
  session === null
    ? (client: HttpClient.HttpClient) => client
    : HttpClient.mapRequest(HttpClientRequest.setHeader(accountHeader, session.id));

/**
 * Has every address say it that the page goes to, as the page may be loaded again, kept or sent to somebody. For whoever
 * gets into one account only it would say nothing.
 */
export const keeping = ({ person, session }: CustomerVisit) =>
  Effect.sync(() => {
    const shown = session !== null && person !== null && person.accounts > 1 ? session.id : null;
    const { history, location } = window;
    for (const write of ["pushState", "replaceState"] as const) {
      const own = history[write].bind(history);
      history[write] = (state, unused, address) => own(state, unused, opening(`${address ?? location.href}`, shown));
    }
    history.replaceState(history.state, "");
  });
