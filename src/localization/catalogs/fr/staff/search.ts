import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("fr");

export const search: StaffTexts["search"] = {
  label: "Rechercher partout",
  keys: "Sur chaque page, la touche / ouvre la recherche.",
  found: (count: Count) =>
    plural(count, {
      one: `${count.text} résultat`,
      many: `${count.text} de résultats`,
      other: `${count.text} résultats`,
    }),
  pages: "Pages",
  cards: "Cartes enregistrées",
  tooShort: "Saisissez au moins trois lettres.",
  nothing: "Aucun résultat.",
  all: "Afficher tous les résultats",
  list: "Afficher toute la liste",
  what: "Les clients et leurs contacts se trouvent par nom, société, adresse e-mail, téléphone ou numéro de TVA, les services par domaine, nom d’utilisateur ou adresse IP, le reste par numéro ou par nom, les paiements par leur numéro chez le prestataire de paiement et les cartes enregistrées par leurs quatre derniers chiffres. Une erreur de wsctl se trouve par le code affiché.",
};
