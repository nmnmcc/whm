import { Query } from "effect/ui";

/**
 * All that the pages know from the server. One change there can show in many
 * places: a payment in the invoice, the credit, the services and the overview.
 * So each command makes all of it old, and what the page shows is asked for
 * again. Nobody has to remember what depends on what.
 */
export const Everything = Query.Tag("everything");
