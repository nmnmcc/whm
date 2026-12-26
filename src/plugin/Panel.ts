/**
 * Panels and hypervisors, at which wsctl sets up the accounts of services. A
 * panel is made with `make`: what a product tells it, what can be known of it
 * before it is asked anything, and a driver, which does what wsctl asks.
 *
 * A call may be repeated, as an answer can get lost, so what is done already
 * is reported as done. `endpoint` gives the client for a server, `once` looks
 * after a refusal whether something was done before, `limitsOf` reads what
 * customers chose besides their plan, and `personFor` finds whose an account
 * is without giving anybody the accounts of somebody else.
 *
 * A server that staff have set up is reached wherever it is, also in the
 * network of the operator, but only by the calls about it.
 *
 * @since 0.1.0
 */
import { Array, Effect, Function, Option, Schema } from "effect";

import type { Language } from "#domain/Language";
import type { addonPrefix, Limit, MachineAction, Shortcut } from "#domain/Modules";
import { discreet, settingsIn, surrounded } from "#server/modules/Discretion";
import { Visited } from "#server/modules/Http";
import type { ModuleError } from "#server/modules/ModuleError";
import type { Account, Panel, PanelDriver, Reached, Server } from "#server/modules/Panel";

import type { PanelKind, Services, Settings, Way } from "./Kinds.ts";

export type { MachineAddress, MachineState } from "#domain/Machines";
export { addonPrefix, type Limit, limits, type MachineAction, type Shortcut } from "#domain/Modules";
export type { PanelPackage as Package } from "#domain/Packages";
export type { Usage } from "#domain/Services";
export type { BackupPart, BackupTime, SiteBackup } from "#domain/SiteBackups";
export {
  type Mailbox,
  type MailboxEdit,
  type NewMailbox,
  SiteForward,
  type SiteForwardsChange,
  Unmatched,
} from "#domain/SiteMail";
export type {
  Account,
  Created,
  Held,
  Link,
  LinkKind,
  Listed,
  Owner,
  Panel,
  PanelBackups,
  PanelDriver,
  PanelMail,
  Reached,
  RestoreState,
  Server,
} from "#server/modules/Panel";
export { endpoint } from "#server/modules/panels/Endpoint";
export { type Limits, limitsOf } from "#server/modules/panels/Limits";
export { once } from "#server/modules/panels/Once";
export { notTheirs, personAt, personFor } from "#server/modules/panels/Person";
export { dayIn, emailIn, hostIn } from "#server/modules/panels/Reading";

/**
 * What a panel does for the accounts of one product. It does each of the
 * actions that it is made with, and either takes a password from outside or
 * chooses one itself, never both.
 *
 * @since 0.1.0
 */
export type Opened<Action extends MachineAction> = Omit<Panel, "act" | "newPassword" | "setPassword"> &
  ([Action] extends [never]
    ? { readonly act?: never }
    : { readonly act: { readonly [A in Action]: (account: Account) => Effect.Effect<void, ModuleError> } }) &
  (
    | (Pick<Panel, "setPassword"> & { readonly newPassword?: never })
    | (Required<Pick<Panel, "newPassword">> & { readonly setPassword?: never })
  );

/**
 * How a panel is reached. One that can list the accounts of a server has
 * `accounts`, with which staff compare it with the services. One whose operator
 * sets up packages has `packages`, of which staff make products. One that can
 * sign staff in has `signIn`.
 *
 * @since 0.1.0
 */
export interface Driver<S extends Settings, Action extends MachineAction> extends Omit<PanelDriver<Reached>, "open"> {
  readonly open: (server: Reached, settings: S["Type"]) => Opened<Action>;
}

/** Lets a call about a server go to it, wherever it is. */
const visiting = ({ hostname }: Server) => Effect.provideService(Visited, hostname);

/**
 * Makes a panel.
 *
 * @since 0.1.0
 */
export const make = <
  S extends Settings,
  const Access extends ReadonlyArray<Way>,
  const Action extends MachineAction = never,
