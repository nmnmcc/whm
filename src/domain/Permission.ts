/**
 * What the role of an administrator grants. The first word names a part of
 * wsctl, and alone it lets its owner look at that. A name with a dot goes
 * further than the one before its dot, and includes that.
 */
import { Array, Option, Schema, String } from "effect";

import { ReportName } from "./Reports.ts";

export const Permission = Schema.Literals([
  /** Everything there is, now and in the future. */
  "all",
  "customers",
  "customers.change",
  "customers.delete",
  "customers.close",
  /** Who can sign in and as whom: addresses, second steps, the owners of accounts. */
  "customers.access",
  /** To be in the account of a customer, and do there what its owner can. */
  "customers.act",
  "orders",
  "orders.change",
  "orders.delete",
  "billing",
  "billing.change",
  "billing.delete",
  "billing.refunds",
  "billing.disputes",
  /** To give evidence for a dispute. */
  "billing.disputes.answer",
  /** To give up a dispute, so that the payer keeps the money. */
  "billing.disputes.close",
  /** To see what payment providers hold. */
  "billing.balances",
  "services",
  "services.change",
  /** To see and set the passwords of services and the transfer codes of domains, and to get into panels without any. */
  "services.passwords",
  /** To have a panel or a registrar do something. */
  "services.commands",
  "support",
  "support.change",
  "support.delete",
  /** To look at the projects that one is given, has a task of, or watches. */
  "projects",
  /** To work on them: tasks, time, messages and files. */
  "projects.change",
  "projects.delete",
  /** To look at every project, and with `projects.change` to work on it. */
  "projects.all",
  "projects.create",
  /** To change what a project is and whose, what it is linked to, and the time of others. */
  "projects.edit",
  /** To have time that was worked invoiced. */
  "projects.bill",
  "catalog",
  "catalog.change",
  "catalog.delete",
  "content",
  "content.change",
  "content.delete",
  /** One for each report, as some have figures that not everyone shall know. */
  ...Array.map(ReportName.literals, (name) => `reports.${name}` as const),
  "settings",
  "settings.change",
  "settings.delete",
  /** To get into the panels of servers as the user that wsctl has there, which can do anything to every account. */
  "settings.panels",
  "admins",
  "admins.change",
  "admins.delete",
  "logs",
]);
export type Permission = typeof Permission.Type;

/** The parts of wsctl that permissions are about, in the order in which whoever grants them finds them. */
export const PermissionArea = Schema.Literals([
  "customers",
  "orders",
  "billing",
  "services",
  "support",
  "projects",
  "catalog",
  "content",
  "reports",
  "settings",
  "admins",
  "logs",
]);
export type PermissionArea = typeof PermissionArea.Type;

/** What something may need. Who may see any report gets to the list of them. */
export const Need = Schema.Union([Permission, Schema.Literal("reports")]);
export type Need = typeof Need.Type;

/** Whether one of these names is the one that is needed, or goes further. */
export const includes = (permissions: ReadonlyArray<string>, needed: string): boolean =>
  Array.some(permissions, (each) => each === needed || String.startsWith(`${needed}.`)(each));

/** Whether someone with these permissions may do what needs `needed`. */
export const grants = (permissions: ReadonlyArray<Permission>, needed: Need): boolean =>
  Array.contains(permissions, "all") || includes(permissions, needed);

/** What someone with these permissions still needs of all this. */
export const lacking = (permissions: ReadonlyArray<Permission>, needs: ReadonlyArray<Need>): ReadonlyArray<Need> =>
  Array.filter(needs, (needed) => !grants(permissions, needed));

/** Whether someone with these permissions may do all that others with `theirs` may. */
export const covers = (permissions: ReadonlyArray<Permission>, theirs: ReadonlyArray<Permission>): boolean =>
  Array.every(theirs, (each) => grants(permissions, each));

/**
 * Those with which somebody looks and does no more. A name with a dot mostly goes further, so one that does not has to
 * be named here. Until then nobody takes it for harmless.
 */
export const looking: ReadonlyArray<Permission> = Array.filter(
  Permission.literals,
  (each) =>
    each !== "all" &&
    (!String.includes(".")(each) ||
      String.startsWith("reports.")(each) ||
      Array.contains(["billing.balances", "billing.disputes", "projects.all"], each)),
);

/** Whether someone with these permissions may look and do no more. */
export const onlyLooks = (permissions: ReadonlyArray<Permission>): boolean =>
  Array.every(permissions, (each) => Array.contains(looking, each));

/**
 * The same with some more of them, and with what those include, or without some of them and what goes further. So nobody
 * is left who may change what they may not see.
 */
export const turned = (
  permissions: ReadonlyArray<Permission>,
  some: ReadonlyArray<Permission>,
  isOn: boolean,
): ReadonlyArray<Permission> =>
  Array.filter(Permission.literals, (each) =>
    isOn
      ? Array.contains(permissions, each) || includes(some, each)
      : Array.contains(permissions, each) && !Array.some(some, (one) => includes([each], one)),
  );

/** What both of them grant. */
export const common = (some: ReadonlyArray<Permission>, others: ReadonlyArray<Permission>): ReadonlyArray<Permission> =>
  Array.contains(some, "all")
    ? others
    : Array.filter(Permission.literals, (each) => grants(some, each) && grants(others, each));

/**
 * What a call of the API needs that belongs to a part of wsctl. To look at
 * something is what the part itself allows. To delete something is its
 * `delete`, and everything else its `change`, if there are any, so that nobody
 * has to think of it for each call.
 */
export const neededTo = <P extends string>(all: ReadonlyArray<P>, method: string, area: P): P => {
  const verbs = method === "GET" ? [] : method === "DELETE" ? ["delete", "change"] : ["change"];
  return Option.getOrElse(
    Array.findFirst(verbs, (verb) => Array.findFirst(all, (each) => each === `${area}.${verb}`)),
    () => area,
  );
};
