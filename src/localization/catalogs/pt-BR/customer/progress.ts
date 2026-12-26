import type { CustomerTexts } from "../../en/customer/index.ts";

export const progress: CustomerTexts["progress"] = {
  title: "Andamento",
  task: "Tarefa",
  by: "Por",
  steps: { payment: "Pagamento", review: "Análise", done: "Concluído" },
  payment: (amount) => `Pagamento de ${amount}`,
  review: (order) => `Análise do pedido ${order}`,
  waiting: "Não iniciado",
  missing: "Ausente",
  underWay: "Em andamento",
  done: "Concluído",
};