>({
  actions = [],
  driver,
  hasOwnAddress = () => Array.isReadonlyArrayNonEmpty(actions),
  languages = [],
  oneUser = false,
  plan,
  reservedPrefixes = [],
  settings,
  shortcuts = [],
  systems = [],
  takesKey = Function.constFalse,
  ...nature
}: {
  /** What a product tells the panel about the accounts of its services. It is no place for secrets. */
  readonly settings: S;
  /** With what the panel lets wsctl in: the name and secret of a `user`, a `key` that belongs to nobody, or either. */
  readonly access: Access;
  /** The port on which the panel answers unless staff name another. */
  readonly port: number;
  /** The longest name of an account. */
  readonly usernameLength: number;
  /** Beginnings of names that the panel keeps to itself. */
  readonly reservedPrefixes?: ReadonlyArray<string>;
  /**
   * Whether a customer is one user there, who gets into all that is theirs. Services of such a panel cannot be given to
   * another customer, and a contact who gets to one website only is not signed in to it, nor chooses its password.
   * A driver that takes somebody again whom it knows, with `personFor`, is of such a panel.
   */
  readonly oneUser?: boolean;
  /**
   * Whether an account of a product with these settings gets an IP address of its own, as machines do unless this says
   * otherwise. Whoever orders another one is told the address of its server, for the domain that they have elsewhere.
   */
  readonly hasOwnAddress?: (settings: S["Type"]) => boolean;
  /**
   * Whether a machine of a product with these settings can be made with an SSH key, which `create` finds in
   * `account.sshKey`. Whoever orders one is only asked for a key where it can.
   */
  readonly takesKey?: (settings: S["Type"]) => boolean;
  /**
   * The settings that say which operating system a machine gets. If a product has an option for one of them, its
   * customer chooses anew when the machine is reinstalled.
   */
  readonly systems?: ReadonlyArray<keyof S["fields"] & string>;
  /** The setting that names the plan of an account, if the operator sets up plans at the panel. */
  readonly plan?: keyof S["fields"] & string;
  /**
   * The languages that an account can have at the panel, if accounts have one there. Staff choose among them, and `create`
   * finds what was chosen in `account.owner.language`. Without a choice that is the language of the customer, which can
   * also be one that the panel does not have.
   */
  readonly languages?: ReadonlyArray<Language>;
  /**
   * What options of a product may set, with which customers choose for
   * themselves: settings, which they override, limits, and with `addonPrefix`
   * the add-on plans of the panel.
   */
  readonly options: ReadonlyArray<(keyof S["fields"] & string) | Limit | typeof addonPrefix>;
  /** What can be done to a machine besides making, changing and ending it. */
  readonly actions?: ReadonlyArray<Action>;
  /** The parts of the panel that `login` can sign a customer in to directly. */
  readonly shortcuts?: ReadonlyArray<Shortcut>;
  readonly driver: Effect.Effect<Driver<S, NoInfer<Action>>, never, Services>;
}): PanelKind<S, Access[number]> => {
  const reached = (server: Server): Reached => ({ ...server, port: server.port ?? nature.port });
  const isSo = (rule: (told: S["Type"]) => boolean) => (stored: Schema.Json) =>
    Option.exists(Schema.decodeOption(Schema.toCodecJson(settings))(stored), rule);
  return {
    ...nature,
    actions,
    languages,
    oneUser,
    plan: plan ?? null,
    reservedPrefixes,
    settings,
    shortcuts,
    systems,
    hasOwnAddress: isSo(hasOwnAddress),
    takesKey: isSo(takesKey),
    driver: Effect.map(driver, ({ accounts, nameservers, open, packages, signIn, test }) =>
      discreet<PanelDriver>({
        test: (server) => visiting(server)(test(reached(server))),
        ...(accounts !== undefined && { accounts: (server) => visiting(server)(accounts(reached(server))) }),
        ...(nameservers !== undefined && { nameservers: (server) => visiting(server)(nameservers(reached(server))) }),
        ...(packages !== undefined && { packages: (server) => visiting(server)(packages(reached(server))) }),
        ...(signIn !== undefined && {
          signIn: (server, address) => visiting(server)(signIn(reached(server), address)),
        }),
        open: (server, stored) =>
          Effect.map(settingsIn(settings, stored), (told) =>
            discreet<Panel>(surrounded(open(reached(server), told), visiting(server)), [server, told]),
          ),
      }),
    ),
  };
};
