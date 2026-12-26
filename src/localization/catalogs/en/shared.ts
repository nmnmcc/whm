/** What the pages for customers and those for staff have in common. */
import type { SharedMessages } from "../../Messages.ts";
import { common } from "./common.ts";
import { document } from "./document.ts";
import { entrance } from "./entrance.ts";
import { metering } from "./metering.ts";
import { activity, credit, device, invoice, objection, suspension } from "./records.ts";
import { registry } from "./registry.ts";
import { denial, rule } from "./rules.ts";
import { statement } from "./statement.ts";
import { vocabulary } from "./vocabulary.ts";

export const shared: SharedMessages = {
  activity,
  others: {
    title: "Other services",
    provider: "Provider",
    data: "Data",
    learnt: {
      visits: "Cookies and pages visited",
      orders: "Paid orders, without a name",
      person: "Name and e-mail address",
    },
    allow: "Allow",
    decline: "Decline",
  },
  siteClosing: {
    title: "Maintenance",
    start: "Start",
    end: "End",
    planned: (when) => `Maintenance: ${when}`,
    from: (moment) => `Maintenance from ${moment}`,
  },
  common,
  credit,
  denial,
  device,
  document,
  entrance,
  invoice,
  machine: {
    title: "Machine",
    reinstallQuestion: (name) => `Reinstall ${name}`,
    reinstallConsequence: "All data on its disks is deleted; the address stays",
    sshKey: "SSH key",
  },
  metering,
  network: {
    availability: "Availability over 90 days",
    fine: "No outage",
    on: (state, days) => `${state}: ${days}`,
  },
  objection,
  registry,
  rights: {
    role: "Role",
    permissions: "Permissions",
    scope: "Scope",
    whole: "All",
    until: "Access until",
    untilDay: (day) => `until ${day}`,
    needsSecondStep: "Two-step sign-in required",
    twoStep: "Two-step sign-in",
    on: "On",
    off: "Off",
    owner: "Owner",
    inArea: (area, permissions) => `${area}: ${permissions}`,
  },
  rule,
  statement,
  suspension,
  vocabulary,
};
