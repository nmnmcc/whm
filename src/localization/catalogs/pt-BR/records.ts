import { Array } from "effect";

import type { ProjectChange, RecordKind, TicketChange } from "#domain/Activity";
import type { DailyTask } from "#domain/DailyWork";
import { endonyms } from "#domain/Language";
import type { ServerCheck } from "#domain/Vocabulary";

import type { Format } from "../../Format.ts";
import type { Messages } from "../../Messages.ts";
import { type Count, pluralOf } from "../../Plural.ts";
import { vocabulary } from "./vocabulary.ts";

const plural = pluralOf("pt-BR");
const years = (n: Count) => plural(n, { one: `${n.text} ano`, many: `${n.text} de anos`, other: `${n.text} anos` });

export const invoice: Messages["invoice"] = {
  payment: (number, company) => `Fatura ${number} – ${company}`,
  keeping: (company) => `Forma de pagamento para ${company}`,
  onward: "Continuar para o provedor de pagamento",
  named: (name, domain) => `${name} – ${domain}`,
  during: (what, period) => `${what} (${period})`,
  worked: (what, hours, rate) => `${what} (${hours} h a ${rate})`,
  projectTask: (project, task) => `${project}: ${task}`,
  option: (name, choice) => `${name}: ${choice}`,
  setupFee: (name) => `${name} – taxa de instalação`,
  promotion: (code, name) => `Promoção ${code} – ${name}`,
  registration: (domain, n) => `Registro de ${domain} por ${years(n)}`,
  transfer: (domain, n) => `Transferência de ${domain}, com extensão de ${years(n)}`,
  renewal: (domain, n) => `Renovação de ${domain} por ${years(n)}`,
  change: (from, to) => `Mudança de ${from} para ${to}`,
  changedOptions: (name) => `Alteração das opções de ${name}`,
  usage: (metric, what) => `${metric}: ${what}`,
  used: {
    average: (used, included) => `Média dos dias: ${used}${included === null ? "" : `, incluído: ${included}`}`,
    sum: (used, included) => `Usado: ${used}${included === null ? "" : `, incluído: ${included}`}`,
  },
  charged: (quantity, price, part, amount) =>
    `${quantity} × ${price}${part === null ? "" : ` × ${part} do mês`} = ${amount}`,
  quote: (number, subject) => `Orçamento ${number}: ${subject}`,
  deposit: (share, what) => `Entrada (${share}): ${what}`,
  rest: (share, what) => `Restante (${share}): ${what}`,
  lateFee: "Taxa por atraso no pagamento",
  late: {
    grace: (domain) => `Taxa pela renovação atrasada de ${domain}`,
    redemption: (domain) => `Taxa pelo resgate de ${domain}`,
  },
  funds: "Crédito na conta",
  refunded: "Pagamento reembolsado",
  withdrawn: "Fatura cancelada",
  replaced: "Substituída por outra fatura",
  paidLate: "Pagamento em atraso",
  neverPaid: "Não paga",
  serviceEnds: "Serviço não continuado",
  notRenewed: "Domínio não renovado",
  extraEnds: "Adicional do domínio encerrado",
  changeWithdrawn: "Alteração retirada",
  orderWithdrawn: "Pedido cancelado",
};

export const suspension: Messages["suspension"] = {
  Overdue: () => "Pagamento em atraso",
  WithParent: () => "Suspenso junto com o serviço a que pertence",
  Limit: () => "O uso deste mês chegou ao limite definido",
  Staff: ({ note }) => (note === "" ? "Decisão da nossa equipe" : note),
};

export const credit: Messages["credit"] = () => ({
  Applied: ({ invoice: number }) => `Usado na fatura ${number}`,
  Overpaid: ({ invoice: number }) => `Pagamento a mais da fatura ${number}`,
  FundsAdded: ({ invoice: number }) => `Comprado com a fatura ${number}`,
  Received: ({ payment }) => `Pagamento ${payment}`,
  PaidOut: ({ payment }) => `Pagamento enviado: ${payment}`,
  InvoiceCancelled: ({ invoice: number }) => `Devolvido pela fatura cancelada ${number}`,
  InvoiceReduced: ({ invoice: number }) => `Devolvido pela fatura reduzida ${number}`,
  PaymentCredited: ({ payment }) => `Reembolso do pagamento ${payment}`,
  OrderWithdrawn: ({ order }) => `Pagamento do pedido cancelado ${order}`,
  RefundTaken: ({ refund }) => `Devolvido com o reembolso ${refund}`,
  PaymentStruck: ({ payment }) => `Pagamento ${payment} retirado dos registros`,
  WrittenOff: ({ refund }) => `Baixa: o reembolso ${refund} incluía crédito já gasto`,
  Downgraded: ({ service }) => `Tempo não utilizado de ${service}`,
  Commission: () => "Comissão de afiliado",
  Adjusted: ({ note }) => note,
});

