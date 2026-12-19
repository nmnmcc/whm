import type { StaffTexts } from "../../en/staff/index.ts";

export const content: StaffTexts["content"] = {
  announcements: {
    add: "Nouvelle actualité",
    edit: "Modifier l’actualité",
    title: "Titre",
    body: "Texte",
    published: "Publiée",
    publishedHint: "Sinon, seule l’équipe la voit.",
    publishedAt: "Date",
    publishedAtHint: "Si la date est dans le futur, l’actualité reste masquée jusque-là.",
    state: "État",
    draft: "Brouillon",
    planned: "Planifiée",
    public: "Publique",
    question: (name: string) => `Supprimer « ${name} » ?`,
    consequence: "Elle disparaît pour tout le monde et ne peut pas être restaurée.",
  },
};
