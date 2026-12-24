/** The texts of the pages for staff. The other languages have the same ones. */
import { report } from "../report.ts";
import { modules, settings } from "../settings.ts";
import { templates } from "../templates.ts";
import { billing } from "./billing.ts";
import { campaigns } from "./campaigns.ts";
import { catalog } from "./catalog.ts";
import { comparison } from "./comparison.ts";
import { connections } from "./connections.ts";
import { content } from "./content.ts";
import { customers } from "./customers.ts";
import { entrance } from "./entrance.ts";
import { frame } from "./frame.ts";
import { health } from "./health.ts";
import { hooks } from "./hooks.ts";
import { imports } from "./imports.ts";
import { logs } from "./logs.ts";
import { overview } from "./overview.ts";
import { permissions } from "./permissions.ts";
import { planning } from "./planning.ts";
import { profile } from "./profile.ts";
import { projects } from "./projects.ts";
import { reports } from "./reports.ts";
import { sales } from "./sales.ts";
import { search } from "./search.ts";
import { setup } from "./setup.ts";
import { support } from "./support.ts";
import { titles } from "./titles.ts";
import { views } from "./views.ts";

export { shared } from "../shared.ts";

export const texts = {
  modules,
  report,
  settings,
  templates,
  frame,
  billing,
  catalog,
  comparison,
  connections,
  content,
  customers,
  entrance,
  logs,
  overview,
  permissions,
  profile,
  projects,
  reports,
  sales,
  setup,
  support,
  titles,
  hooks,
  imports,
  planning,
  health,
  campaigns,
  search,
  views,
};
export type StaffTexts = typeof texts;