/** What was there before is named if there was something. */
const changed = ({ field, from, to }: TicketChange): string =>
  `${vocabulary.ticketField[field]}: ${from === null ? "" : `${from} → `}${to ?? "–"}`;

/** The same for a project. */
const projectChanged = ({ field, from, to }: ProjectChange): string =>
  `${vocabulary.projectField[field]}: ${from === null ? "" : `${from} → `}${to ?? "–"}`;

const records: Readonly<Record<RecordKind, string>> = {
  admin: "conta de administrador",
  affiliate: "conta de afiliado",
  announcement: "aviso",
  apiKey: "chave de API",
  article: "artigo",
  block: "rede bloqueada",
  mail_domain: "domínio de e-mail recusado",
  identity_provider: "serviço de acesso",
  captcha: "proteção contra robôs",
  application: "aplicativo",
  accessPoint: "ponto de acesso Peppol",
  authority: "autoridade fiscal",
  boardNote: "nota do mural",
  calendarEvent: "evento",
  campaign: "campanha",
  billable: "item a faturar",
  cannedReply: "resposta pronta",
  category: "categoria",
  contact: "contato",
  currency: "moeda",
  customer: "cliente",
  customerGroup: "grupo de clientes",
  department: "departamento",
  domain: "domínio",
  followUp: "mensagem de acompanhamento",
  extensionCategory: "categoria de extensões",
  field: "campo personalizado",
  download: "arquivo para baixar",
  export: "exportação",
  gateway: "forma de pagamento",
  hook: "notificação",
  mailAccount: "conta de e-mail",
  mailFilter: "filtro de e-mails",
  networkIssue: "incidente de rede",
  optionGroup: "grupo de opções",
  order: "pedido",
  orderLabel: "status de pedido",
  plugin: "plugin",
  picture: "imagem",
  product: "produto",
  productGroup: "grupo de produtos",
  projectStatus: "status de projetos",
  promotion: "promoção",
  quote: "orçamento",
  registrar: "registrador",
  role: "função",
  server: "servidor",
  serverGroup: "grupo de servidores",
  service: "serviço",
  store: "bucket",
  settings: "configurações",
  taskList: "lista de tarefas",
  taxRule: "regra de imposto",
  template: "modelo de e-mail",
  ticketRule: "regra de chamados",
  ticketStatus: "status de chamados",
  tld: "extensão de domínio",
  todo: "tarefa",
  user: "pessoa",
};

const dailyTasks = ({ list }: Format, tasks: ReadonlyArray<DailyTask>): string =>
  list(Array.map(tasks, (task) => vocabulary.dailyTask[task]));

/** Where a server is asked whether it works. */
const asked = ({ list }: Format, checks: ReadonlyArray<ServerCheck>): string =>
  list(Array.map(checks, (check) => vocabulary.serverCheck[check]));

