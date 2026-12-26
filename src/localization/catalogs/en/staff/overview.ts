import { type Count, pluralOf } from "../../../Plural.ts";

const plural = pluralOf("en");

/** What waits for the staff, and how the business goes. */
export const overview = {
  quiet: "Nothing waiting",
  queue: {
    kind: "Type",
    subject: "Item",
    since: "Waiting since",
    search: "Number, customer or domain",
    /** Until when it has to be done. What is late already belongs to each. */
    today: "By today",
    week: "Within 7 days",
    everyone: "Everyone",
    customers: (count: Count) => plural(count, { one: `${count.text} customer`, other: `${count.text} customers` }),
    byCustomer: "Overdue invoices by customer",
    byOrder: "Check orders one by one",
    permissions: "Permission requests",
    assign: "Assign",
    plan: "Change due date",
    planHint: "Without a date: own due date of each",
    finish: "Mark as done",
    finished: "Done",
    /** How somebody goes through what waits, and the way back to all of it where there is only room for one entry. */
    look: { label: "View", list: "List", beside: "List with preview" },
    open: "Open",
    back: "All waiting",
    /** Said of an entry that somebody else is done with. */
    gone: "Not waiting any more",
    action: "Action",
    time: "Time",
  },
  notices: {
    title: "Notifications",
    none: "No notifications",
    mentions: "Mentions",
    watched: "Watched",
    system: "System",
    unread: "Unread",
    /** A ticket or an invoice, by its number. */
    numbered: (kind: string, number: string) => `${kind} ${number}`,
    /** What somebody wrote or did. */
    said: (who: string, what: string) => `${who}: ${what}`,
    dailyWork: (day: string) => `Daily work, ${day}`,
    settings: "Notification settings",
    watch: "Watch",
    unwatch: "Stop watching",
  },
  /** Who was there in the last quarter of an hour. */
  online: {
    staff: "Staff online",
    customers: "Customers online",
    nobody: "No customers in the last 15 minutes",
    seen: "Last there",
  },
  newRelease: {
    title: (version: string) => `wsctl ${version} available`,
    about: (running: string, day: string) => `Released on ${day}; running: ${running}`,
    whatIsNew: "Release notes",
  },
};
