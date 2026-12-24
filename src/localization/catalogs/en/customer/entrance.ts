export const entrance = {
  register: {
    closed: "New accounts closed",
    withOrder: "New accounts only with an order",
    known: "Sign in with an existing account",
    currency: "Currency",
    currencyHint: "Final",
    create: "Create account",
    elsewhere: (provider: string) => `Sign-in with ${provider}`,
    emailHint: "Another address needs a confirmation",
  },
  elsewhere: {
    or: "Or with",
    with: (name: string) => `With ${name}`,
    working: "Signing in …",
    cancelled: "Sign-in cancelled",
    again: "Sign in",
    unknown: "Not connected to an account",
    register: "Create account",
    connectLater: "Existing accounts are connected under “Sign-in and security”",
  },
  verify: {
    confirm: "Confirm",
    done: "Address confirmed",
  },
  invitation: {
    intro: (account: string, company: string) => `Account of ${account} at ${company}`,
    asYou: (name: string, email: string) => `Signed in: ${name}, ${email}`,
    accept: "Accept",
    emailHint: "Another address needs a confirmation",
    join: "Accept",
    known: "Sign in and accept",
  },
  servicePassword: {
    once: (time: string) => `Can be shown once, until ${time}`,
    show: "Show password",
  },
  unsubscribe: {
    intro: "Invoices and messages about services are not affected",
    confirm: "Unsubscribe",
    done: "Unsubscribed",
  },
};
