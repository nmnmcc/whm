import { type Count, pluralOf } from "../../../Plural.ts";
const plural = pluralOf("en");

/** Mails to many customers: by hand, and by themselves. */
export const campaigns = {
  intro:
    "A campaign is one mail to many customers. You say by conditions whom you mean, and it goes out in portions that you can stop at any time.",
  none: "There are no campaigns yet.",
  add: "New campaign",
  state: "Status",
  starts: "Start",
  ends: "End",
  recipients: "Recipients",
  nameHint: "Only staff see it.",
  conditions: "Who gets it",
  conditionsHint:
    "What you leave empty makes no difference. Of several ticks in one list, one has to apply. Closed accounts never get mails.",
  status: "Status",
  countries: "Countries",
  languages: "Languages",
  registeredFrom: "Registered from",
  registeredUntil: "Registered until",
  services: "Only with these services",
  addService: "Add a condition on services",
  domains: "Only with these domains",
  addDomain: "Add a condition on domains",
  fields: "Only with these custom fields",
  addField: "Add a condition on a custom field",
  field: "Field",
  fieldIs: "Value",
  fieldsHint: "Without a value, any that is filled in counts, and a box has to be ticked.",
  filledIn: "filled in",
  quantityHint: "Zero for both means: customers who have none of them.",
  atLeast: "At least",
  atMost: "At most",
  noLimit: "no limit",
  cycles: "Billing cycles",
  fit: (count: Count) =>
    plural(count, {
      one: `${count.text} customer fits these conditions now.`,
      other: `${count.text} customers fit these conditions now.`,
    }),
  everyone: "All customers",
  portions: "Portions",
  portionsHint: "Small portions are easy on the mail server, and leave time to stop if something is wrong.",
  portion: "Customers at once",
  minutes: "Minutes until the next ones",
  start: "Send",
  startHint:
    "Who gets it is settled when it begins. Whoever closes their account or does not want news any more before it is their turn is left out.",
  at: "When",
  atHint: "Leave it empty to begin now.",
  begin: "Begin",
  steps: {
    withdraw: "Back to draft",
    pause: "Pause",
    resume: "Go on",
    cancel: "End early",
    retry: "Send the failed ones again",
  },
  cancelQuestion: "End this campaign early?",
  cancelConsequence: "Whoever has not got the mail yet will not get it, and it cannot go on later.",
  progress: "Progress",
  receipts: {
    waiting: "Waiting",
    ordered: "On its way",
    sent: "Sent",
    returned: "Came back",
    failed: "Failed",
    skipped: "Left out",
  },
  nobody: "Nobody.",
  customer: "Customer",
  error: "Reason",
  mail: "The mail",
  copy: "Make a copy",
  question: (name: string): string => `Delete ${name}?`,
  consequence: "The list of its recipients is deleted with it. The mails that were sent stay in the log.",
  followUps: {
    intro:
      "These mails go out by themselves with the daily work, some days before or after something happens, and once each time.",
    none: "There are no follow-ups yet.",
    add: "New follow-up",
    enabled: "Turned on",
    off: "Off",
    enabledHint: "It begins with the day on which you turn it on and makes up for nothing that was before.",
    moment: "When",
    moments: {
      Registered: "Days after someone has registered",
      Ordered: "Days after an accepted order",
      Renewal: "Days before a service renews",
      Ended: "Days after a service has ended",
    },
    days: "Days",
    of: "Only for these services",
    customers: "Only for these customers",
    when: {
      Registered: (count: Count) =>
        plural(count, { one: `${count.text} day after registration`, other: `${count.text} days after registration` }),
      Ordered: (count: Count) =>
        plural(count, { one: `${count.text} day after an order`, other: `${count.text} days after an order` }),
      Renewal: (count: Count) =>
        plural(count, { one: `${count.text} day before a renewal`, other: `${count.text} days before a renewal` }),
      Ended: (count: Count) =>
        plural(count, {
          one: `${count.text} day after the end of a service`,
          other: `${count.text} days after the end of a service`,
        }),
    },
    sent: "Sent",
    last: "Last time",
    consequence: "No more mails go out because of it. Those that were sent stay in the log.",
  },
};
