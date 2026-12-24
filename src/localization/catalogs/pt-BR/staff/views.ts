import type { StaffTexts } from "../../en/staff/index.ts";

export const views: StaffTexts["views"] = {
  save: "Salvar esta visualização",
  add: "Salvar visualização",
  edit: "Editar visualização",
  name: "Nome",
  conditions: "Condições",
  condition: "Condição",
  value: "Valor",
  more: "Nova condição",
  others: "Também limitada a um único registro, como um cliente",
  matches: "Resultados",
  readers: "Visível para",
  reader: { Self: "Somente eu", Everyone: "Toda a equipe", Role: "Uma função" },
  role: "Função",
  watch: "Avisar por e-mail sobre novidades",
  watchHint: "No máximo uma vez por hora",
  question: (name) => `Excluir a visualização “${name}”`,
  consequence: "Os registros nela permanecem",
};
