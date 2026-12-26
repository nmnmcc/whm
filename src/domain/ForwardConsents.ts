/**
 * Mail of a customer goes to somebody else only once whoever reads there has agreed. Otherwise a stranger could be buried
 * under it, and would not even know from where it comes.
 */
import { Array, Schema } from "effect";

import { Email, HostName, mailDomainOf } from "./Text.ts";

/** For how many days somebody can agree. */
export const askedFor = 7;

/** So many addresses can be asked at once. It is a courtesy, and no way to write to many. */
export const mostAsked = 20;

/** The mail to one address of a domain or a website, and where it goes. */
export interface Passage {
  readonly mailbox: string;
  readonly target: Email;
}

/** To whom mail goes without a question. */
export const Familiar = Schema.Struct({
  /** The domains of the account, as far as it is certain that they are the customer's. */
  domains: Schema.Array(HostName),
  /** The confirmed address of whoever looks, and those whose readers have agreed. */
  addresses: Schema.Array(Email),
});
export type Familiar = typeof Familiar.Type;

export const isFamiliar = ({ addresses, domains }: Familiar, target: Email): boolean =>
  Array.contains(addresses, target) || Array.some(domains, (domain) => domain === mailDomainOf(target));

/** A forward that begins once its reader has agreed. */
export const AwaitedForward = Schema.Struct({
  mailbox: Schema.String,
  target: Email,
  /** Until when they can do that. */
  until: Schema.DateTimeUtc,
});
export type AwaitedForward = typeof AwaitedForward.Type;

/** What stands beside the forwards of a domain or a website. */
export const awaiting = {
  awaited: Schema.Array(AwaitedForward),
  /** Nothing if nobody is asked, as is so for what staff enter. */
  familiar: Schema.NullOr(Familiar),
};

/** What somebody reads who is asked, and what they have said. */
export const ForwardRequest = Schema.Struct({
  /** The name of the account that wants it. */
  customer: Schema.String,
  /** The address that would get the mail. */
  reader: Email,
  /** The addresses from which it would come. */
  addresses: Schema.Array(Schema.String),
  until: Schema.DateTimeUtc,
});
export type ForwardRequest = typeof ForwardRequest.Type;

export const ForwardAnswer = Schema.Struct({ agrees: Schema.Boolean });
export type ForwardAnswer = typeof ForwardAnswer.Type;

const isSame = (one: Passage) => (other: Passage) => one.mailbox === other.mailbox && one.target === other.target;

/** Whether one is among others, whatever else is known of these. */
export const isAmong = (all: ReadonlyArray<Passage>, one: Passage): boolean => Array.some(all, isSame(one));

/** What is there now: what goes on already, and what waits. */
export interface Passages<F extends Passage> {
  readonly now: ReadonlyArray<F>;
  readonly awaited: ReadonlyArray<Passage>;
}

interface Change<F extends Passage> {
  readonly removed: ReadonlyArray<F>;
  readonly added: ReadonlyArray<F>;
}

/** What becomes of a change: what is done at once, for whom others are asked, and what waits no more. */
export interface Parted<F extends Passage> {
  readonly ready: Change<F>;
  readonly asked: ReadonlyArray<F>;
  readonly dropped: ReadonlyArray<Passage>;
}

/**
 * Parts a change into what can be done at once and what needs the word of somebody else. Whoever gets mail from there
 * already is not asked again, and neither is anybody if it is not known who would have to be.
 */
export const parting = <F extends Passage>(
  { awaited, now }: Passages<F>,
  { added, removed }: Change<F>,
  familiar: Familiar | null,
): Parted<F> => {
  const isFree = ({ target }: Passage) =>
    familiar === null || isFamiliar(familiar, target) || Array.some(now, (one) => one.target === target);
  const free = Array.filter(added, isFree);
  return {
    ready: {
      added: Array.filter(free, (one) => !isAmong(now, one)),
      removed: Array.filter(removed, (one) => isAmong(now, one) && !isAmong(added, one)),
    },
    asked: Array.filter(added, (one) => !isFree(one) && !isAmong(awaited, one)),
    dropped: Array.filter(awaited, (one) => isAmong(free, one) || (isAmong(removed, one) && !isAmong(added, one))),
  };
};
