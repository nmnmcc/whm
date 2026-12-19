import type { StaffTexts } from "../../en/staff/index.ts";

export const content: StaffTexts["content"] = {
  announcements: {
    add: "Nova notícia",
    edit: "Editar notícia",
    title: "Título",
    body: "Texto",
    published: "Publicada",
    publishedHint: "Caso contrário, só a equipe a vê.",
    publishedAt: "Data",
    publishedAtHint: "Se a data for futura, a notícia fica oculta até lá.",
    state: "Situação",
    draft: "Rascunho",
    planned: "Agendada",
    public: "Pública",
    question: (name: string) => `Remover “${name}”?`,
    consequence: "Ela desaparece para todos e não pode ser restaurada.",
  },
};
