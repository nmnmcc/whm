import { fullName, name } from "../Project.ts";
import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  title: fullName,
  description: `${fullName} is free software for web hosting providers. It covers billing, provisioning and support.`,
  heading: "Scale\nand order",
  kind: "Software for hosting providers",
  thought: [["A hosting business consists of contracts, machines and time."], [`${name} holds them in one system.`]],
  ideas: {
    record: { name: "Record", about: "Every change is kept on record." },
    time: { name: "Time", about: "Renewal, payment and expiry follow the date." },
    rule: { name: "Rule", about: "The rules of the ledger are enforced by the database." },
    ownership: { name: "Ownership", about: "The software and its data belong to whoever runs them." },
  },
  docs: "Documentation",
  demo: "Demo",
  source: "Source",
  menu: "Site",
  status: (version) => `Version ${version} in development`,
  missing: "The page that you are looking for does not exist, or not any more.",
};
