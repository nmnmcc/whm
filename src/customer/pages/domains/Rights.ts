/** What whoever looks can do with a domain as it is now, and which pages about it there are for them. */
import { Array } from "effect";

import { type CustomerNeed, mayAccess } from "#domain/Access";
import type { DomainAction } from "#domain/Activity";
import type { Money } from "#domain/Money";
import type { OwnDomainPart, OwnDomainView } from "#domain/OwnDomains";
import type { CustomerVisit } from "#domain/Site";
import type { DomainExtra } from "#domain/Vocabulary";

export const rightsOf = ({ session }: Pick<CustomerVisit, "session">, { actions }: Pick<OwnDomainView, "actions">) => ({
  may: (needed: CustomerNeed) => session !== null && mayAccess(session, needed),
  can: (action: DomainAction) => Array.contains(actions, action),
});
export type DomainRights = ReturnType<typeof rightsOf>;

/** Whether an extra only has a switch. Where one costs something, it stands in the table with the prices of all of them. */
export const isSwitched = ({ extra, yearly }: { readonly extra: DomainExtra; readonly yearly: Money }): boolean =>
  extra === "idProtection" && yearly.amount === 0;

/** The pages beside the first one that have something to do. */
export const partsOf = (
  { can }: Pick<DomainRights, "can">,
  { extras, handover }: Pick<OwnDomainView, "extras" | "handover">,
): ReadonlyArray<OwnDomainPart> => {
  const there: Readonly<Record<OwnDomainPart, boolean>> = {
    dns: can("records") || can("nameservers"),
    forwarding: can("forwards") || can("records"),
    contacts: can("contacts"),
    security: can("lock") || can("sign") || Array.some(extras, ({ extra }) => extra === "idProtection"),
    transfer: can("authCode") || can("release") || can("removal") || handover !== null,
  };
  return Array.filter(["dns", "forwarding", "contacts", "security", "transfer"] as const, (part) => there[part]);
};
