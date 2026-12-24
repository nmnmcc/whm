/** The packages that servers have for a product: a choice among them, what the chosen one holds, and where it is. */
import { Array, Option, Order, Predicate, Struct } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Part } from "#components/Record";
import { Facts, Status } from "#components/Show";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import { PanelName, type PanelView } from "#domain/Modules";
import { leastOf, Measure, type PackageServer } from "#domain/Packages";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { limitText } from "#localization/Measures";

import { commands, queries } from "../../Client.ts";
import type { Inputs } from "../../ModuleFields.ts";
import { StaffRoute } from "../../routes.ts";
import type { Values } from "./Drafts.ts";

export class ListPackageServers extends UiHttpApi.QueryService<ListPackageServers>()("staff/ListPackageServers", {
  ...queries,
  group: "packages",
  endpoint: "packageServers",
}) {}
export class ReadPackages extends UiHttpApi.CommandService<ReadPackages>()("staff/ReadPackages", {
  ...commands,
  group: "packages",
  endpoint: "readPackages",
}) {}

const ReadAgain = Action.make("ReadPackages", PanelName, {
  command: ReadPackages,
  args: (panel) => ({ payload: { panel } }),
  needs: "catalog.change",
});

/** The account of its own that a service gets: at which panel, with which settings, in which group of servers. */
type Account = Extract<Values["delivery"], { readonly _tag: "Account" }>;

type Servers = ReadonlyArray<PackageServer>;

/** The names of all packages that some servers have. */
const namesOn = (servers: Servers): ReadonlyArray<string> =>
  Array.sort(
    Array.dedupe(Array.flatMap(servers, ({ packages }) => Array.map(packages, Struct.get("name")))),
    Order.String,
  );

/** The servers on which an account can be set up. */
export const serversOf = (servers: Servers, { plan, serverGroup }: Pick<Account, "plan" | "serverGroup">): Servers =>
  Array.filter(
    servers,
    ({ groupName, module }) => module === plan.name && (serverGroup === "" || groupName === serverGroup),
  );

/** The groups of the servers of a panel. */
export const groupsOf = (servers: Servers, panel: PanelName): ReadonlyArray<string> =>
  Array.sort(
    Array.dedupe(
      Array.flatMap(servers, ({ groupName, module }) => (module === panel && groupName !== "" ? [groupName] : [])),
    ),
    Order.String,
  );

/** The package that an account gets, or an empty text if none is chosen yet. */
const packageIn = ({ plan: setting }: Pick<PanelView, "plan">, { settings }: Account["plan"]): string => {
  const told = setting === null ? undefined : settings[setting];
  return Predicate.isString(told) ? told : "";
};

/** The settings of an account, with a choice in place of the name of its package once the servers told which there are. */
export const choosingPackage = (
  inputs: Inputs,
  panel: Pick<PanelView, "plan">,
  plan: Account["plan"],
  servers: Servers,
): Inputs => {
  const names = namesOn(servers);
  const chosen = packageIn(panel, plan);
  // One that no server has any more stays what it is until someone chooses another.
  const choices = chosen === "" || Array.contains(names, chosen) ? names : [chosen, ...names];
  return names.length === 0
    ? inputs
    : Array.map(inputs, (one) =>
        one.name === panel.plan ? { ...one, input: { _tag: "Choice", choices }, hint: undefined } : one,
      );
};

/** What the package of an account holds, and the servers that can have it. */
export const Placement = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  panel: PanelView,
  account: Account,
  all: Servers,
  visit: { readonly sees: (tag: "Server") => boolean },
) => {
  const { catalog, setup, titles } = texts;
  const own = catalog.packages;
  const { number } = words.format;
  const servers = serversOf(all, account);
  const name = packageIn(panel, account.plan);
  /** What the package holds at a server, if that one has it. */
  const limitsAt = ({ packages }: PackageServer) =>
    Option.map(
      Array.findFirst(packages, (one) => one.name === name),
      Struct.get("limits"),
    );
  const found = Array.getSomes(Array.map(servers, limitsAt));

  const contents = () => {
    if (name === "") return h.p.class("faint").children(own.unchosen);
    if (!Array.isReadonlyArrayNonEmpty(found)) {
      return namesOn(servers).length === 0
        ? h.p.class("faint").children(own.unread)
        : h.p.children(Status(h, "bad", own.nowhere));
    }
    const limits = leastOf(found);
    const known = Array.filter(Measure.literals, (measure) => limits[measure] !== undefined);
    return known.length === 0
      ? h.p.class("faint").children(own.silent)
      : Facts(
          h,
          Array.map(known, (measure) => [
            words.messages.vocabulary.metric[measure],
            limitText(words, measure, limits[measure] ?? null),
          ]),
        );
  };

  return [
    panel.tellsPackages &&
      Part(
        h,
        {
          title: name === "" ? own.package : own.called(name),
          more:
            servers.length > 0 &&
            ReadAgain(h, { props: { subject: panel.name, label: own.again, look: "text", success: own.read } }),
        },
        contents(),
      ),
    Part(
      h,
      { title: titles.Servers },
      Table(h, words, {
        rows: servers,
        key: Struct.get("id"),
        empty: { text: setup.servers.empty, add: null },
        columns: [
          {
            name: catalog.name,
            cell: (server) =>
              h.div.children(
                visit.sees("Server")
                  ? h.a.attr("href", StaffRoute.Server.href({ params: { id: server.id } })).children(server.name)
                  : server.name,
                name !== "" &&
                  server.packages.length > 0 &&
                  Option.isNone(limitsAt(server)) &&
                  h.div.children(Status(h, "bad", own.missing)),
              ),
          },
          {
            name: titles.Services,
            isNumber: true,
            cell: ({ accounts, maxAccounts }) =>
              maxAccounts === null ? number(accounts) : setup.servers.ofAll(number(accounts), number(maxAccounts)),
          },
        ],
      }),
    ),
  ] as const;
};
