/** What is set up besides the rules of the operator, counted for the first page of the settings. */
import { and, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { Array, Effect, Record, Struct } from "effect";

import { Language } from "#domain/Language";
import { grants } from "#domain/Permission";
import type { SetupState } from "#domain/SetupState";

import * as Captcha from "./Captcha.ts";
import * as Connections from "./Connections.ts";
import * as Currencies from "./Currencies.ts";
import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Modules from "./Modules.ts";
import * as Numbers from "./Numbers.ts";
import { Office } from "./Operation.ts";
import { Plugins } from "./plugins/Loader.ts";
import * as Settings from "./Settings.ts";
import * as SiteClosings from "./SiteClosings.ts";
import { self } from "./Staff.ts";
import * as Stores from "./stores/Stores.ts";

const { hooks, mailAccounts, mailTemplates } = tables;

/** Those of the staff and their keys, for whoever may see them. */
const staff = Effect.gen(function* () {
  const { permissions } = yield* self;
  if (!grants(permissions, "admins")) return null;
  const { read } = yield* Database;
  return yield* Effect.all({
    admins: read.$count(tables.admins, eq(tables.admins.disabled, false)),
    roles: read.$count(tables.roles),
    keys: read.$count(tables.apiKeys),
  });
});

export const view = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const plugins = yield* Plugins;
  const on = yield* Effect.filter(plugins, ({ name }) => Modules.isOn(name));
  const services = yield* read.query.identityProviders.findMany({
    where: { enabled: true },
    columns: { name: true },
    orderBy: { name: "asc" },
  });
  const applications = yield* read.query.applications.findMany({ columns: { name: true }, orderBy: { name: "asc" } });
  const isChanged = and(isNotNull(mailTemplates.message), ne(mailTemplates.drafts, sql`'{}'::jsonb`));
  return {
    ...(yield* Modules.inUse),
    ...(yield* Effect.all(
      {
        drafts: read.$count(tables.settingDrafts),
        hooks: read.$count(hooks, eq(hooks.enabled, true)),
        customFields: read.$count(tables.fields),
        taxRules: read.$count(tables.taxRules),
        projectStatuses: read.$count(tables.projectStatuses),
        taskLists: read.$count(tables.taskLists),
        affiliates: read.$count(tables.affiliates),
        projects: read.$count(
          tables.projects,
          inArray(
            tables.projects.status,
            read
              .select({ id: tables.projectStatuses.id })
              .from(tables.projectStatuses)
              .where(ne(tables.projectStatuses.meaning, "done")),
          ),
        ),
        blocks: read.$count(tables.blocks),
        departments: read.$count(tables.departments),
        ticketStatuses: read.$count(tables.ticketStatuses),
        ticketRules: read.$count(tables.ticketRules),
        mailFilters: read.$count(tables.mailFilters),
      },
      { concurrency: 3 },
    )),
    isClosed: (yield* SiteClosings.view).isClosed,
    mailboxes: yield* Effect.all({
      read: read.$count(mailAccounts, isNotNull(mailAccounts.departmentId)),
      sending: read.$count(mailAccounts, eq(mailAccounts.sends, true)),
    }),
    templates: yield* Effect.all({
      changed: read.$count(mailTemplates, isChanged),
      own: read.$count(mailTemplates, isNull(mailTemplates.message)),
    }),
    version: yield* Settings.newest,
    sendsMails: settings.sendMails,
    signIns: Array.map([...services, ...applications], Struct.get("name")),
    broken: yield* Connections.broken,
    ownWords: Array.flatMap(Language.literals, (language) => Record.keys(settings.ownWords[language] ?? {})).length,
    numbers: Array.map(yield* Numbers.list(), Struct.get("written")),
    currencies: Array.map(yield* Currencies.list, Struct.get("code")),
    captcha: (yield* Captcha.view).kind,
    plugins: { on: on.length, all: plugins.length },
    files: yield* Stores.total,
    staff: yield* staff,
  } satisfies SetupState;
}).pipe(Effect.withSpan("SetupState.view"));
