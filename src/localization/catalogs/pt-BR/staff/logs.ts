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
      returned: "Devolvido",
      failed: "Não enviado",
      withheld: "Retido",
    },
    search: "Assunto ou endereço",
    none: "Escolha um e-mail para lê-lo.",
    advice: {
      returned:
        "Ele foi enviado, mas um servidor de e-mail o devolveu. Esta é a resposta dele. Ninguém leu este e-mail: peça outro endereço ao cliente.",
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
      returned:
        "Um servidor de e-mail avisa que um e-mail seu não pôde ser entregue. O motivo agora está junto daquele e-mail.",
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
      file: "Este e-mail não pôde ser recebido. Ele continua na caixa de correio, e os outros não esperam por ele. Tente de novo quando a causa estiver resolvida. Ou responda na própria caixa de correio, exclua-o lá e dispense este item.",
      wsctl: "Parte do trabalho diário falhou. O log do programa traz os detalhes. Nada é feito duas vezes.",
      store:
        "Essa é a resposta do armazenamento de objetos. Verifique o bucket e as chaves dele. Os arquivos ficam onde estão até poderem ser movidos.",
      backup:
        "Não foi possível fazer ou guardar o backup. Verifique para onde vão os backups e se o pg_dump está instalado neste servidor. O próximo é feito amanhã.",
      prune:
        "O backup foi feito, mas não foi possível remover os antigos. Essa é a resposta do destino dos backups. Verifique se o wsctl pode excluir arquivos lá. Uma nova tentativa é feita depois do próximo backup.",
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
    history: "O que foi feito",
    parts: "Tarefas",
    next: "Próxima vez",
    /** Each as something to do. */
    tasks: {
      tax_rates: "Aplicar as alíquotas publicadas",
      exchange_rates: "Obter as taxas de câmbio do Banco Central Europeu",
      reprice: "Atualizar os preços de domínios premium",
      meter: "Somar o uso do mês passado",
      invoice: "Emitir faturas",
      lapse: "Encerrar as esperas por pagamentos prometidos",
      charge: "Cobrar as formas de pagamento salvas",
      warn_card: "Avisar os clientes de que o cartão vai vencer",
      forget_card: "Remover cartões vencidos",
      remind: "Enviar lembretes e avisos de atraso",
      remind_quote: "Enviar lembretes de orçamentos em aberto",
      late_fee: "Adicionar multas por atraso",
      give_up: "Cancelar faturas não pagas há muito tempo",
      end: "Encerrar serviços cancelados",
      last_day: "Encerrar serviços no último dia",
      suspend: "Suspender serviços em atraso",
      terminate: "Excluir serviços em atraso",
      withdraw: "Cancelar pedidos não pagos",
      expire: "Marcar domínios como vencidos ou em carência",
      extra_end: "Encerrar adicionais de domínios",
      notice: "Enviar avisos de vencimento de domínios",
      renew: "Solicitar de novo as renovações pagas de domínios",
      findings: "Informar diferenças encontradas nos registradores",
      look: "Verificar os domínios",
      rest: "Marcar clientes inativos",
      tax_ids: "Verificar novamente os números fiscais",
      usage: "Consultar os servidores sobre o uso de seus serviços",
      follow_up: "Enviar mensagens de acompanhamento",
      affiliate_month: "Enviar os resumos mensais aos afiliados",
      delete: "Excluir registros antigos",
      erase: "Eliminar contas inativas",
      sweep: "Remover arquivos sem uso",
      move: "Retomar as movimentações de arquivos",
      backup: "Solicitar um backup",
    },
    some: (count: Count) =>
      plural(count, {
        one: `${count.text} tarefa`,
        many: `${count.text} de tarefas`,
        other: `${count.text} tarefas`,
      }),
    choose: "Escolha um registro para ver o que foi feito.",
    chooseTask: "Escolha uma tarefa para ver o que ela tem a fazer agora.",
    allTasks: "Todas as tarefas",
    how: "Início",
    by: {
      hour: "Automático",
      staff: (name: string) => `Por ${name}`,
      command: "Pela linha de comando",
    },
    progress: {
      waiting: "Aguarda a vez",
      under_way: "Em andamento",
      broken_off: "Interrompido",
    },
    broken:
      "O wsctl foi parado enquanto fazia isso. O que começou automaticamente ou por esta página continua sozinho.",
    took: "Duração",
    last: "Última vez",
    never: "Não executada recentemente",
    due: "A fazer agora",
    dueNothing: "Não há nada a fazer agora.",
    dueCount: (count: Count) =>
      plural(count, {
        one: `Há ${count.text} item a tratar.`,
        many: `Há ${count.text} de itens a tratar.`,
        other: `Há ${count.text} itens a tratar.`,
      }),
    dueFirst: (count: Count) => `Só os primeiros ${count.text} são exibidos.`,
    orderOne: "Executar esta tarefa agora",
    order: "Executar tudo agora",
    ordered: "Começa em instantes.",
    about:
      "Faturas, lembretes, suspensões e renovações são tratados uma vez por dia. Você também pode mandar executar agora tudo ou uma única tarefa. Nada é feito duas vezes.",
    none: "As tarefas diárias ainda não foram executadas.",
    day: "Dia",
    ended: "Concluídas",
    done: "Feito",
    failed: "Com falha",
    what: "O quê",
    subject: "Para",
    trouble: "Por que falhou",
    now: "Agora",
    nothing: "Não havia nada a fazer.",
    nothingYet: "Nada foi feito ainda.",
    doneCount: (count: Count) =>
      plural(count, {
        one: `${count.text} item tratado`,
        many: `${count.text} de itens tratados`,
        other: `${count.text} itens tratados`,
      }),
    failedCount: (count: Count) =>
      plural(count, {
        one: `${count.text} item com falha`,
        many: `${count.text} de itens com falha`,
        other: `${count.text} itens com falha`,
      }),
    onlyFailed: "Só o que falhou",
    late: "As tarefas diárias não foram executadas quando deveriam. O wsctl está sempre em execução? Até lá, nada é faturado, lembrado ou suspenso.",
    see: "Ver o que foi feito",
  },
  today: "Hoje",
  yesterday: "Ontem",
  toList: "Todos os registros",
};
