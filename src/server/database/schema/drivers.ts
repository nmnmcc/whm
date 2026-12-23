/**
 * The drivers that the plugins of the installation bring, as far as records
 * name them. `wsctl migrate` has these tables say what is installed, and
 * wsctl starts only while they do. Every record that wsctl acts upon refers to
 * them, so the database holds no driver that is not there. And as nothing goes
 * with a driver by itself, none can go before somebody has decided what becomes of
 * all that names it. What is only history, such as the log of calls and the
 * transactions, keeps the bare name.
 */
import { snakeCase, text } from "drizzle-orm/pg-core";

import type { ModuleName } from "#domain/Modules";

const drivers = <Kind extends string>(kind: Kind) =>
  snakeCase.table(kind, {
    name: text().$type<ModuleName>().primaryKey(),
    /** The plugin that brings it. */
    plugin: text().$type<ModuleName>().notNull(),
  });

export const panels = drivers("panels");
export const registrars = drivers("registrars");
export const gateways = drivers("gateways");
export const accessPoints = drivers("access_points");
