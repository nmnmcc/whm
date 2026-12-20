/** What customers and staff alike manage of a domain at its registrar. */
export const registry = {
  /** What registries want to know of someone. */
  person: {
    givenName: "Given name",
    givenNameHint: "Whoever has only one name enters it here.",
    familyName: "Family name",
    organization: "Organisation",
    email: "E-mail address",
    phone: "Phone",
    phoneHint: "With + and the country calling code.",
  },
  /** The pages about one part of a domain, as links to them say it, and as their titles do. */
  part: {
    records: "DNS records",
    forwards: "E-mail forwarding",
    contacts: "Change the contacts",
    hosts: "Own name servers",
  },
  back: (domain: string) => `Back to ${domain}`,
  title: {
    records: (domain: string) => `DNS records of ${domain}`,
    forwards: (domain: string) => `E-mail forwarding for ${domain}`,
    contacts: (domain: string) => `Contacts of ${domain}`,
    hosts: (domain: string) => `Name servers below ${domain}`,
  },
  contacts: {
    hint: "The registry has these details. If the name, the organisation or the e-mail address of the registrant changes, it may ask the old and the new one to agree, and lock the domain against transfers for 60 days.",
    role: {
      registrant: "Registrant",
      admin: "Administrative contact",
      tech: "Technical contact",
      billing: "Billing contact",
    },
    other: {
      admin: "Someone else looks after the administration",
      tech: "Someone else looks after the technology",
      billing: "Someone else looks after the bills",
    },
    saved: "The contacts are changed.",
  },
  verification: {
    waiting: (email: string) =>
      `The e-mail address ${email} is not confirmed yet. The registrar has sent a mail with a link to it. A domain whose registrant does not follow that link within 15 days stops working.`,
    changing: "A change of the registrant waits for the consent of the old or the new one. Both got a mail about it.",
    resend: "Send the mail again",
    sent: "The mail is on its way.",
  },
  ownServers: {
    missing:
      "This domain uses other name servers, so nothing has an effect that is set here. What counts are the records at those name servers.",
    use: "Use the name servers of the registrar",
    question: (domain: string) => `Lead ${domain} to the name servers of the registrar?`,
    consequence:
      "From then on the records here say where the website and the mail are. It can take a day until that has arrived everywhere.",
  },
  records: {
    label: "Records",
    hostHint: (domain: string) =>
      `They say where the website, the mail and everything else under ${domain} is. The name is what stands before .${domain}, @ is the domain itself, and * is every name without a record of its own.`,
    kind: "Type",
    kinds: {
      A: "A (IPv4 address)",
      AAAA: "AAAA (IPv6 address)",
      CNAME: "CNAME (other name for a host)",
      MX: "MX (mail server)",
      TXT: "TXT (text)",
      SRV: "SRV (server of a service)",
      Redirect: "Redirect to a web address",
      Frame: "Show a web address in a frame",
    },
    host: "Name",
    address: "IP address",
    target: { CNAME: "Real name", MX: "Mail server", SRV: "Server" },
    priority: "Priority",
    priorityHint: "The lowest number comes first.",
    weight: "Weight",
    port: "Port",
    text: "Text",
    url: "Web address",
    isPermanent: "It has moved there for good",
    isPermanentHint: "Browsers and search engines remember that.",
    ttl: "Validity in seconds",
    add: "Add a record",
    others: "The registrar has these records as well. They stay as they are:",
    saved: "The records are saved. Some hours may pass until that has arrived everywhere.",
  },
  forwards: {
    hint: "Mail that arrives at one of these addresses goes on to another one. There is no mailbox behind them, and no mail can be sent from them.",
    label: "Addresses",
    mailbox: (domain: string) => `Name before @${domain}`,
    mailboxHint: "* stands for every name that is not in the list. A name can be in it more than once.",
    target: "Goes on to",
    add: "Add an address",
    saved: "The mail is forwarded like this from now on.",
  },
  hosts: {
    hint: (example: string) =>
      `Name servers that are named after the domain itself, such as ${example}. Others only find them if the registry knows their addresses.`,
    none: "There are none yet.",
    name: "Name",
    addresses: "Addresses",
    add: "Register a name server",
    label: (domain: string) => `Name before .${domain}`,
    labelHint: "One that is registered already gets the new addresses.",
    addressLines: "IP addresses, one per line",
    addressHint: "IPv4 or IPv6, such as 203.0.113.10 and 2001:db8::10.",
    saved: "The registry knows the name server now.",
    question: (host: string) => `Delete ${host}?`,
    consequence: "Domains that are led by it can no longer be reached.",
    removal: "Delete a name server",
    noList: "The registrar has no list of them, so please enter the name of the one that is to go.",
    removed: "The name server is deleted.",
  },
  release: {
    title: "Moving to another provider",
    hint: "Domains of the United Kingdom are handed over to the tag of the new provider. This one then leaves us at once, and we can no longer change anything about it.",
    tag: "Tag of the new provider",
    tagHint: "The new provider knows it. It is also called IPS tag.",
    send: (domain: string) => `Hand over ${domain}`,
  },
  removal: {
    title: "Deleting the domain",
    hint: "A domain that is no longer needed simply expires if it is not renewed. It only has to be deleted if it shall be gone before.",
    remove: "Delete the domain",
    question: (domain: string) => `Delete ${domain} for good?`,
    consequence:
      "Websites and mail under this name stop working at once, and someone else can register it. What was paid for it is not given back.",
  },
};
export type RegistryWords = typeof registry;
