import { fullName, name } from "../Project.ts";
import type { Texts } from "../Texts.ts";

export const texts: Texts = {
  title: fullName,
  description: `${fullName} est un logiciel libre pour les hébergeurs web : facturation, mise en service et support.`,
  heading: "L’échelle\net l’ordre",
  kind: "Logiciel pour hébergeurs",
  thought: [
    ["Un hébergeur, ce sont des contrats, des machines et du temps."],
    [`${name} les réunit dans un seul système.`],
  ],
  ideas: {
    record: { name: "Trace", about: "Chaque modification est consignée." },
    time: { name: "Temps", about: "Renouvellements, paiements et échéances suivent la date." },
    rule: { name: "Règle", about: "Les règles comptables sont imposées par la base de données." },
    ownership: { name: "Propriété", about: "Le logiciel et ses données appartiennent à qui les exploite." },
  },
  docs: "Documentation",
  demo: "Démo",
  source: "Code source",
  menu: "Site",
  status: (version) => `Version ${version} en développement`,
  missing: "La page que vous cherchez n’existe pas, ou n’existe plus.",
};
