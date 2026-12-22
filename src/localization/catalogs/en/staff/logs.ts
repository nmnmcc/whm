import type { Count } from "../../../Plural.ts";

export const logs = {
  when: "When",
  activities: {
    withKey: (key: string) => `With the key “${key}”`,
    ofOne: "Only the activities of one customer are shown.",
    ofPerson: "Only the activities about one person’s sign-in are shown.",
    ofKey: "This is only what programs did with one API key.",
    ofAll: "Show those of all customers",
    by: "Done by",
    about: (customer: string) => `for ${customer}`,
  },
  calls: {
    intro:
      "What wsctl asked panels, registrars and payment providers, and what they answered. Passwords and keys are left out.",
    module: "Module",
    result: "Result",
    failed: "Failed",
    succeeded: "Succeeded",
    request: "Request",
    response: "Answer",
    search: "Search in what was said",
    none: "Choose an entry to see what was said.",
    advice:
      "The answer says why. Often it is the access that was entered for it. What depends on it is tried again, and then appears under failed work.",
  },
  mails: {
    intro: "Mails are kept without what is secret in them, such as passwords and links to sign in.",
    subject: "Subject",
    to: "To",
    date: "Date",
    state: "Status",
    toCustomer: "Go to the customer",
    states: {
      sent: "Sent",
      failed: "Not sent",
      withheld: "Held back",
    },
    search: "Subject or address",
    none: "Choose a mail to read it.",
    advice: {
      failed: "The mail server did not take it. If wsctl has given up, it can be tried again under failed work.",
      withheld: "Mails were stopped when it was due. It is not sent later.",
    },
    rules: "Rules for mails",
    again: "Send again",
    againIntro: (address: string) =>
      `It goes to ${address} once more. Change what you like: the mail in the log stays as it was.`,
    sentAgain: "The mail is on its way again.",
  },
  incoming: {
    intro: "Every mail that people wrote to the departments, and what became of it.",
    search: "Subject or sender",
    from: "From",
    unknown: "Not given",
    reason: "Why",
    filter: "Filter that applied",
    ticket: "Ticket",
    toTicket: "Go to the ticket",
    outcomes: {
      opened: "New ticket",
      answered: "Answer",
      held: "Waits in a ticket",
      ignored: "Ignored",
      refused: "Refused",
    },
    reasons: {
      automatic: "A program wrote it, such as an out-of-office reply.",
      own: "It comes from an address of your own.",
      filtered: "It is unwanted mail.",
      too_many: "The sender has written too many mails within a short time.",
      dismissed: "Someone on the staff dismissed it.",
      unreadable: "It cannot be read.",
      too_large: "It is too large.",
      no_sender: "It does not say who sent it.",
      empty: "There is nothing in it but what it quotes.",
      no_department: "No department has the address to which it was sent.",
      customers_only: "The department only takes mail from customers.",
      replies_only: "The department takes new tickets only on the website.",
      ticket_closed: "The ticket is closed, and mails do not open it again.",
    },
  },
  failures: {
    intro: "Work that wsctl gave up after trying several times. Once the cause is gone, have it tried again.",
    none: "No work has failed.",
    dismiss: "Dismiss",
    question: "Dismiss this work?",
    consequence: "It will not be tried again. What is still needed has to be done by hand.",
    retryAll: "Try all again",
    retried: "All are being tried again. What fails comes back here.",
    about: (task: string, subject: string) => `${task}: ${subject}`,
    advice: {
      rule: "Change what stands against it, then try again.",
      fault: "Something in wsctl went wrong. The log of the program says what. Try again. If it comes back, report it.",
      panel:
        "That is the answer of the server. Check whether it runs, whether wsctl gets in, and whether the account is there.",
      registrar:
        "That is the answer of the registrar. Check your balance there, and whether wsctl may use your account.",
      processor:
        "That is the answer of the payment provider. Check the access to it. The customer can still pay the invoice in another way.",
      accessPoint:
        "That is the answer of the access point. Check its key there, and the Peppol IDs of your company and of the account.",
      authority:
        "That is the answer of the tax authority. Until it confirms the number, tax is charged as without one.",
      rates:
        "The database of the European Union did not answer. The rates stay as they are. It is asked again tomorrow.",
      mail: "That is the answer of the mail server. Check the address, and the account from which wsctl sends.",
      hook: "That is the answer of what the hook leads to. Check its address there, and whether it still takes what wsctl sends. Every attempt is listed at the hook.",
      plugin:
        "The plugin did not finish what it does after this. What happened in wsctl stays as it is. Try again. If it comes back, report it to the makers of the plugin, with what the log of the program says.",
      mailbox: "That is the answer of the mail server. Mails wait there until wsctl can read them. Check the account.",
      wsctl:
        "Some of the daily work could not be done. The log of the program says what. What was done is not done twice.",
      store:
        "That is the answer of the object store. Check the bucket and its keys. The files stay where they are until they can be moved.",
      backup:
        "The backup could not be made or kept. Check where backups go, and that pg_dump is installed on this server. The next one is made tomorrow.",
    },
  },
  mistakes: {
    intro:
      "When something goes wrong in wsctl itself, whoever was there is shown a code. Look for it here. The log of the program says why it happened, in a line with the same code.",
    code: "Code",
    where: "Where",
    trace: "Trace",
  },
  daily: {
    days: "Days",
    none: "The daily work has not been done yet.",
    choose: "Choose a day to see what was done on it.",
    day: "Day",
    ended: "Finished",
    done: "Done",
    failed: "Failed",
    under: "Under way, or broken off",
    what: "What",
    subject: "For",
    trouble: "Why it failed",
    now: "Now",
    nothing: "There was nothing to do.",
    doneCount: (count: Count) => `${count.text} done`,
    failedCount: (count: Count) => `${count.text} failed`,
    onlyFailed: "Only what failed",
    late: "The daily work has not been done when it should have been. Is wsctl running all the time? Nothing is invoiced, reminded of or suspended until it is done.",
    see: "See what was done",
    about:
      "Invoices, reminders, suspensions and renewals are taken care of once a day. You can also have that done right now. Nothing is done twice.",
    order: "Do it now",
    ordered: "It begins in a moment. Open this page again to see what was done.",
  },
  today: "Today",
  yesterday: "Yesterday",
  toList: "All entries",
};
