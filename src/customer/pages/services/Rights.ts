/** What whoever looks can do with a service as it is now, and which pages about it there are for them. */
import { Array } from "effect";

import { type CustomerNeed, mayAccess } from "#domain/Access";
import type { OwnServiceView, ServicePart } from "#domain/Services";
import type { CustomerVisit } from "#domain/Site";
import { isLiveService, isRunningService } from "#domain/Vocabulary";

export const rightsOf = (
  { session, site }: Pick<CustomerVisit, "session" | "site">,
  { abilities, cancellation, id, look, productId, status }: OwnServiceView,
) => {
  const may = (needed: CustomerNeed) => session !== null && mayAccess(session, needed);
  const isOpen = isRunningService(status) && cancellation === null;
  const opens = may("services.access");
  const isStaff = session?.as._tag === "Staff";
  /** Staff who act for the customer can end a service also where customers cannot. */
  const ends = isLiveService(status) && may("services.change") && (site.cancellation || isStaff);
  return {
    may,
    ends,
    /** What staff have decided, its customer cannot take back. */
    keeps: ends && cancellation !== null && (cancellation.isOwn || isStaff),
    renews: isOpen && status === "active" && may("orders") && site.renewAhead,
    changesPlan: isOpen && status === "active" && productId !== null && may("services.change"),
    /** Whether something can be ordered for it as it is now. */
    adds: isOpen && productId !== null && may("orders"),
    signsIn: opens && abilities.login,
    seesMailboxes: opens && abilities.listsMailboxes,
    makesMailboxes: opens && abilities.mailboxes,
    shortcuts: opens ? abilities.shortcuts : [],
    password: opens ? abilities.password : null,
    actions: may("services.change") ? abilities.actions : [],
    /** Only the domains of services that run are looked at. */
    isLooked: status === "active" && site.looksAtDomains,
    isAstray:
      status === "active" &&
      site.looksAtDomains &&
      look !== null &&
      look.serviceId === id &&
      (look.leading === "elsewhere" || look.leading === "nowhere"),
  };
};
export type ServiceRights = ReturnType<typeof rightsOf>;

/** The pages beside the first one that have something to show. */
export const partsOf = (
  { changesPlan, ends, makesMailboxes, seesMailboxes }: ServiceRights,
  { abilities, cancellation, isMetered, server, space, status }: OwnServiceView,
): ReadonlyArray<ServicePart> => {
  const isLive = isLiveService(status);
  const there: Readonly<Record<ServicePart, boolean>> = {
    mail: seesMailboxes || makesMailboxes,
    usage: abilities.usage || space !== null || isMetered,
    access: isLive && server !== null,
    plan: changesPlan,
    cancel: ends && cancellation === null,
  };
  return Array.filter(["mail", "usage", "access", "plan", "cancel"] as const, (part) => there[part]);
};