export const activity: Messages["activity"] = (format) => ({
  DraftCreated: ({ total }) => `Rascunho de fatura de ${format.money(total)} criado`,
  DraftDeleted: ({ total }) => `Rascunho de fatura de ${format.money(total)} excluído`,
  DraftEdited: () => "Rascunho de fatura editado",
  DraftCancelled: () => "Rascunho de fatura cancelado",
  InvoiceCreated: ({ invoice: number, total }) => `Fatura ${number} de ${format.money(total)} criada`,
  InvoiceIssued: ({ invoice: number }) => `Fatura ${number} emitida`,
  InvoiceEdited: ({ invoice: number }) => `Fatura ${number} editada`,
  InvoiceReduced: ({ invoice: number }) => `Itens removidos da fatura ${number}`,
  InvoiceCancelled: ({ invoice: number }) => `Fatura ${number} cancelada`,
  InvoicePaid: ({ invoice: number }) => `Fatura ${number} paga`,
  LateFeeAdded: ({ invoice: number, fee }) => `Taxa de atraso de ${format.money(fee)} adicionada à fatura ${number}`,
  InvoiceDeferred: ({ invoice: number, due }) => `Vencimento da fatura ${number} prorrogado até ${format.day(due)}`,
  InvoiceResent: ({ invoice: number }) => `Fatura ${number} enviada de novo`,
  InvoiceWayChosen: ({ invoice: number, gateway }) =>
    gateway === "" ? `Fatura ${number} pode ser paga de qualquer forma` : `Fatura ${number} a ser paga via ${gateway}`,
  InvoiceReplaced: ({ invoice: number, by }) => `Fatura ${number} substituída por ${by}`,
  InvoiceHeld: ({ invoice: number, hold }) => `Fatura ${number} suspensa: ${vocabulary.hold[hold]}`,
  InvoiceReleased: ({ invoice: number }) => `Fatura ${number} não está mais suspensa`,
  InvoiceReopened: ({ invoice: number }) => `Fatura ${number} novamente em aberto`,
  CreditNoteIssued: ({ invoice: number, note, total }) =>
    `Nota de crédito ${note} de ${format.money(total)} emitida para a fatura ${number}`,
  DebitNoteIssued: ({ invoice: number, note, total }) =>
    `Nota de débito ${note} de ${format.money(total)} emitida para a fatura ${number}`,
  PaymentStruck: ({ invoice: number, amount, reference }) =>
    `Pagamento ${reference} de ${format.money(amount)} da fatura ${number} retirado dos registros`,
  NumberAdvanced: ({ document, number }) => `Próximo número definido: ${vocabulary.documentKind[document]} ${number}`,
  PaymentReceived: ({ invoice: number, amount, gateway, reference }) =>
    `${format.money(amount)} recebido para a fatura ${number} via ${gateway} (${reference})`,
  PaymentRefunded: ({ invoice: number, amount, reference }) =>
    `${format.money(amount)} do pagamento ${reference} da fatura ${number} reembolsado`,
  PaymentCredited: ({ invoice: number, amount, reference }) =>
    `${format.money(amount)} do pagamento ${reference} da fatura ${number} convertido em crédito`,
  PaymentBegun: ({ invoice: number, gateway, amount }) =>
    `Início do pagamento de ${format.money(amount)} da fatura ${number} via ${gateway}`,
  PaymentFailed: ({ invoice: number, gateway, reason }) =>
    `Falha no pagamento da fatura ${number} via ${gateway}: ${reason}`,
  ChargeFailed: ({ invoice: number, gateway, method, amount, reason }) =>
    `Falha na cobrança de ${format.money(amount)} da fatura ${number} via ${gateway}${method === "" ? "" : ` (${method})`}: ${reason}`,
  RefundFailed: ({ gateway, payment, refund, reason }) =>
    `Falha no reembolso ${refund} do pagamento ${payment} via ${gateway}: ${reason}`,
  MoneyReceived: ({ amount, gateway, reference }) =>
    `${format.money(amount)} recebidos sem fatura por ${gateway} (${reference})`,
  MoneyPaidOut: ({ amount, gateway, reference }) =>
    `${format.money(amount)} pagos ao cliente por ${gateway} (${reference})`,
  MoneyReturned: ({ amount, reference }) => `${format.money(amount)} do pagamento ${reference} sem fatura reembolsados`,
  MoneyStruck: ({ amount, reference }) => `${format.money(amount)} da transação ${reference} retirados dos registros`,
  TransactionEdited: ({ reference }) => `Transação ${reference} editada`,
  InvoicesGathered: ({ amount, invoices }) => `${invoices} reunidas em um único pagamento de ${format.money(amount)}`,
  PaymentMissing: ({ invoice: number }) => `O pagamento esperado da fatura ${number} não chegou a tempo`,
  CreditAdjusted: ({ amount, note }) => `Crédito ajustado em ${format.money(amount)}: ${note}`,
  StatementSent: ({ span }) => `Extrato de ${format.span(span)} enviado`,
  CustomerDataExported: ({ parts }) =>
    `Dados da conta exportados em um arquivo: ${format.list(Array.map(parts, (part) => vocabulary.dataPart[part]))}`,
  PayMethodKept: ({ label }) => `Forma de pagamento ${label} salva`,
  PayMethodPreferred: ({ label }) => `Forma de pagamento ${label} escolhida para pagamentos automáticos`,
  PayMethodRemoved: ({ label }) => `Forma de pagamento ${label} removida`,
  PayMethodChanged: ({ label }) => `Forma de pagamento ${label} alterada`,
  PayMethodLapsed: ({ label }) => `A forma de pagamento ${label} não pode mais ser cobrada e foi removida`,
  DisputeOpened: ({ reference, payment, amount }) =>
    `O cliente contesta ${format.money(amount)} do pagamento ${payment} (${reference})`,
  DisputeChanged: ({ reference, state }) => `Disputa ${reference}: ${vocabulary.disputeState[state]}`,
  DeliveryChanged: ({ correction, invoice: number, state }) =>
    correction === null
      ? `Fatura ${number} pelo Peppol: ${vocabulary.deliveryState[state]}`
      : `${vocabulary.documentKind[correction.kind]} ${correction.number} da fatura ${number} pelo Peppol: ${vocabulary.deliveryState[state]}`,
  DisputeAnswered: ({ reference, isSubmitted }) =>
    isSubmitted ? `Provas da disputa ${reference} enviadas` : `Provas da disputa ${reference} redigidas`,
  DisputeAccepted: ({ reference }) => `Desistência da disputa ${reference}`,
  OrderPlaced: ({ order }) => `Pedido ${order} feito`,
  OrderAccepted: ({ order }) => `Pedido ${order} aceito`,
  OrderCancelled: ({ order }) => `Pedido ${order} cancelado`,
  OrderMarkedFraud: ({ order }) => `Pedido ${order} marcado como fraude`,
  OrderReopened: ({ order }) => `Pedido ${order} devolvido para pendente`,
  OrderLabelled: ({ order, label }) =>
    label === null ? `Status do pedido ${order} retirado` : `Status “${label}” atribuído ao pedido ${order}`,
  OrderReferred: ({ order, affiliate }) => `Pedido ${order} atribuído ao afiliado ${affiliate}`,
  OrderNotReferred: ({ order }) => `Pedido ${order} sem afiliado atribuído`,
  OrderCredited: ({ invoice: number, order, amount }) =>
    `${format.money(amount)} da fatura ${number} convertido em crédito com o cancelamento do pedido ${order}`,
  ServiceEdited: ({ service }) => `Serviço ${service} editado`,
  ServicePasswordShown: ({ service }) => `Senha do serviço ${service} consultada`,
  ServiceFieldPasswordShown: ({ field, service }) => `Senha em “${field}” do serviço ${service} consultada`,
  MailboxMade: ({ service, address }) => `Caixa de e-mail ${address} criada para o serviço ${service}`,
  ServiceActed: ({ service, action }) =>
    ({
      create: `Serviço ${service} instalado`,
      suspend: `Serviço ${service} suspenso`,
      unsuspend: `Suspensão do serviço ${service} encerrada`,
      terminate: `Serviço ${service} excluído`,
      change: `Plano do serviço ${service} alterado no painel`,
      password: `Senha do serviço ${service} alterada`,
      login: `Acesso ao painel do serviço ${service}`,
      start: `Máquina do serviço ${service} iniciada`,
      shutdown: `Máquina do serviço ${service} desligada`,
      reboot: `Máquina do serviço ${service} reiniciada`,
      reinstall: `Máquina do serviço ${service} reinstalada`,
    })[action],
  CancellationRequested: ({ service, kind }) =>
    ({
      immediate: `Cancelamento imediato do serviço ${service} solicitado`,
      end_of_period: `Cancelamento do serviço ${service} ao fim do período solicitado`,
    })[kind],
  CancellationDismissed: ({ service }) => `Cancelamento do serviço ${service} descartado`,
  UsageLimitSet: ({ limit, service }) =>
    limit === null
      ? `Limite de uso do serviço ${service} removido`
      : `Uso do serviço ${service} limitado a ${format.money(limit)} por mês`,
  UsageReported: ({ service }) => `Uso do serviço ${service} informado`,
  DueDayMoved: ({ service, due }) => `Dias do serviço ${service} faturados até o novo vencimento, ${format.day(due)}`,
  UpgradeApplied: ({ service }) => `Plano do serviço ${service} alterado`,
  ServiceTakenOver: ({ service }) => `Serviço ${service} trazido do servidor`,
  ServiceLost: ({ service }) => `Serviço ${service} encerrado, pois o servidor não tem mais a conta`,
  ServiceCorrected: ({ service }) => `Serviço ${service} ajustado ao que diz o servidor`,
  ServiceEntered: ({ service }) => `Serviço ${service} cadastrado manualmente`,
  ServiceHandedOver: ({ service, from, to }) => `Serviço ${service} transferido de ${from} para ${to}`,
  PricesChanged: ({ of, count }) =>
    of === "Services"
      ? plural(format.count(count), {
          one: `Preço de ${format.number(count)} serviço alterado`,
          many: `Preços de ${format.number(count)} de serviços alterados`,
          other: `Preços de ${format.number(count)} serviços alterados`,
        })
      : plural(format.count(count), {
          one: `Preço de ${format.number(count)} domínio alterado`,
          many: `Preços de ${format.number(count)} de domínios alterados`,
          other: `Preços de ${format.number(count)} domínios alterados`,
        }),
  DomainEdited: ({ domain }) => `Domínio ${format.host(domain)} editado`,
  DomainEntered: ({ domain }) => `Domínio ${format.host(domain)} cadastrado manualmente`,
  DomainHandedOver: ({ domain, from, to }) => `Domínio ${format.host(domain)} transferido de ${from} para ${to}`,
  DomainActed: ({ domain, action }) =>
    ({
      register: `Domínio ${format.host(domain)} registrado`,
      transfer: `Transferência do domínio ${format.host(domain)} iniciada`,
      renew: `Domínio ${format.host(domain)} renovado`,
      sync: `Domínio ${format.host(domain)} sincronizado com o registrador`,
      nameservers: `Servidores de nomes do domínio ${format.host(domain)} alterados`,
      lock: `Domínio ${format.host(domain)} bloqueado contra transferência`,
      unlock: `Domínio ${format.host(domain)} desbloqueado para transferência`,
      authCode: `Código de transferência do domínio ${format.host(domain)} obtido`,
      contacts: `Contatos do domínio ${format.host(domain)} alterados`,
      verification: `Titular do domínio ${format.host(domain)} chamado a confirmar o e-mail`,
      records: `Registros DNS do domínio ${format.host(domain)} alterados`,
      forwards: `Encaminhamento de e-mails do domínio ${format.host(domain)} alterado`,
      idProtection: `Proteção de identidade do domínio ${format.host(domain)} definida`,
      hosts: `Servidores de nomes abaixo do domínio ${format.host(domain)} alterados`,
      release: `Domínio ${format.host(domain)} entregue a outro registrador`,
      removal: `Exclusão do domínio ${format.host(domain)} solicitada`,
    })[action],
  AutoRenewChanged: ({ domain, on }) =>
    `Renovação automática do domínio ${format.host(domain)} ${on ? "ativada" : "desativada"}`,
  DomainExtraOrdered: ({ domain, extra }) =>
    `${vocabulary.domainExtra[extra]}: pedido para o domínio ${format.host(domain)}`,
  DomainExtraEnded: ({ domain, endsOn, extra }) =>
    `${vocabulary.domainExtra[extra]} do domínio ${format.host(domain)} termina em ${format.day(endsOn)}`,
  AffiliateJoined: () => "Entrada no programa de afiliados",
  CommissionPaid: ({ amount }) => `${format.money(amount)} de comissão pago como crédito`,
  CommissionApproved: ({ amount }) => `Comissão de ${format.money(amount)} aprovada`,
  CommissionReversed: ({ amount }) => `Comissão de ${format.money(amount)} estornada`,
  CommissionSettled: ({ amount, reference }) =>
    `Pagamento de ${format.money(amount)} de comissão registrado (${reference})`,
  QuoteDelivered: ({ quote }) => `Orçamento ${quote} enviado`,
  QuoteAccepted: ({ quote, invoice: number }) => `Orçamento ${quote} aceito, fatura ${number}`,
  QuoteDeclined: ({ quote }) => `Orçamento ${quote} recusado`,
  CampaignMoved: ({ name, status }) => `Campanha “${name}”: ${vocabulary.campaignStatus[status]}`,
  QuoteHeld: ({ quote }) => `Orçamento ${quote} colocado em espera`,
  QuoteWithdrawn: ({ quote }) => `Orçamento ${quote} retirado`,
  ProjectCreated: ({ project }) => `Projeto “${project}” criado`,
  ProjectEdited: ({ changes, project }) =>
    `Projeto “${project}” editado: ${Array.join(Array.map(changes, projectChanged), "; ")}`,
  ProjectDeleted: ({ project }) => `Projeto “${project}” excluído`,
  TaskAdded: ({ project, projectTask: task }) => `Tarefa “${task}” adicionada ao projeto “${project}”`,
  TaskEdited: ({ project, projectTask: task }) => `Tarefa “${task}” do projeto “${project}” editada`,
  TaskDone: ({ project, projectTask: task }) => `Tarefa “${task}” do projeto “${project}” marcada como concluída`,
  TaskReopened: ({ project, projectTask: task }) =>
    `Tarefa “${task}” do projeto “${project}” marcada como não concluída`,
  TaskRemoved: ({ project, projectTask: task }) => `Tarefa “${task}” removida do projeto “${project}”`,
  TasksArranged: ({ project }) => `Tarefas do projeto “${project}” reordenadas`,
  TaskListTaken: ({ list, project }) => `Tarefas da lista “${list}” adicionadas ao projeto “${project}”`,
  TimerStarted: ({ project }) => `Cronômetro iniciado no projeto “${project}”`,
  TimerStopped: ({ minutes, project }) =>
    `Cronômetro parado no projeto “${project}” depois de ${format.minutes(minutes)}`,
  TimeEntered: ({ minutes, project }) => `${format.minutes(minutes)} de trabalho registrados no projeto “${project}”`,
  TimeEdited: ({ project }) => `Horas trabalhadas editadas no projeto “${project}”`,
  TimeRemoved: ({ project }) => `Horas trabalhadas removidas do projeto “${project}”`,
  TimeBilled: ({ amount, minutes, project }) =>
    `${format.minutes(minutes)} de trabalho do projeto “${project}” cobrados por ${format.money(amount)}`,
  ProjectFileAdded: ({ file, project }) => `${file} adicionado ao projeto “${project}”`,
  ProjectFileRemoved: ({ file, project }) => `${file} removido do projeto “${project}”`,
  ProjectNoted: ({ project }) => `Mensagem à equipe no projeto “${project}”`,
  ProjectMessaged: ({ project }) => `Mensagem ao cliente no projeto “${project}”`,
  ProjectTicketLinked: ({ project, ticket }) => `Chamado ${ticket} vinculado ao projeto “${project}”`,
  ProjectTicketUnlinked: ({ project, ticket }) => `Chamado ${ticket} desvinculado do projeto “${project}”`,
  ProjectInvoiceLinked: ({ invoice: number, project }) => `Fatura ${number} vinculada ao projeto “${project}”`,
  ProjectInvoiceUnlinked: ({ invoice: number, project }) => `Fatura ${number} desvinculada do projeto “${project}”`,
  MessageSent: ({ subject, customers }) =>
    `Mensagem “${subject}” enviada a ${plural(format.count(customers), {
      one: `${format.number(customers)} cliente`,
      many: `${format.number(customers)} de clientes`,
      other: `${format.number(customers)} clientes`,
    })}`,
  TicketOpened: ({ ticket }) => `Chamado ${ticket} aberto`,
  TicketReplied: ({ ticket }) => `Chamado ${ticket} respondido`,
  TicketNoted: ({ ticket }) => `Nota interna adicionada ao chamado ${ticket}`,
  TicketMailAdmitted: ({ sender, ticket }) => `E-mail de ${sender} aceito no chamado ${ticket}`,
  TicketMailDismissed: ({ sender, ticket }) => `E-mail de ${sender} descartado do chamado ${ticket}`,
  TicketEdited: ({ ticket, changes }) => `Chamado ${ticket} editado: ${Array.join(Array.map(changes, changed), "; ")}`,
  TicketFieldsChanged: ({ fields, ticket }) =>
    `Alteração de ${format.list(Array.map(fields, (name) => `“${name}”`))} no chamado ${ticket}`,
  TicketFieldPasswordShown: ({ field, ticket }) => `Senha em “${field}” no chamado ${ticket} consultada`,
  TicketDeleted: ({ ticket }) => `Chamado ${ticket} excluído`,
  TicketsMerged: ({ ticket, merged }) => `${format.list(merged)} unidos ao chamado ${ticket}`,
  TicketSplit: ({ ticket, into }) => `Mensagens do chamado ${ticket} movidas para o novo chamado ${into}`,
  TicketMessageEdited: ({ ticket }) => `Mensagem do chamado ${ticket} editada`,
  TicketMessageDeleted: ({ ticket }) => `Mensagem do chamado ${ticket} excluída`,
  TicketRuled: ({ rule, ticket }) => `Regra “${rule}” aplicada ao chamado ${ticket}`,
  TicketPlanned: ({ ticket }) => `Ação agendada para o chamado ${ticket}`,
  TicketPlanSettled: ({ state, ticket }) =>
    ({
      done: `Ação agendada executada no chamado ${ticket}`,
      dropped: `Ação agendada descartada no chamado ${ticket}`,
      failed: `Ação agendada falhou no chamado ${ticket}`,
    })[state],
  TicketJudged: ({ ticket }) => `Ajuda no chamado ${ticket} avaliada`,
  TicketClosed: ({ ticket }) => `Chamado ${ticket} encerrado`,
  AccountCreated: () => "Conta criada",
  AccountClosed: () => "Conta encerrada",
  CustomerErased: () => "Dados do cliente eliminados, os registros contábeis foram mantidos",
  CustomersMerged: ({ from }) => `Conta ${from} unida a esta`,
  AccountMarked: ({ status }) =>
    ({ active: "Marcou a conta como ativa", inactive: "Marcou a conta como inativa" })[status],
  AccountEntered: () => "Passagem para esta conta",
  AccountJoined: () => "Convite para a conta aceito",
  AccountLeft: () => "Saída da conta",
  OwnerChanged: ({ owner }) => `Conta transferida para ${owner}`,
  ProfileChanged: () => "Dados da conta alterados",
  TermChanged: ({ on, term }) =>
    on ? `Combinado com o cliente: ${vocabulary.term[term]}` : `Não vale mais: ${vocabulary.term[term]}`,
  GroupChanged: ({ group }) => (group === null ? "Cliente retirado do grupo" : `Cliente incluído no grupo ${group}`),
  FieldPasswordShown: ({ field }) => `Senha em “${field}” consultada`,
  PayerChanged: ({ payer }) =>
    payer === null ? "Faturas voltam a sair em nome do cliente" : `Faturas passam a sair em nome de ${payer}`,
  MailsChosen: () => "Escolheu quais e-mails receber",
  ReceivingChosen: () => "Escolheu como as faturas chegam",
  ConsentGiven: ({ words }) =>
    words === null ? "Quer receber novidades e ofertas" : `Quer receber novidades e ofertas: “${words}”`,
  ConsentWithdrawn: () => "Não quer mais receber novidades e ofertas",
  EmailChanged: ({ email }) => `Endereço de e-mail alterado para ${email}`,
  EmailVerified: () => "Endereço de e-mail confirmado",
  TaxIdConfirmed: ({ taxId }) => `Número ${taxId} confirmado pela autoridade fiscal`,
  TaxIdUnknown: ({ taxId }) => `Número ${taxId} desconhecido pela autoridade fiscal`,
  PasswordChanged: () => "Senha alterada",
  PersonConfirmed: () => "Identidade confirmada de novo",
  PasswordResetRequested: () => "Redefinição de senha solicitada",
  TotpEnabled: () => "Aplicativo autenticador configurado",
  TotpDisabled: () => "Aplicativo autenticador removido",
  PasskeyAdded: ({ name }) => `Chave de acesso ${name} adicionada`,
  PasskeyRemoved: ({ name }) => `Chave de acesso ${name} removida`,
  RecoveryCodesRenewed: () => "Novos códigos de recuperação criados",
  RecoveryCodeUsed: () => "Código de recuperação usado",
  SecondStepsRemoved: () => "Acesso em duas etapas removido",
  SignedIn: () => "Acesso à conta",
  SignInFailed: () => "Falha no acesso à conta",
  EntryLinkMade: ({ name }) => `Criou um link que conecta ${name}`,
  PhonePinMade: () => "Criou um PIN de telefone",
  IdentityConnected: ({ name }) => `Vinculou uma conta de ${name}`,
  IdentityDisconnected: ({ name }) => `Desvinculou a conta de ${name}`,
  ApplicationAllowed: ({ name }) => `Permitiu o aplicativo ${name}`,
  ApplicationWithdrawn: ({ name }) => `Revogou a permissão de ${name}`,
  ApplicationSecretRenewed: ({ name }) => `Deu um novo segredo a ${name}`,
  SigningKeyReplaced: () => "Substituiu a chave que assina para os aplicativos",
  PhonePinCompared: ({ isRight }) =>
    isRight ? "O PIN de telefone informado estava certo" : "O PIN de telefone informado estava errado",
  EntryLinksAllowed: ({ on }) => (on ? "Permitiu links que conectam" : "Recusou links que conectam"),
  MailsSwitched: ({ on }) => (on ? "Retomou o envio de e-mails" : "Suspendeu todos os e-mails"),
  MailReturned: ({ reason, recipient, subject }) => `E-mail “${subject}” para ${recipient} devolvido: ${reason}`,
  VisitorBlocked: ({ network }) =>
    `Acesso da equipe bloqueado por um tempo a partir de ${network} após tentativas demais sem sucesso`,
  ActingBegun: () => "Início de ações em nome do cliente",
  RecordSaved: ({ record, name }) => `Registro salvo: ${records[record]} “${name}”`,
  ServerSilent: ({ checks, name }) => `O servidor “${name}” não está mais disponível: ${asked(format, checks)}`,
  ServerAnswering: ({ checks, name }) => `O servidor “${name}” está disponível de novo: ${asked(format, checks)}`,
  ServerEntered: ({ name }) => `Login no painel do servidor “${name}”`,
  CertificateTrusted: ({ fingerprint, name }) =>
    `Certificado ${fingerprint} do servidor “${name}” marcado como confiável`,
  RecordDeleted: ({ record, name }) => `Registro excluído: ${records[record]} “${name}”`,
  TextReworded: ({ language, text }) => `Texto das páginas alterado (${endonyms[language]}): ${text}`,
  RecordsArranged: ({ record }) => `Ordem alterada: ${records[record]}`,
  PromotionCodesMade: ({ prefix, count }) =>
    `Criação de ${plural(format.count(count), { one: `${format.number(count)} código promocional`, many: `${format.number(count)} de códigos promocionais`, other: `${format.number(count)} códigos promocionais` })} com o prefixo ${prefix}`,
  PricesAdopted: ({ registrar, extensions }) =>
    `Preços de ${plural(format.count(extensions), { one: `${format.number(extensions)} extensão`, many: `${format.number(extensions)} de extensões`, other: `${format.number(extensions)} extensões` })} importados de ${registrar}`,
  ExtensionsChanged: ({ extensions }) =>
    `Alteração conjunta de ${plural(format.count(extensions), { one: `${format.number(extensions)} extensão`, many: `${format.number(extensions)} de extensões`, other: `${format.number(extensions)} extensões` })} de domínio`,
  UnionRulesAdded: ({ rules }) =>
    `${plural(format.count(rules), { one: `${format.number(rules)} regra de imposto adicionada`, many: `${format.number(rules)} de regras de imposto adicionadas`, other: `${format.number(rules)} regras de imposto adicionadas` })} para a União Europeia`,
  ExchangeRatesTaken: ({ day, pricesFollowed }) =>
    pricesFollowed
      ? `Adotou as taxas de câmbio do Banco Central Europeu de ${format.day(day)}, que os preços acompanharam`
      : `Adotou as taxas de câmbio do Banco Central Europeu de ${format.day(day)}`,
  TaxRateChanged: ({ before, country, rate }) =>
    `Alíquota alterada de ${format.rate(before)} para ${format.rate(rate)} (${format.country(country)})`,
  JobRetried: ({ task, subject }) => `Nova tentativa de tarefa com falha: ${vocabulary.task[task]} (${subject})`,
  WorkAssigned: ({ from, kind, subject, to }) => {
    const work = `${vocabulary.queueKind[kind]} (${subject})`;
    if (to === null)
      return from === null ? `Trabalho deixado para toda a equipe: ${work}` : `Trabalho retirado de ${from}: ${work}`;
    return from === null ? `Trabalho atribuído a ${to}: ${work}` : `Trabalho passado de ${from} para ${to}: ${work}`;
  },
  WorkScheduled: ({ dueOn, kind, subject }) =>
    dueOn === null
      ? `Prazo do trabalho removido: ${vocabulary.queueKind[kind]} (${subject})`
      : `Prazo do trabalho definido para ${format.day(dueOn)}: ${vocabulary.queueKind[kind]} (${subject})`,
  JobDismissed: ({ task, subject }) => `Tarefa com falha descartada: ${vocabulary.task[task]} (${subject})`,
  DailyWorkOrdered: ({ tasks }) =>
    tasks === null
      ? "Tarefas diárias iniciadas manualmente"
      : `Parte das tarefas diárias iniciada manualmente: ${dailyTasks(format, tasks)}`,
  HookTested: ({ hook }) => `Teste enviado pela notificação ${hook}`,
  DailyWorkDone: ({ failures, tasks }) => {
    const failed = plural(format.count(failures), {
      one: `${format.number(failures)} falha`,
      many: `${format.number(failures)} de falhas`,
      other: `${format.number(failures)} falhas`,
    });
    if (tasks === null)
      return failures === 0 ? "Tarefas diárias concluídas" : `Tarefas diárias concluídas com ${failed}`;
    return failures === 0
      ? `Parte das tarefas diárias concluída: ${dailyTasks(format, tasks)}`
      : `Parte das tarefas diárias concluída com ${failed}: ${dailyTasks(format, tasks)}`;
  },
  HostedLooksOrdered: ({ services }) =>
    `Nova verificação ${plural(format.count(services), { one: `do domínio de ${format.number(services)} serviço de hospedagem`, many: `dos domínios de ${format.number(services)} de serviços de hospedagem`, other: `dos domínios de ${format.number(services)} serviços de hospedagem` })} solicitada`,
  FileHomeChanged: ({ fileKind, store }) =>
    `Local dos arquivos alterado: ${vocabulary.fileKind[fileKind]} → ${store ?? "este servidor"}`,
  FilesMoved: ({ fileKind, files }) =>
    `${plural(format.count(files), { one: `${format.number(files)} arquivo movido`, many: `${format.number(files)} de arquivos movidos`, other: `${format.number(files)} arquivos movidos` })}: ${vocabulary.fileKind[fileKind]}`,
  BackupsPlanned: ({ keepDays, where }) =>
    where === null
      ? "Backups diários desativados"
      : `Backups diários vão para ${where}, guardados por ${plural(format.count(keepDays), { one: `${format.number(keepDays)} dia`, many: `${format.number(keepDays)} de dias`, other: `${format.number(keepDays)} dias` })}`,
  BackupKeyMade: () => "Nova chave criada para entrar no servidor de backup",
  BackupMade: ({ name, size }) => `Backup feito: ${name} (${format.fileSize(size)})`,
  BackupTaken: ({ name }) => `Backup baixado: ${name}`,
  VersionChanged: ({ backup, from, to }) =>
    `${from === null ? `Plugins do wsctl ${to} atualizados` : `wsctl atualizado de ${from} para ${to}`}. Antes disso, foi feito o backup ${backup}`,
  NoteAdded: ({ sticky }) => (sticky ? "Nota fixada adicionada" : "Nota adicionada"),
  NoteEdited: ({ sticky }) => (sticky ? "Nota fixada alterada" : "Nota alterada"),
  NoteRemoved: () => "Nota removida",
  AccountFileAdded: ({ shared, title }) =>
    shared ? `Arquivo “${title}” compartilhado com o cliente` : `Arquivo “${title}” guardado`,
  AccountFileChanged: ({ shared, title }) =>
    shared
      ? `Arquivo “${title}” alterado, visível para o cliente`
      : `Arquivo “${title}” alterado, visível só para a equipe`,
  AccountFileRemoved: ({ title }) => `Arquivo “${title}” removido`,
  TicketBilled: ({ amount, description, ticket }) =>
    `${format.money(amount)} cobrados por “${description}” no chamado ${ticket}`,
});

