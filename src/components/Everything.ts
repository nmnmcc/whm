/**
 * All that the pages know from the server. One change there can show in many
 * places: a payment in the invoice, the credit, the services and the overview.
 * So each command makes all of it old, and what the page shows is asked for
 * again. Nobody has to remember what depends on what.
 *
 * A command does not do so by itself, as that would be a moment too early: what
 * it leads to is not there yet, and the page that it leaves would ask once more
 * for what may be gone, or cannot be done a second time. So it only tells that
 * something was changed, and `GoingOn` makes all of it old once nobody is on
 * the way any more.
 */
import { Effect, Number, Ref, Schema } from "effect";
import { Command, Query } from "effect/ui";

const Everything = Query.Tag("everything");
const Changed = Query.Tag("changed");

/** What the queries of the pages have in common. */
export const known = { tags: [Everything], staleTime: "10 seconds" } as const;

/** What the commands have in common. One that changes nothing, such as a preview, has `invalidates: () => []`. */
export const changing = { invalidates: () => [Changed] } as const;

/** How often something was changed since the window was opened. It is asked for again whenever a command has ended. */
export class Changes extends Query.Service<Changes>()("Changes", {
  success: Schema.Int,
  tags: [Changed],
  staleTime: "Infinity",
  server: false,
}) {
  static readonly layer = this.toLayer(
    Effect.map(Ref.make(0), (count) => () => Ref.getAndUpdate(count, Number.increment)),
  );
}

/** Makes everything old, for `GoingOn` alone. */
export class Renew extends Command.Service<Renew>()("Renew", { invalidates: () => [Everything] }) {
  static readonly layer = this.toLayer(() => Effect.void);
}
