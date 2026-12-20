export const profile = {
  own: {
    name: "Name",
    nameHint: "Customers see it beside your answers to their tickets.",
    language: "Language",
    languageHint: "Of these pages and of the mails that you get.",
    timeZone: "Time zone",
    timeZoneNone: "The one that your browser tells us",
    notices: "Mails about",
    noticesHint:
      "Only about what the role lets one see. Every colleague in a department hears of its tickets. Once a ticket is given to someone, it is told to them alone.",
    notice: {
      tickets: "New messages in tickets",
      orders: "New orders",
      customers: "Details that customers change",
      failures: "Failed tasks",
      security: "Too many failed sign-ins of staff",
    },
  },
  keys: {
    intro:
      "With a key, a program of yours can use the API. It may do what you choose for it here, and never more than you may yourself.",
    manual: "What the API can do (OpenAPI)",
    add: "New key",
    description: "What is it for?",
    descriptionHint: "So that you can tell your keys apart later.",
    networks: "Where it may be used from",
    networksHint:
      "One address or network per line, such as 203.0.113.7 or 2001:db8::/32. Without any, the key works from everywhere.",
    permissions: "What it may do",
    uses: "What it did",
    create: "Create the key",
    fresh: "Your new key",
    freshHint: "Please copy it now and keep it safe. It is never shown again.",
    header: "Programs send it with every request in this header:",
    kept: "I have copied it",
    anywhere: "Everywhere",
    createdAt: "Created",
    lastUsedAt: "Last used",
    never: "Never",
    question: (name: string) => `Remove the key “${name}”?`,
    consequence: "Programs that use it can do nothing any more from that moment on.",
  },
};
