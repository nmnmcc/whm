export const account = {
  profile: {
    name: "Name",
    nameHint: "Your whole name, as you write it.",
    company: "Company",
    phone: "Phone",
    phoneHint: "With + and the country calling code.",
    taxId: "Tax ID",
    taxIdHint:
      "The number under which your business pays sales taxes, if it has one. A VAT number begins with its country, such as DE or GB.",
    taxIdState: {
      awaited:
        "We are asking the tax authority about this number. Until it is confirmed, we charge taxes as for everyone without one.",
      confirmed: "The tax authority has confirmed this number.",
      unknown:
        "The tax authority does not know this number. Please check it. As long as it is not confirmed, we charge taxes as for everyone without one.",
    },
    language: "Language",
    languageHint: "Of these pages and of the mails that we send you.",
    timeZone: "Time zone",
    timeZoneNone: "The one that your browser tells us",
    marketing: "Send me news and offers",
    credit: "Credit",
    since: "Customer since",
  },
  email: {
    title: "E-mail address",
    next: "New e-mail address",
    hint: "You sign in with it from then on, and we send a link to it to confirm that it is yours.",
    password: "Your password",
    save: "Change address",
    done: "Your address is changed. Please confirm it with the link that we sent to it.",
  },
  contacts: {
    intro:
      "Contacts can sign in with their own password and do what you let them. They can also get copies of our mails.",
    add: "Add a contact",
    edit: "Edit contact",
    canSignIn: "May sign in",
    canSignInHint: "We send the contact a link to choose a password.",
    permissions: "May use",
    copies: "Gets copies of mails about",
    lastLogin: "Last sign-in",
    never: "Never",
    question: (name: string) => `Remove ${name}?`,
    consequence: "The contact can no longer sign in and gets no more mails.",
  },
  mails: {
    intro: "The mails that we sent to you and your contacts.",
    subject: "Subject",
    to: "To",
    date: "Date",
  },
};
