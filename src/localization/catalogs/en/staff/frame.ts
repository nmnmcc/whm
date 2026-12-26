/** What stands around every page. */
export const frame = {
  consequences: {
    tickets: "Tickets",
    messages: "Messages",
    copies: "Copies of mails",
    files: "Attachments",
    mails: "Mails",
    suspension: (service: string) => `Suspension of ${service}`,
    never: "Not suspended",
    withdrawn: (number: string) => `Invoice ${number} withdrawn`,
    reduced: (number: string) => `Invoice ${number} reduced`,
    settled: (number: string) => `Invoice ${number}, unpaid`,
    settledOn: (number: string, day: string) => `Invoice ${number}, paid from credit on ${day}`,
    owed: (number: string) => `Invoice ${number}, unpaid again`,
    uncharged: "Automatic charge cancelled",
    splittable: "Can be split again until",
    bill: (customer: string) => `New invoice for ${customer}`,
    creditNote: (number: string) => `Credit note ${number}`,
    invoices: "Changes to invoices",
    proposals: "Proposed paid work deleted",
    customer: (name: string) => `New customer ${name}`,
    renewal: (service: string, day: string) => `Invoice for ${service}, ${day}`,
  },
  /** What else belongs to the thing that a page is about. */
  related: "Related",
  areas: {
    overview: "Workbench",
    customers: "Customers",
    sales: "Sales",
    billing: "Billing",
    support: "Support",
    catalog: "Products",
    operations: "Operations",
    reports: "Reports",
    setup: "Settings",
  },
  /** What pages that share a place in the menu are called there. */
  groups: {
    payments: "Payments",
    balances: "Credit and corrections",
    files: "Files",
    health: "Status",
    work: "Automatic tasks",
  },
  /** The list of the keys that do something. */
  keys: {
    title: "Keyboard shortcuts",
    list: "Lists",
    everywhere: "Everywhere",
    jumps: "Go to",
    next: "Next row",
    previous: "Previous row",
    open: "Open",
    tick: "Select",
    range: "Select up to here",
    ends: "First, last row",
    send: "Save, send",
    /** What is written on the key for commands, except on the keyboards of Apple. */
    control: "Ctrl",
  },
  /** The button that leads to whatever staff make every day. */
  create: "New",
  nouns: {
    todo: "To-do",
    event: "Event",
    note: "Note",
  },
  /** On a page that whoever looks may not see. */
  forbidden: {
    needed: "Permission needed",
    role: "Role",
    granters: "Can be granted by",
    address: "Address",
    ask: "Request permission",
    asked: "Permission requested",
  },
  /** What a number beside a link means, for whoever does not see where it stands. */
  waiting: (count: string) => `Waiting: ${count}`,
  closed: "Customer pages closed",
  /** While somebody sees everything as another role does. */
  looking: {
    as: (role: string) => `Role ${role}, read-only`,
    end: "Exit",
  },
};
