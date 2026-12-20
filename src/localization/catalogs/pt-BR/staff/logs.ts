import type { StaffTexts } from "../../en/staff/index.ts";

export const logs: StaffTexts["logs"] = {
  when: "Quando",
  activities: {
    what: "O quê",
    who: "Quem",
    withKey: (key: string) => `Com a chave “${key}”`,
    customer: "Cliente",
    ofOne: "Só as atividades de um cliente são mostradas.",
    ofPerson: "Só as atividades sobre o acesso de uma pessoa são mostradas.",
    ofKey: "Isto é só o que programas fizeram com uma chave da API.",
    ofAll: "Mostrar todas as atividades",
    admin: "Feito por",
  },
  calls: {
    intro:
      "O que o whm pediu a painéis, registradores e provedores de pagamento, e o que eles responderam. Senhas e chaves são omitidas.",
    module: "Módulo",
    result: "Resultado",
    failed: "Falhou",
    succeeded: "Deu certo",
    request: "Requisição",
    response: "Resposta",
  },
  mails: {
    intro: "Os e-mails são guardados sem o que têm de secreto, como senhas e links de acesso.",
    subject: "Assunto",
    to: "Para",
    date: "Data",
    state: "Situação",
    sent: "Enviado",
    waiting: "A caminho",
    failed: "Não enviado",
    error: "Por que não foi enviado",
    toCustomer: "Ir para o cliente",
  },
  failures: {
    intro:
      "Tarefas de que o whm desistiu após várias tentativas. Quando a causa estiver resolvida, mande tentar de novo.",
    none: "Nenhuma tarefa falhou.",
    task: "Tarefa",
    trouble: "Por que falhou",
    fault: "Um erro no whm:",
    dismiss: "Descartar",
    question: "Descartar esta tarefa?",
    consequence: "Ela não será tentada de novo. O que ainda for necessário terá de ser feito à mão.",
  },
  daily: {
    title: "Tarefas diárias",
    about:
      "Faturas, lembretes, suspensões e renovações são tratados uma vez por dia. Você também pode mandar fazer isso agora. Nada é feito duas vezes.",
    order: "Fazer agora",
    ordered: "Está sendo feito agora. O que falhar aparecerá na lista acima.",
  },
};
