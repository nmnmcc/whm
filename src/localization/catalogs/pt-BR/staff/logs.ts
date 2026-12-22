import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("pt-BR");

export const logs: StaffTexts["logs"] = {
  when: "Quando",
  activities: {
    withKey: (key: string) => `Com a chave “${key}”`,
    ofOne: "Só as atividades de um cliente são mostradas.",
    ofPerson: "Só as atividades sobre o acesso de uma pessoa são mostradas.",
    ofKey: "Isto é só o que programas fizeram com uma chave da API.",
    ofAll: "Mostrar as de todos os clientes",
    by: "Feito por",
    about: (customer: string) => `para ${customer}`,
  },
  calls: {
    intro:
      "O que o wsctl pediu a painéis, registradores e provedores de pagamento, e o que eles responderam. Senhas e chaves são omitidas.",
    module: "Módulo",
    result: "Resultado",
    failed: "Falhou",
    succeeded: "Deu certo",
    request: "Requisição",
    response: "Resposta",
    search: "Buscar nas mensagens",
    none: "Escolha um registro para ver o que foi dito.",
    advice:
      "A resposta diz o motivo. Muitas vezes são os dados de acesso cadastrados. O que depende disso é tentado de novo e depois aparece em Tarefas com falha.",
  },
  mails: {
    intro: "Os e-mails são guardados sem o que têm de secreto, como senhas e links de acesso.",
    subject: "Assunto",
    to: "Para",
    date: "Data",
    state: "Situação",
    toCustomer: "Ir para o cliente",
    states: {
      sent: "Enviado",
      failed: "Não enviado",
      withheld: "Retido",
    },
    search: "Assunto ou endereço",
    none: "Escolha um e-mail para lê-lo.",
    advice: {
      failed: "O servidor de e-mail não o aceitou. Se o wsctl desistiu, dá para tentar de novo em Tarefas com falha.",
      withheld: "O envio estava parado na hora. Ele não será enviado depois.",
    },
    rules: "Regras dos e-mails",
    again: "Enviar de novo",
    againIntro: (address: string) =>
      `Ele vai de novo para ${address}. Mude o que quiser: o e-mail no registro continua como estava.`,
    sentAgain: "O e-mail está a caminho de novo.",
  },
  incoming: {
    intro: "Todos os e-mails enviados aos departamentos e o que aconteceu com eles.",
    search: "Assunto ou remetente",
    from: "De",
    unknown: "Não informado",
    reason: "Motivo",
    filter: "Filtro aplicado",
    ticket: "Chamado",
    toTicket: "Ir para o chamado",
    outcomes: {
      opened: "Novo chamado",
      answered: "Resposta",
      held: "Aguarda em um chamado",
      ignored: "Ignorado",
      refused: "Recusado",
    },
    reasons: {
      automatic: "Foi escrito por um programa, como uma resposta de ausência.",
      own: "Veio de um dos seus próprios endereços.",
      filtered: "É um e-mail indesejado.",
      too_many: "O remetente enviou e-mails demais em pouco tempo.",
      dismissed: "Alguém da equipe o descartou.",
      unreadable: "Não é possível lê-lo.",
      too_large: "É grande demais.",
      no_sender: "Não informa quem o enviou.",
      empty: "Não há nada nele além do que ele cita.",
      no_department: "Nenhum departamento tem o endereço para o qual foi enviado.",
      customers_only: "O departamento só aceita e-mails de clientes.",
      replies_only: "O departamento só aceita novos chamados pelo site.",
      ticket_closed: "O chamado está encerrado e e-mails não o reabrem.",
    },
  },
  failures: {
    intro:
      "Tarefas de que o wsctl desistiu após várias tentativas. Quando a causa estiver resolvida, mande tentar de novo.",
    none: "Nenhuma tarefa falhou.",
    dismiss: "Descartar",
    question: "Descartar esta tarefa?",
    consequence: "Ela não será tentada de novo. O que ainda for necessário terá de ser feito à mão.",
    retryAll: "Tentar tudo de novo",
    retried: "Tudo está sendo tentado de novo. O que falhar volta para cá.",
    about: (task: string, subject: string) => `${task}: ${subject}`,
    advice: {
      rule: "Mude o que impede e tente de novo.",
      fault:
        "Algo deu errado no wsctl. O log do programa traz a causa. Tente de novo. Se acontecer outra vez, relate o problema.",
      panel: "É a resposta do servidor. Verifique se ele está no ar, se o wsctl consegue entrar e se a conta existe.",
      registrar: "É a resposta do registrador. Verifique seu saldo e se o wsctl pode usar sua conta.",
      processor:
        "É a resposta do provedor de pagamento. Verifique o acesso. A fatura ainda pode ser paga de outra forma.",
      accessPoint:
        "É a resposta do ponto de acesso. Verifique a chave nele e os identificadores Peppol da sua empresa e da conta.",
      authority:
        "É a resposta da autoridade fiscal. Até ela confirmar o número, o imposto é cobrado como se não houvesse número.",
      rates:
        "O banco de dados da União Europeia não respondeu. As alíquotas ficam como estão. Ele será consultado de novo amanhã.",
      mail: "É a resposta do servidor de e-mail. Verifique o endereço e a conta pela qual o wsctl envia.",
      hook: "É a resposta do destino do webhook. Verifique o endereço e se ele ainda aceita o que o wsctl envia. Cada tentativa aparece na página do webhook.",
      plugin:
        "O plugin não concluiu o que faz depois disso. O que aconteceu no wsctl continua como está. Tente de novo. Se acontecer outra vez, relate a quem desenvolve o plugin, com o que diz o log do programa.",
      mailbox:
        "É a resposta do servidor de e-mail. Os e-mails esperam lá até o wsctl conseguir lê-los. Verifique a conta.",
      wsctl: "Parte do trabalho diário falhou. O log do programa traz os detalhes. Nada é feito duas vezes.",
      store:
        "Essa é a resposta do armazenamento de objetos. Verifique o bucket e as chaves dele. Os arquivos ficam onde estão até poderem ser movidos.",
      backup:
        "Não foi possível fazer ou guardar o backup. Verifique para onde vão os backups e se o pg_dump está instalado neste servidor. O próximo é feito amanhã.",
    },
  },
  mistakes: {
    intro:
      "Quando algo dá errado no próprio wsctl, um código aparece na tela. Procure-o aqui. O log do programa diz o motivo, em uma linha com o mesmo código.",
    code: "Código",
    where: "Onde",
    trace: "Trace",
  },
  daily: {
    days: "Dias",
    none: "As tarefas diárias ainda não foram executadas.",
    choose: "Escolha um dia para ver o que foi feito nele.",
    day: "Dia",
    ended: "Concluídas",
    done: "Feito",
    failed: "Com falha",
    under: "Em andamento ou interrompidas",
    what: "O quê",
    subject: "Para",
    trouble: "Por que falhou",
    now: "Agora",
    nothing: "Não havia nada a fazer.",
    doneCount: (count: Count) =>
      plural(count, {
        one: `${count.text} tarefa concluída`,
        many: `${count.text} de tarefas concluídas`,
        other: `${count.text} tarefas concluídas`,
      }),
    failedCount: (count: Count) =>
      plural(count, {
        one: `${count.text} tarefa com falha`,
        many: `${count.text} de tarefas com falha`,
        other: `${count.text} tarefas com falha`,
      }),
    onlyFailed: "Só o que falhou",
    late: "As tarefas diárias não foram executadas quando deveriam. O wsctl está sempre em execução? Até lá, nada é faturado, lembrado ou suspenso.",
    see: "Ver o que foi feito",
    about:
      "Faturas, lembretes, suspensões e renovações são tratados uma vez por dia. Você também pode mandar fazer isso agora. Nada é feito duas vezes.",
    order: "Fazer agora",
    ordered: "Começa em instantes. Abra esta página de novo para ver o que foi feito.",
  },
  today: "Hoje",
  yesterday: "Ontem",
  toList: "Todos os registros",
};