export const serverFields: Messages["serverFields"] = {
  firstPrefix: "Prefixo do primeiro servidor de nomes",
  secondPrefix: "Prefixo do segundo servidor de nomes",
  prefixHint: "Como ns1, que com o nome do host server1.example.com resulta em ns1.example.com.",
};

export const installation: Messages["installation"] = {
  full: "Acesso total",
  support: "Suporte",
  billing: "Financeiro",
  onHold: "Em espera",
  inProgress: "Em andamento",
  notSetUp: "O wsctl está em execução, mas ainda não foi configurado. O link para isso está na saída do servidor.",
};

export const event: Messages["event"] = {
  customer: "Cliente",
  subject: "Assunto",
  department: "Departamento",
  assignee: "Responsável",
  product: "Produto",
  domain: "Domínio",
  total: "Total",
  status: "Status",
  open: "Abrir no wsctl",
};

export const handWork: Messages["handWork"] = {
  subject: (action, service) =>
    ({
      create: `A configurar: ${service}`,
      suspend: `A suspender: ${service}`,
      unsuspend: `A reativar: ${service}`,
      terminate: `A excluir: ${service}`,
      change: `A alterar: ${service}`,
    })[action],
  note: "Este serviço não tem painel, então o wsctl não fez isso em nenhum servidor. Faça manualmente como indica a página do serviço e depois responda ao cliente ou feche o ticket.",
};
