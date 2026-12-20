export const entrance = {
  register: {
    intro: "You need an account to order and to look after your services.",
    closed: "New accounts cannot be made here at the moment.",
    withOrder:
      "You make your account together with your first order. Choose something in the store, and come back here when you order it.",
    known: "Do you have an account already? Sign in",
    currency: "Currency",
    currencyHint: "Your prices and invoices are in this currency. It cannot be changed later.",
    create: "Create the account",
    elsewhere: (provider: string) => `You sign in with ${provider}. Check what it has told us, and fill in the rest.`,
    emailHint: "If you choose another address than the one the service knows, we ask you to confirm it.",
  },
  elsewhere: {
    or: "Or with an account that you have elsewhere:",
    with: (name: string) => `With ${name}`,
    working: "One moment, please …",
    cancelled: "You did not sign in at the service.",
    again: "Back to signing in",
    unknown: "No account here is connected to this account at the service yet.",
    register: "Create a new account with it",
    connectLater:
      "Do you have an account here already? Sign in with your password, and connect the service under “Sign-in and security”.",
  },
  verify: {
    intro: "With this you confirm that the address is yours.",
    confirm: "Confirm my address",
    done: "Thank you. Your address is confirmed.",
  },
  invitation: {
    intro: (account: string, company: string) => `You are invited to the account of ${account} at ${company}.`,
    asYou: (name: string, email: string) => `You are signed in as ${name} (${email}).`,
    accept: "Accept the invitation",
    isNew: "Choose a password, and you can sign in from now on.",
    emailHint: "With another address than the one that we wrote to, you have to confirm that it is yours.",
    join: "Set the password and go on",
    known: "Have you signed in here before? Sign in to accept",
  },
  unsubscribe: {
    intro: "You will get no more news and offers from us. Invoices and messages about your services still come.",
    confirm: "Stop news and offers",
    done: "Done. You will get no more news and offers from us.",
  },
};
