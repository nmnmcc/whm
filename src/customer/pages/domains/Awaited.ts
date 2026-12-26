/** Forwards that wait for their readers, beside those that go on already, at a domain as at a website. */
import { Array, Option, Record, Schema } from "effect";
import type { Html } from "effect/ui/html";

import { Effects } from "#components/Effects";
import { Breaking, Status } from "#components/Show";
import type { Wording } from "#components/Words";
import { type AwaitedForward, type Familiar, isFamiliar, type Passage } from "#domain/ForwardConsents";
import { Email } from "#domain/Text";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

/** All forwards of one address. */
export interface Forwarded {
  readonly mailbox: string;
  readonly targets: ReadonlyArray<Passage | AwaitedForward>;
}

/** The forwards by the address whose mail they are for. */
export const byAddress = (
  forwards: ReadonlyArray<Passage>,
  awaited: ReadonlyArray<AwaitedForward>,
): ReadonlyArray<Forwarded> =>
  Array.map(
    Record.toEntries(Array.groupBy([...forwards, ...awaited], ({ mailbox }) => mailbox)),
    ([mailbox, targets]) => ({ mailbox, targets }),
  );

/** Where the mail of an address goes, below each other. */
export const Targets = <M>(h: Html.H<M>, { targets }: Forwarded) =>
  h.div.children(...Array.map(targets, ({ target }) => h.div.key(target).children(Breaking(h, target))));

/** Whether it goes there already, beside each. */
export const States = <M>(h: Html.H<M>, { format, messages: { registry } }: Wording, { targets }: Forwarded) =>
  h.div.children(
    ...Array.map(targets, (one) =>
      h.div
        .key(one.target)
        .children(
          "until" in one
            ? Status(h, "warn", registry.forwards.waits(format.instant(one.until)))
            : Status(h, "good", registry.forwards.active),
        ),
    ),
  );

const read = Schema.decodeOption(Email);

interface Asked {
  readonly familiar: Familiar | null;
  /** What goes on or waits already. */
  readonly replaced: ReadonlyArray<Passage>;
  /** What was entered, whether or not it is an address yet. */
  readonly targets: ReadonlyArray<string>;
}

/** Who is asked by mail before anything goes to them. */
export const Asking = <M>(
  h: Html.H<M>,
  words: Wording,
  { domains: { forwarding } }: CustomerTexts,
  { familiar, replaced, targets }: Asked,
) => {
  const asked = Array.filter(
    Array.flatMap(targets, (typed) => Option.toArray(read(typed))),
    (target) =>
      familiar !== null && !isFamiliar(familiar, target) && !Array.some(replaced, (one) => one.target === target),
  );
  return (
    Array.isReadonlyArrayNonEmpty(asked) &&
    Effects(
      h,
      words,
      Array.map(asked, (target) => ({ icon: "mail" as const, name: forwarding.asks, end: target })),
    )
  );
};
