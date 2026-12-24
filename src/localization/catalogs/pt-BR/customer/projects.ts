import type { CustomerTexts } from "../../en/customer/index.ts";

/** The texts of the pages about the projects of the customer. */
export const projects: CustomerTexts["projects"] = {
  title: "Projeto",
  state: "Status",
  progress: "Progresso",
  empty: "Nenhum projeto",
  noFiles: "Nenhum arquivo",
  all: "Todos",
  open: "Em andamento",
  done: "Concluídos",
  begin: "Início",
  fee: "Custo",
  upload: "Enviar",
  source: "Origem",
  confirm: "Confirmar",
  giveBack: "Devolver",
  note: "Observação",
  reply: "Mensagem",
  hourly: (price) => `${price} por hora`,
  forTime: (price, hours) => `${price}, ${hours}`,
  ofLimit: (sofar, limit) => (limit === null ? sofar : `${sofar} / ${limit}`),
  ticket: (number) => `Chamado ${number}`,
  settled: "Tarefa concluída",
  handedBack: "De volta à equipe",
};
