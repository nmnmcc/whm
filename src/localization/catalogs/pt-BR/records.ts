import { Array } from "effect";

import type { ProjectChange, RecordKind, TicketChange } from "#domain/Activity";
import type { DailyTask } from "#domain/DailyWork";
import { endonyms } from "#domain/Language";
import type { ContactPermission, ServerCheck, SignInNotice, SignInWay } from "#domain/Vocabulary";
import { outlineOf } from "#domain/Zone";

import type { Format } from "../../Format.ts";
import { listed } from "../../Listed.ts";
import type { Messages } from "../../Messages.ts";
import { type Count, pluralOf } from "../../Plural.ts";
import { vocabulary } from "./vocabulary.ts";

const plural = pluralOf("pt-BR");
const years = (n: Count) => plural(n, { one: `${n.text} ano`, many: `${n.text} de anos`, other: `${n.text} anos` });

export const device: Messages["device"] = ({ browser, system }) =>
  browser === null || system === null ? (browser ?? system ?? "Dispositivo desconhecido") : `${browser} no ${system}`;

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
  unused: (name) => `${name}, dias não utilizados`,
  promotion: (code, name) => `Promoção ${code} – ${name}`,
  registration: (domain, n) => `Registro de ${domain} por ${years(n)}`,
  transfer: (domain, n) => `Transferência de ${domain}, com extensão de ${years(n)}`,
  renewal: (domain, n) => `Renovação de ${domain} por ${years(n)}`,
  forYears: {
    register: (n) => `Registro, ${years(n)}`,
    transfer: (n) => `Transferência, com extensão de ${years(n)}`,
  },
  change: (from, to) => `Mudança de ${from} para ${to}`,
  changedOptions: (name) => `Alteração das opções de ${name}`,
  priceThen: (price, cycle) => `Preço depois: ${price}, ${cycle}`,
  serviceGoesOn: (name) => `Renovação: ${name}`,
  domainGoesOn: "Renovação",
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
  taxIdConfirmed: "Número de IVA confirmado, autoliquidação do IVA",
  paidLate: "Pagamento em atraso",
  neverPaid: "Não paga",
  waived: "Restante dispensado",
  serviceEnds: "Serviço não continuado",
  handedOver: "Transferido para outro cliente",
  paused: "Não cobrado durante uma suspensão",
  notRenewed: "Domínio não renovado",
  extraEnds: "Adicional do domínio encerrado",
  changeWithdrawn: "Alteração retirada",
  orderWithdrawn: "Pedido cancelado",
};

export const suspension: Messages["suspension"] = {
  Overdue: () => "Pagamento em atraso",
  WithParent: () => "Serviço principal suspenso",
  Limit: () => "Limite de uso deste mês atingido",
  Staff: ({ note }) => (note === "" ? "Decisão da equipe" : note),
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
  PayoutRequested: () => "A pagar em uma conta bancária",
  PayoutReturned: () => "Pagamento não realizado",
  Imported: () => "Trazido do sistema anterior",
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
  block: "regra de bloqueio",
  trustedNetwork: "rede permitida",
  identity_provider: "serviço de acesso",
  captcha: "proteção contra robôs",
  application: "aplicativo",
  accessPoint: "ponto de acesso Peppol",
  authority: "autoridade fiscal",
  staffNote: "nota",
  calendarEvent: "evento",
  campaign: "campanha",
  cannedReply: "resposta pronta",
  category: "categoria",
  contact: "contato",
  currency: "moeda",
  customer: "cliente",
  customerGroup: "grupo de clientes",
  department: "departamento",
  dispatch: "envio regular",
  domain: "domínio",
  followUp: "mensagem de acompanhamento",
  extensionCategory: "categoria de extensões",
  field: "campo personalizado",
  download: "arquivo para baixar",
  export: "exportação",
  gateway: "provedor de pagamento",
  hook: "notificação",
  mailAccount: "conta de e-mail",
  mailFilter: "filtro de e-mails",
  networkIssue: "incidente de rede",
  optionGroup: "grupo de opções",
  order: "pedido",
  plugin: "plugin",
  picture: "imagem",
  product: "produto",
  productGroup: "grupo de produtos",
  projectStatus: "status de projetos",
  promotion: "promoção",
  quote: "orçamento",
  registrar: "registrador",
  role: "função",
  savedView: "visualização",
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
  user: "pessoa",
};

const dailyTasks = ({ list }: Format, tasks: ReadonlyArray<DailyTask>): string =>
  list(Array.map(tasks, (task) => vocabulary.dailyTask[task]));

/** Where a server is asked whether it works. */
const asked = ({ list }: Format, checks: ReadonlyArray<ServerCheck>): string =>
  list(Array.map(checks, (check) => vocabulary.serverPart[check]));

/** With what somebody signed in, if that is known. */
const signedInWith = ({ list }: Format, ways: ReadonlyArray<SignInWay>): string =>
  Array.isReadonlyArrayEmpty(ways) ? "" : ` (${list(Array.map(ways, (way) => vocabulary.signInWay[way]))})`;

/** What somebody has mails about that concerns how they sign in. */
const noticed = ({ list }: Format, notices: ReadonlyArray<SignInNotice>): string =>
  Array.isReadonlyArrayEmpty(notices)
    ? "nenhum"
    : list(Array.map(notices, (notice) => vocabulary.signInNotice[notice]));

const allowed = (format: Format, permissions: ReadonlyArray<ContactPermission>) =>
  format.list(Array.map(permissions, (each) => vocabulary.contactPermission[each]));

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
  LateFeeAdded: ({ invoice: number, fee }) => `Multa por atraso de ${format.money(fee)} adicionada à fatura ${number}`,
  InvoiceDeferred: ({ invoice: number, due }) => `Vencimento da fatura ${number} prorrogado até ${format.day(due)}`,
  InvoiceResent: ({ invoice: number }) => `Fatura ${number} enviada de novo`,
  InvoiceWayChosen: ({ invoice: number, gateway }) =>
    gateway === ""
      ? `Provedor de pagamento da fatura ${number} retirado`
      : `Provedor de pagamento da fatura ${number} definido: ${gateway}`,
  InvoiceReplaced: ({ invoice: number, by }) => `Fatura ${number} substituída por ${by}`,
  InvoiceHeld: ({ invoice: number, hold }) => `Fatura ${number} suspensa: ${vocabulary.hold[hold]}`,
  InvoiceReleased: ({ invoice: number }) => `Suspensão da fatura ${number} encerrada`,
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
  BankStatementRead: ({ account, count }) =>
    plural(format.count(count), {
      one: `Extrato bancário de ${account} importado: ${format.number(count)} recebimento novo`,
      many: `Extrato bancário de ${account} importado: ${format.number(count)} de recebimentos novos`,
      other: `Extrato bancário de ${account} importado: ${format.number(count)} recebimentos novos`,
    }),
  BankEntriesIgnored: ({ count }) =>
    plural(format.count(count), {
      one: `${format.number(count)} recebimento bancário ignorado`,
      many: `${format.number(count)} de recebimentos bancários ignorados`,
      other: `${format.number(count)} recebimentos bancários ignorados`,
    }),
  BankEntriesReopened: ({ count }) =>
    plural(format.count(count), {
      one: `${format.number(count)} recebimento bancário reaberto`,
      many: `${format.number(count)} de recebimentos bancários reabertos`,
      other: `${format.number(count)} recebimentos bancários reabertos`,
    }),
  InvoicesGathered: ({ amount, invoices }) => `${invoices} reunidas em um único pagamento de ${format.money(amount)}`,
  PaymentLinkMade: ({ amount, invoices, recipient, until }) =>
    recipient === null
      ? `Link de pagamento de ${invoices} criado: ${format.money(amount)}, válido até ${format.day(until)}`
      : `Link de pagamento de ${invoices} enviado a ${recipient}: ${format.money(amount)}, válido até ${format.day(until)}`,
  PaymentLinkWithdrawn: ({ invoices, recipient }) =>
    recipient === null
      ? `Link de pagamento de ${invoices} cancelado`
      : `Link de pagamento de ${invoices} enviado a ${recipient} cancelado`,
  MethodLinkSent: ({ recipient, until }) =>
    `Link para adicionar forma de pagamento enviado a ${recipient}, válido até ${format.day(until)}`,
  MethodLinkWithdrawn: ({ recipient }) => `Link para adicionar forma de pagamento enviado a ${recipient} cancelado`,
  PaymentReminded: ({ amount, invoices }) => `Lembrete enviado de ${invoices}: ${format.money(amount)} a pagar`,
  PaymentMissing: ({ invoice: number }) => `Pagamento esperado da fatura ${number} não recebido a tempo`,
  CreditAdjusted: ({ amount, note }) => `Crédito ajustado em ${format.money(amount)}: ${note}`,
  StatementSent: ({ span }) => `Extrato de ${format.span(span)} enviado`,
  StatementSendingChosen: ({ every }) =>
    every === null
      ? "Extratos da conta não são mais enviados"
      : every === "monthly"
        ? "Extratos da conta enviados todo mês"
        : "Extratos da conta enviados todo trimestre",
  CustomerDataExported: ({ parts }) =>
    `Dados da conta exportados: ${format.list(Array.map(parts, (part) => vocabulary.dataPart[part]))}`,
  PayMethodKept: ({ label }) => `Forma de pagamento ${label} salva`,
  PayMethodsArranged: ({ methods }) => `As formas de pagamento são cobradas nesta ordem: ${format.list(methods)}`,
  ChargingChosen: () => "Cobrança automática das faturas alterada",
  PayMethodRemoved: ({ label }) => `Forma de pagamento ${label} excluída`,
  PayMethodChanged: ({ label }) => `Forma de pagamento ${label} alterada`,
  PayMethodLapsed: ({ label }) => `Forma de pagamento ${label} excluída: cobrança não é mais possível`,
  DisputeOpened: ({ reference, payment, amount }) =>
    `${format.money(amount)} do pagamento ${payment} contestado pelo cliente (${reference})`,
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
  OrderCancelled: ({ cause, order }) =>
    cause === undefined ? `Pedido ${order} cancelado` : `Pedido ${order} cancelado: ${vocabulary.refusalReason[cause]}`,
  OrderMarkedFraud: ({ order }) => `Pedido ${order} marcado como fraude`,
  OrderReopened: ({ order }) => `Pedido ${order} devolvido para pendente`,
  OrderNoted: ({ order }) => `Observações do pedido ${order} alteradas`,
  OrderLabelled: ({ order, label }) =>
    label === null ? `Etiqueta retirada do pedido ${order}` : `Etiqueta “${label}” atribuída ao pedido ${order}`,
  OrderLabelsSaved: ({ labels }) =>
    Array.isReadonlyArrayEmpty(labels)
      ? "Todas as etiquetas de pedido excluídas"
      : `Etiquetas de pedido alteradas: ${format.list(labels)}`,
  OrderReferred: ({ order, affiliate }) => `Pedido ${order} atribuído ao afiliado ${affiliate}`,
  OrderNotReferred: ({ order }) => `Afiliado retirado do pedido ${order}`,
  OrderCredited: ({ invoice: number, order, amount }) =>
    `${format.money(amount)} da fatura ${number} convertido em crédito: pedido ${order} cancelado`,
  ServiceEdited: ({ service }) => `Serviço ${service} editado`,
  ServicePasswordShown: ({ service }) => `Senha do serviço ${service} consultada`,
  ServiceFieldPasswordShown: ({ field, service }) => `Senha em “${field}” do serviço ${service} consultada`,
  MailboxMade: ({ service, address }) => `Caixa de e-mail ${address} criada para o serviço ${service}`,
  MailboxChanged: ({ service, address }) => `Caixa de e-mail ${address} do serviço ${service} alterada`,
  MailboxRemoved: ({ service, address }) => `Caixa de e-mail ${address} do serviço ${service} excluída`,
  SiteForwardsChanged: ({ service }) => `Encaminhamentos de e-mail do serviço ${service} alterados`,
  SiteBackupOrdered: ({ service }) => `Backup do serviço ${service} solicitado`,
  SiteBackupFailed: ({ service }) => `Falha no backup do serviço ${service}`,
  SiteRestoreOrdered: ({ madeAt, service }) =>
    `Restauração do serviço ${service} a partir do backup de ${format.moment(madeAt)} solicitada`,
  SiteRestored: ({ madeAt, service }) => `Serviço ${service} restaurado a partir do backup de ${format.moment(madeAt)}`,
  SiteRestoreFailed: ({ madeAt, service }) =>
    `Falha ao restaurar o serviço ${service} a partir do backup de ${format.moment(madeAt)}`,
  UnmatchedMailChanged: ({ service }) =>
    `Destino dos e-mails para endereços desconhecidos do serviço ${service} alterado`,
  AddressNamed: ({ address, name, service }) =>
    name === null
      ? `DNS reverso de ${address} do serviço ${service} redefinido`
      : `DNS reverso de ${address} do serviço ${service} definido como ${name}`,
  ServiceActed: ({ service, action }) =>
    ({
      create: `Serviço ${service} instalado`,
      suspend: `Serviço ${service} suspenso`,
      unsuspend: `Serviço ${service} reativado`,
      terminate: `Serviço ${service} excluído`,
      change: `Plano do serviço ${service} alterado no painel`,
      password: `Senha do serviço ${service} alterada`,
      login: `Acesso ao painel do serviço ${service}`,
      start: `Máquina do serviço ${service} iniciada`,
      shutdown: `Máquina do serviço ${service} desligada`,
      reboot: `Máquina do serviço ${service} reiniciada`,
      reinstall: `Máquina do serviço ${service} reinstalada`,
    })[action],
  ForwardConsentAsked: ({ to }) => `Consentimento para encaminhar e-mails pedido a ${to}`,
  ForwardConsentGiven: ({ by }) => `${by} aceitou o encaminhamento de e-mails`,
  ForwardConsentDeclined: ({ by }) => `${by} recusou o encaminhamento de e-mails`,
  PassGiven: ({ service, to, until }) =>
    `Link do painel de controle de ${service} enviado a ${to}, válido até ${format.moment(until)}`,
  PassWithdrawn: ({ service, to }) => `Acesso de ${to} ao painel de controle de ${service} encerrado`,
  PassUsed: ({ by, service }) => `Acesso ao painel de controle de ${service} com o link enviado a ${by}`,
  CancellationRequested: ({ endsOn, service }) => `Término do serviço ${service} definido para ${format.day(endsOn)}`,
  CancellationDismissed: ({ service }) => `Cancelamento do serviço ${service} retirado`,
  UsageLimitSet: ({ limit, service }) =>
    limit === null
      ? `Limite de uso do serviço ${service} removido`
      : `Uso do serviço ${service} limitado a ${format.money(limit)} por mês`,
  UsageReported: ({ service }) => `Uso do serviço ${service} informado`,
  DueDayMoved: ({ service, due }) => `Serviço ${service} faturado até o novo vencimento, ${format.day(due)}`,
  UpgradeApplied: ({ service }) => `Plano do serviço ${service} alterado`,
  ChangePlanned: ({ service, startsOn }) =>
    `Outro plano previsto para o serviço ${service} a partir de ${format.day(startsOn)}`,
  ChangeWithdrawn: ({ service }) => `Alteração do serviço ${service} retirada`,
  ServiceTakenOver: ({ service }) => `Serviço ${service} trazido do servidor`,
  ServiceLost: ({ service }) => `Serviço ${service} encerrado: sem conta no servidor`,
  ServiceCorrected: ({ service }) => `Serviço ${service} ajustado ao servidor`,
  ServiceEntered: ({ service }) => `Serviço ${service} cadastrado manualmente`,
  ServiceHandedOver: ({ service, from, to }) => `Serviço ${service} transferido de ${from} para ${to}`,
  PricesChanged: ({ of, count, day }) =>
    of === "Services"
      ? plural(format.count(count), {
          one: `Novo preço de ${format.number(count)} serviço a partir de ${format.day(day)} programado`,
          many: `Novos preços de ${format.number(count)} de serviços a partir de ${format.day(day)} programados`,
          other: `Novos preços de ${format.number(count)} serviços a partir de ${format.day(day)} programados`,
        })
      : plural(format.count(count), {
          one: `Novo preço de ${format.number(count)} domínio a partir de ${format.day(day)} programado`,
          many: `Novos preços de ${format.number(count)} de domínios a partir de ${format.day(day)} programados`,
          other: `Novos preços de ${format.number(count)} domínios a partir de ${format.day(day)} programados`,
        }),
  PriceChangeWithdrawn: ({ of, count, day }) =>
    of === "Services"
      ? plural(format.count(count), {
          one: `Novo preço de ${format.number(count)} serviço a partir de ${format.day(day)} retirado`,
          many: `Novos preços de ${format.number(count)} de serviços a partir de ${format.day(day)} retirados`,
          other: `Novos preços de ${format.number(count)} serviços a partir de ${format.day(day)} retirados`,
        })
      : plural(format.count(count), {
          one: `Novo preço de ${format.number(count)} domínio a partir de ${format.day(day)} retirado`,
          many: `Novos preços de ${format.number(count)} de domínios a partir de ${format.day(day)} retirados`,
          other: `Novos preços de ${format.number(count)} domínios a partir de ${format.day(day)} retirados`,
        }),
  DomainEdited: ({ domain }) => `Domínio ${format.host(domain)} editado`,
  TransferPrepared: ({ domain }) => `Código de transferência de ${format.host(domain)} informado`,
  DomainEntered: ({ domain }) => `Domínio ${format.host(domain)} cadastrado manualmente`,
  DomainHandedOver: ({ domain, from, to }) => `Domínio ${format.host(domain)} transferido de ${from} para ${to}`,
  DomainOffered: ({ domain, to, until }) => `Domínio ${format.host(domain)} oferecido a ${to} até ${format.day(until)}`,
  DomainOfferWithdrawn: ({ domain, to }) => `Oferta do domínio ${format.host(domain)} a ${to} retirada`,
  DomainOfferDeclined: ({ domain, to }) => `Oferta do domínio ${format.host(domain)} recusada: ${to}`,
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
      sign: `DNSSEC de ${format.host(domain)} ativado`,
      unsign: `DNSSEC de ${format.host(domain)} desativado`,
      release: `Domínio ${format.host(domain)} entregue a outro registrador`,
      removal: `Exclusão do domínio ${format.host(domain)} solicitada`,
    })[action],
  ZoneChanged: ({ domain, ...change }) => {
    const { named, way } = outlineOf(change);
    const what = listed(format, named);
    return {
      added: `Registros DNS do domínio ${format.host(domain)} criados: ${what}`,
      removed: `Registros DNS do domínio ${format.host(domain)} excluídos: ${what}`,
      changed: `Registros DNS do domínio ${format.host(domain)} alterados: ${what}`,
    }[way];
  },
  AutoRenewChanged: ({ domain, on }) =>
    `Renovação automática do domínio ${format.host(domain)} ${on ? "ativada" : "desativada"}`,
  DomainExtraOrdered: ({ domain, extra }) =>
    `${vocabulary.domainExtra[extra]}: pedido para o domínio ${format.host(domain)}`,
  DomainExtraEnded: ({ domain, endsOn, extra }) =>
    `${vocabulary.domainExtra[extra]} do domínio ${format.host(domain)} termina em ${format.day(endsOn)}`,
  DomainsDiffer: ({ domains }) =>
    `Diferenças encontradas nos registradores: ${plural(format.count(domains), { one: `${format.number(domains)} domínio`, many: `${format.number(domains)} de domínios`, other: `${format.number(domains)} domínios` })}`,
  AffiliateJoined: () => "Entrada no programa de afiliados",
  AffiliateCodeChanged: ({ from, to }) => `Código de afiliado alterado de ${from} para ${to}`,
  PayoutRequested: ({ account, amount, kind }) =>
    `Pagamento de ${format.money(amount)} para a conta bancária ${account.ending} solicitado (${vocabulary.payoutSource[kind]})`,
  PayoutWithdrawn: ({ amount }) => `Solicitação de pagamento de ${format.money(amount)} retirada`,
  PayoutDeclined: ({ amount, reason }) => `Pagamento de ${format.money(amount)} recusado: ${reason}`,
  CommissionPaid: ({ amount }) => `Comissão de ${format.money(amount)} paga como crédito`,
  CommissionApproved: ({ amount }) => `Comissão de ${format.money(amount)} aprovada`,
  CommissionReversed: ({ amount }) => `Comissão de ${format.money(amount)} estornada`,
  CommissionSettled: ({ amount, reference }) =>
    `Pagamento de ${format.money(amount)} de comissão registrado (${reference})`,
  BillableAdded: ({ billable }) => `Item a faturar “${billable}” adicionado`,
  BillableEdited: ({ billable, cost }) =>
    cost === null
      ? `Item a faturar “${billable}” alterado`
      : `Item a faturar “${billable}” alterado: ${format.money(cost.before)} → ${format.money(cost.after)}`,
  BillableStopped: ({ billable }) => `Item a faturar “${billable}” encerrado`,
  BillableDeleted: ({ billable }) => `Item a faturar “${billable}” excluído`,
  QuoteDelivered: ({ quote }) => `Orçamento ${quote} enviado`,
  QuoteMade: ({ quote, recipient, until }) =>
    recipient === null
      ? `Orçamento ${quote} feito para titular da conta, válido até ${format.day(until)}`
      : `Orçamento ${quote} enviado a ${recipient}, válido até ${format.day(until)}`,
  QuoteMessaged: ({ quote }) => `Mensagem sobre o orçamento ${quote}`,
  QuoteChangeRequested: ({ quote }) => `Alteração do orçamento ${quote} solicitada`,
  QuoteRenewalRequested: ({ quote }) => `Orçamento ${quote} solicitado novamente`,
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
  TaskRemoved: ({ project, projectTask: task }) => `Tarefa “${task}” do projeto “${project}” excluída`,
  TasksArranged: ({ project }) => `Tarefas do projeto “${project}” reordenadas`,
  TaskListTaken: ({ list, project }) => `Tarefas da lista “${list}” adicionadas ao projeto “${project}”`,
  TimerStarted: ({ project }) => `Cronômetro iniciado no projeto “${project}”`,
  TimerStopped: ({ minutes, project }) =>
    `Cronômetro parado no projeto “${project}” depois de ${format.minutes(minutes)}`,
  TimeEntered: ({ minutes, project }) => `${format.minutes(minutes)} de trabalho registrados no projeto “${project}”`,
  TimeEdited: ({ project }) => `Horas trabalhadas editadas no projeto “${project}”`,
  TimeRemoved: ({ project }) => `Horas trabalhadas excluídas do projeto “${project}”`,
  TimeBilled: ({ amount, minutes, project }) =>
    `${format.minutes(minutes)} de trabalho do projeto “${project}” cobrados por ${format.money(amount)}`,
  ProjectFileAdded: ({ file, project }) => `${file} adicionado ao projeto “${project}”`,
  ProjectFileRemoved: ({ file, project }) => `${file} excluído do projeto “${project}”`,
  ProjectNoted: ({ project }) => `Mensagem à equipe no projeto “${project}”`,
  ProjectMessaged: ({ project }) => `Mensagem ao cliente no projeto “${project}”`,
  ProjectAnswered: ({ project }) => `Mensagem no projeto “${project}”`,
  TaskConfirmed: ({ project, projectTask: task }) => `Tarefa “${task}” do projeto “${project}” confirmada`,
  TaskReturned: ({ project, projectTask: task }) => `Tarefa “${task}” do projeto “${project}” devolvida`,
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
  TicketMailDismissed: ({ sender, ticket }) => `E-mail de ${sender} recusado no chamado ${ticket}`,
  TicketEdited: ({ ticket, changes }) => `Chamado ${ticket} editado: ${Array.join(Array.map(changes, changed), "; ")}`,
  TicketFieldsChanged: ({ fields, ticket }) =>
    `Alteração de ${format.list(Array.map(fields, (name) => `“${name}”`))} no chamado ${ticket}`,
  TicketFieldPasswordShown: ({ field, ticket }) => `Senha em “${field}” no chamado ${ticket} consultada`,
  TicketDeleted: ({ ticket }) => `Chamado ${ticket} excluído`,
  TicketsMerged: ({ ticket, merged }) => `${format.list(merged)} unidos ao chamado ${ticket}`,
  TicketSplit: ({ ticket, into }) => `Mensagens do chamado ${ticket} movidas para o novo chamado ${into}`,
  TicketRedacted: ({ ticket }) => `Texto do chamado ${ticket} tarjado`,
  TicketMessageDeleted: ({ ticket }) => `Mensagem do chamado ${ticket} excluída`,
  TicketRuled: ({ rule, ticket }) => `Regra “${rule}” aplicada ao chamado ${ticket}`,
  TicketPlanned: ({ ticket }) => `Ação agendada para o chamado ${ticket}`,
  TicketPlanSettled: ({ state, ticket }) =>
    ({
      done: `Ação agendada executada no chamado ${ticket}`,
      dropped: `Ação agendada cancelada no chamado ${ticket}`,
      failed: `Ação agendada falhou no chamado ${ticket}`,
    })[state],
  TicketJudged: ({ ticket }) => `Suporte no chamado ${ticket} avaliado`,
  TicketLinkSent: ({ ticket }) => `Novo link do chamado ${ticket} enviado`,
  TicketsClaimed: ({ tickets }) => `Chamados anteriores à conta assumidos: ${format.list(tickets)}`,
  TicketClosed: ({ ticket }) => `Chamado ${ticket} encerrado`,
  TicketReopened: ({ ticket }) => `Chamado ${ticket} reaberto`,
  AccountCreated: () => "Conta criada",
  AccountClosed: () => "Conta encerrada",
  ClosurePlanned: ({ closesOn, erasesOn }) =>
    erasesOn === null
      ? `Encerramento da conta marcado para ${format.day(closesOn)}`
      : `Encerramento da conta marcado para ${format.day(closesOn)}; dados eliminados em ${format.day(erasesOn)}`,
  ClosureWithdrawn: () => "Encerramento da conta desmarcado",
  ErasurePlanned: ({ day }) =>
    day === null ? "Data de eliminação do cliente retirada" : `Eliminação do cliente marcada para ${format.day(day)}`,
  CustomerErased: () => "Dados do cliente excluídos; registros contábeis mantidos",
  CustomersMerged: ({ from }) => `Conta ${from} unida a esta`,
  CustomersSplit: ({ from }) => `Conta separada novamente de ${from}`,
  DuplicateIgnored: () => "Marcado como cliente diferente de outra conta",
  DuplicateRestored: () => "Listado de novo como possível duplicata de outra conta",
  AccountMarked: ({ status }) =>
    ({ active: "Cliente marcado como ativo", inactive: "Cliente marcado como inativo" })[status],
  AccountEntered: () => "Passagem para esta conta",
  AccountJoined: () => "Convite para a conta aceito",
  AccountLeft: () => "Saída da conta",
  InvitationDeclined: ({ name }) => `Convite recusado: ${name}`,
  InvitationWanted: ({ name }) => `Novo convite pedido: ${name}`,
  PermissionsRequested: ({ name, permissions }) => `Permissões pedidas por ${name}: ${allowed(format, permissions)}`,
  PermissionsGranted: ({ name, permissions, until }) =>
    until === null
      ? `Permissões concedidas a ${name}: ${allowed(format, permissions)}`
      : `Permissões concedidas a ${name} até ${format.instant(until)}: ${allowed(format, permissions)}`,
  PermissionsDeclined: ({ name }) => `Permissões recusadas a ${name}`,
  PermissionsEnded: ({ name }) => `Permissões temporárias de ${name} encerradas`,
  AccountOffered: ({ name, until }) => `Conta oferecida a ${name} até ${format.day(until)}`,
  OfferWithdrawn: ({ name }) => `Oferta da conta a ${name} retirada`,
  OfferDeclined: ({ name }) => `Oferta da conta recusada: ${name}`,
  OwnerChanged: ({ owner }) => `Conta transferida para ${owner}`,
  ProfileChanged: ({ parts }) =>
    parts === undefined
      ? "Dados da conta alterados"
      : `Dados da conta alterados: ${format.list(Array.map(parts, (part) => vocabulary.profileField[part]))}`,
  TermChanged: ({ on, term }) =>
    on ? `Condição combinada: ${vocabulary.term[term]}` : `Condição retirada: ${vocabulary.term[term]}`,
  GroupChanged: ({ group }) => (group === null ? "Cliente retirado do grupo" : `Cliente incluído no grupo ${group}`),
  FieldPasswordShown: ({ field }) => `Senha em “${field}” consultada`,
  PayerChanged: ({ payer }) => (payer === null ? "Faturas de novo em nome do cliente" : `Faturas em nome de ${payer}`),
  MailsChosen: () => "E-mails a receber alterados",
  CreditUseChosen: ({ isAutomatic }) =>
    isAutomatic ? "O crédito é usado em novas faturas" : "O crédito não é mais usado em novas faturas",
  ReceivingChosen: () => "Forma de receber as faturas alterada",
  ConsentGiven: ({ choice, words }) => {
    const said =
      choice === "all"
        ? "Consentimento para novidades e ofertas"
        : "Consentimento para novidades e ofertas uma vez por trimestre";
    return words === null ? said : `${said}: “${words}”`;
  },
  ConsentWithdrawn: () => "Consentimento para novidades e ofertas retirado",
  EmailChanged: ({ email }) => `Endereço de e-mail alterado para ${email}`,
  EmailChangeRequested: ({ email }) => `Alteração do endereço de e-mail para ${email} pedida`,
  EmailRestored: ({ email }) => `Endereço de e-mail ${email} recuperado`,
  EmailVerified: () => "Endereço de e-mail confirmado",
  TaxIdConfirmed: ({ taxId }) => `Número ${taxId} confirmado pela autoridade fiscal`,
  TaxIdUnknown: ({ taxId }) => `Número ${taxId} desconhecido pela autoridade fiscal`,
  PasswordChanged: () => "Senha alterada",
  PasswordRemoved: () => "Senha removida",
  MailCodesAllowed: () => "Códigos de acesso por e-mail ativados",
  MailCodesForbidden: () => "Códigos de acesso por e-mail desativados",
  SignInNoticesChosen: ({ notices }) => `E-mails sobre o acesso escolhidos: ${noticed(format, notices)}`,
  PersonConfirmed: () => "Identidade confirmada de novo",
  PasswordResetRequested: () => "Redefinição de senha solicitada",
  TotpEnabled: () => "Aplicativo autenticador configurado",
  TotpDisabled: () => "Aplicativo autenticador removido",
  PasskeyAdded: ({ name }) => `Chave de acesso ${name} adicionada`,
  PasskeyRemoved: ({ name }) => `Chave de acesso ${name} excluída`,
  RecoveryCodesRenewed: () => "Novos códigos de recuperação criados",
  RecoveryCodeUsed: () => "Código de recuperação usado",
  SecondStepsRemoved: () => "Acesso em duas etapas removido",
  LetIn: ({ device: from }) => `Entrada autorizada por outro dispositivo: ${device(from)}`,
  LetInRefused: ({ device: from }) => `Entrada recusada: ${device(from)}`,
  SecondStepsEnding: ({ reason }) => `Fim do acesso em duas etapas pedido: ${reason}`,
  SecondStepsKept: () => "Acesso em duas etapas mantido",
  SignedIn: ({ device: from, ways }) => `Acesso à conta: ${device(from)}${signedInWith(format, ways)}`,
  SignInFailed: ({ device: from, guessed }) =>
    `Falha no acesso à conta: ${device(from)} (${vocabulary.guessed[guessed]})`,
  SessionsEnded: ({ name, sessions }) =>
    `Saída de ${name} em ${plural(format.count(sessions), { one: `${format.number(sessions)} lugar`, many: `${format.number(sessions)} de lugares`, other: `${format.number(sessions)} lugares` })}`,
  EntryLinkMade: ({ name }) => `Link de acesso para ${name} criado`,
  PhonePinMade: () => "PIN de telefone criado",
  IdentityConnected: ({ name }) => `Conta de ${name} vinculada`,
  IdentityDisconnected: ({ name }) => `Conta de ${name} desvinculada`,
  ApplicationAllowed: ({ name }) => `Aplicativo ${name} permitido`,
  ApplicationWithdrawn: ({ name }) => `Permissão de ${name} revogada`,
  ApplicationSecretRenewed: ({ name }) => `Segredo de ${name} renovado`,
  ApiKeyReplaced: ({ name, until }) => `Chave de API ${name} substituída; a anterior vale até ${format.day(until)}`,
  SecretReplaced: ({ name, secret }) => `“${secret}” de ${name} substituído`,
  SigningKeyReplaced: () => "Chave de assinatura para aplicativos substituída",
  CalendarShared: () => "Endereço iCal do calendário criado",
  CalendarUnshared: () => "Endereço iCal do calendário revogado",
  ColleagueLeft: ({ name }) => `Conta de administrador ${name} bloqueada`,
  SiteClosingPlanned: ({ endsAt, startsAt }) =>
    endsAt === null
      ? `Fechamento das páginas planejado a partir de ${format.instant(startsAt)}`
      : `Fechamento das páginas planejado: ${format.instants({ from: startsAt, until: endsAt })}`,
  SiteClosingDropped: ({ startsAt }) => `Fechamento das páginas previsto para ${format.instant(startsAt)} cancelado`,
  SiteOpened: () => "Páginas abertas aos clientes",
  ColleagueLeaving: ({ at, name }) => `Bloqueio da conta de administrador ${name} previsto para ${format.instant(at)}`,
  ColleagueStays: ({ name }) => `Bloqueio previsto da conta de administrador ${name} cancelado`,
  ColleagueReturned: ({ name }) => `Conta de administrador ${name} desbloqueada`,
  AccessRequested: () => "Outras permissões pedidas",
  AccessDeclined: ({ name }) => `Pedido de permissões da conta de administrador ${name} recusado`,
  LookedAsRole: ({ name }) => `Administração vista como a função ${name}`,
  PhonePinCompared: ({ isRight }) => (isRight ? "PIN de telefone correto" : "PIN de telefone incorreto"),
  PhoneCodeSent: () => "Código para uma ligação enviado",
  PhoneCodeHeard: () => "Código para uma ligação correto",
  EntryLinksAllowed: ({ on }) => (on ? "Links de acesso permitidos" : "Links de acesso não mais permitidos"),
  SignInServiceSwitched: ({ on, service }) =>
    on ? `Acesso com ${service} oferecido` : `Acesso com ${service} encerrado`,
  MailsSwitched: ({ on }) => (on ? "Envio de e-mails retomado" : "Envio de e-mails suspenso"),
  MailReturned: ({ reason, recipient }) => `E-mail para ${recipient} devolvido: ${reason}`,
  VisitorBlocked: ({ network }) =>
    `Acesso da equipe a partir de ${network} bloqueado temporariamente: tentativas demais`,
  ErrandBegun: ({ as, mayChange, minutes, reason }) => {
    const errand = `Conta aberta como ${as} por ${format.minutes(minutes)}, ${mayChange ? "com alterações" : "somente para leitura"}`;
    return reason === "" ? errand : `${errand}: ${reason}`;
  },
  TodoAdded: ({ todo }) => `Tarefa “${todo}” adicionada`,
  TodoEdited: ({ todo }) => `Tarefa “${todo}” editada`,
  TodoHanded: ({ from, to, todo }) => {
    if (to === null)
      return from === null ? `Tarefa “${todo}” deixada para toda a equipe` : `Tarefa “${todo}” retirada de ${from}`;
    return from === null ? `Tarefa “${todo}” atribuída a ${to}` : `Tarefa “${todo}” passada de ${from} para ${to}`;
  },
  TodoDone: ({ todo }) => `Tarefa “${todo}” marcada como concluída`,
  TodoReopened: ({ todo }) => `Tarefa “${todo}” marcada como não concluída`,
  TodoStepDone: ({ step, todo }) => `Etapa “${step}” da tarefa “${todo}” marcada como concluída`,
  TodoStepReopened: ({ step, todo }) => `Etapa “${step}” da tarefa “${todo}” marcada como não concluída`,
  TodoRemoved: ({ todo }) => `Tarefa “${todo}” excluída`,
  RecordSaved: ({ record, name }) => `Registro salvo: ${records[record]} “${name}”`,
  IssueTold: ({ name, status }) => `Incidente de rede “${name}”: ${vocabulary.issueStatus[status]}`,
  FollowingChanged: () => "Notificações sobre a rede alteradas",
  NameWatched: ({ domain }) => `Monitoramento do domínio ${format.host(domain)} iniciado`,
  NameUnwatched: ({ domain }) => `Monitoramento do domínio ${format.host(domain)} encerrado`,
  WatchedNameFree: ({ domain }) => `Domínio monitorado ${format.host(domain)} disponível`,
  StockAwaited: ({ name, quantity }) => `Entrada na lista de espera: ${format.number(quantity)} × ${name}`,
  StockForgone: ({ name }) => `Saída da lista de espera: ${name}`,
  StockKept: ({ name, quantity, until }) =>
    `Reservado para a lista de espera até ${format.instant(until)}: ${format.number(quantity)} × ${name}`,
  StockReleased: ({ name, quantity }) =>
    `Reserva para a lista de espera expirada: ${format.number(quantity)} × ${name}`,
  IssueFollowed: ({ name }) => `Inscrição no incidente de rede “${name}”`,
  IssueUnfollowed: ({ name }) => `Inscrição no incidente de rede “${name}” cancelada`,
  FollowerAdded: () => "Inscrição de um visitante no status da rede",
  FollowerRemoved: () => "Inscrição de um visitante no status da rede cancelada",
  ServerSilent: ({ checks, name }) => `Servidor “${name}” indisponível: ${asked(format, checks)}`,
  ServerAnswering: ({ checks, name }) => `Servidor “${name}” disponível de novo: ${asked(format, checks)}`,
  ServerEntered: ({ name }) => `Login no painel do servidor “${name}”`,
  CertificateTrusted: ({ fingerprint, name }) =>
    `Certificado ${fingerprint} do servidor “${name}” marcado como confiável`,
  RecordDeleted: ({ record, name }) => `Registro excluído: ${records[record]} “${name}”`,
  TextReworded: ({ language, text }) => `Texto de página alterado (${endonyms[language]}): ${text}`,
  ArticleSaved: ({ name }) => `Artigo de ajuda “${name}” salvo`,
  ArticleWritten: ({ language, name }) => `Artigo de ajuda “${name}” escrito (${endonyms[language]})`,
  ArticlePublished: ({ languages, name }) =>
    `Artigo de ajuda “${name}” publicado (${format.list(Array.map(languages, (language) => endonyms[language]))})`,
  TranslationRemoved: ({ language, name }) => `Tradução do artigo de ajuda “${name}” excluída (${endonyms[language]})`,
  RecordsArranged: ({ record }) => `Ordem alterada: ${records[record]}`,
  PromotionCodesMade: ({ prefix, count }) =>
    `Criação de ${plural(format.count(count), { one: `${format.number(count)} código promocional`, many: `${format.number(count)} de códigos promocionais`, other: `${format.number(count)} códigos promocionais` })} com o prefixo ${prefix}`,
  ProductTried: ({ name, server }) => `Ativação de ${name} testada em ${server}`,
  CostsChanged: ({ registrar, extensions }) =>
    `Novos custos em ${registrar} para ${plural(format.count(extensions), { one: `${format.number(extensions)} extensão`, many: `${format.number(extensions)} de extensões`, other: `${format.number(extensions)} extensões` })}`,
  PricesAdopted: ({ extensions }) =>
    `Preços de ${plural(format.count(extensions), { one: `${format.number(extensions)} extensão`, many: `${format.number(extensions)} de extensões`, other: `${format.number(extensions)} extensões` })} calculados a partir dos custos`,
  ExtensionsChanged: ({ extensions }) =>
    `Alteração conjunta de ${plural(format.count(extensions), { one: `${format.number(extensions)} extensão`, many: `${format.number(extensions)} de extensões`, other: `${format.number(extensions)} extensões` })} de domínio`,
  UnionRulesAdded: ({ rules }) =>
    `${plural(format.count(rules), { one: `${format.number(rules)} regra de imposto adicionada`, many: `${format.number(rules)} de regras de imposto adicionadas`, other: `${format.number(rules)} regras de imposto adicionadas` })} para a União Europeia`,
  ExchangeRatesTaken: ({ day, pricesFollowed }) =>
    pricesFollowed
      ? `Taxas de câmbio do Banco Central Europeu de ${format.day(day)} adotadas; preços ajustados`
      : `Taxas de câmbio do Banco Central Europeu de ${format.day(day)} adotadas`,
  TaxRateChanged: ({ before, country, rate }) =>
    `Alíquota alterada de ${format.rate(before)} para ${format.rate(rate)} (${format.country(country)})`,
  JobFailed: ({ task, subject }) =>
    `Falha em uma tarefa: ${vocabulary.task[task]}${subject === "" ? "" : ` (${subject})`}`,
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
  TaskPostponed: ({ name, note, task, until }) => {
    const what = `${vocabulary.scheduledTask[task]}, ${name}${note === "" ? "" : ` – ${note}`}`;
    return until === null ? `Pulado uma vez: ${what}` : `Adiado até ${format.day(until)}: ${what}`;
  },
  DailyWorkOrdered: ({ tasks }) =>
    tasks === null
      ? "Tarefas diárias iniciadas manualmente"
      : `Parte das tarefas diárias iniciada manualmente: ${dailyTasks(format, tasks)}`,
  HookTested: ({ hook }) => `Teste enviado pela notificação ${hook}`,
  ReportsSent: ({ reports }) => `Relatórios enviados: ${reports}`,
  BooksHandedOver: ({ entries, month }) =>
    `Contabilidade de ${format.month(month)} entregue: ${plural(format.count(entries), { one: `${format.number(entries)} lançamento`, many: `${format.number(entries)} de lançamentos`, other: `${format.number(entries)} lançamentos` })}`,
  BooksTakenBack: ({ month }) => `Entrega da contabilidade de ${format.month(month)} desfeita`,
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
      : `Backups diários para ${where}, guardados por ${plural(format.count(keepDays), { one: `${format.number(keepDays)} dia`, many: `${format.number(keepDays)} de dias`, other: `${format.number(keepDays)} dias` })}`,
  BackupKeyMade: () => "Nova chave criada para o servidor de backup",
  BackupMade: ({ name, size }) => `Backup ${name} feito (${format.fileSize(size)})`,
  BackupTaken: ({ name }) => `Backup ${name} baixado`,
  ImportDone: ({ added, source }) =>
    `${plural(format.count(added), { one: `${format.number(added)} registro trazido`, many: `${format.number(added)} de registros trazidos`, other: `${format.number(added)} registros trazidos` })} de ${source}`,
  VersionChanged: ({ backup, from, to }) =>
    from === null
      ? `Plugins do wsctl ${to} atualizados; backup anterior: ${backup}`
      : `wsctl atualizado de ${from} para ${to}; backup anterior: ${backup}`,
  NoteAdded: ({ sticky }) => (sticky ? "Nota fixada adicionada" : "Nota adicionada"),
  NoteEdited: ({ sticky }) => (sticky ? "Nota fixada alterada" : "Nota alterada"),
  NoteRemoved: () => "Nota excluída",
  AccountFileAdded: ({ shared, title }) =>
    shared ? `Arquivo “${title}” compartilhado com o cliente` : `Arquivo “${title}” adicionado`,
  AccountFileChanged: ({ shared, title }) =>
    shared
      ? `Arquivo “${title}” alterado, visível para o cliente`
      : `Arquivo “${title}” alterado, visível só para a equipe`,
  AccountFileRemoved: ({ title }) => `Arquivo “${title}” excluído`,
  TicketFeeProposed: ({ amount, description, ticket }) =>
    `“${description}” proposto por ${format.money(amount)} no chamado ${ticket}`,
  TicketFeeAccepted: ({ amount, description, ticket }) =>
    `“${description}” aceito por ${format.money(amount)} no chamado ${ticket}`,
  TicketFeeDeclined: ({ amount, description, ticket }) =>
    `“${description}” recusado por ${format.money(amount)} no chamado ${ticket}`,
  TicketFeeWithdrawn: ({ amount, description, ticket }) =>
    `“${description}” retirado, ${format.money(amount)}, no chamado ${ticket}`,
  ProjectAgreed: ({ amount, project }) => `${format.money(amount)} combinados para o projeto “${project}”`,
  ProjectPriceBilled: ({ amount, project }) => `Projeto “${project}” cobrado por ${format.money(amount)}`,
  TicketBilled: ({ amount, description, ticket }) =>
    `${format.money(amount)} cobrados por “${description}” no chamado ${ticket}`,
});

export const serverFields: Messages["serverFields"] = {
  firstPrefix: "Prefixo do primeiro servidor de nomes",
  secondPrefix: "Prefixo do segundo servidor de nomes",
  prefixHint: "ns1 → ns1.example.com",
};

export const installation: Messages["installation"] = {
  full: "Acesso total",
  support: "Suporte",
  billing: "Financeiro",
  onHold: "Em espera",
  inProgress: "Em andamento",
  notSetUp: "O wsctl ainda não está configurado; o link para isso está na saída do servidor",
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

export const objection: Messages["objection"] = {
  fact: (name, value) => `${name}: ${value}`,
  subject: (number) => `Correção da fatura ${number}`,
  kind: "Tipo",
  expected: "Valor esperado",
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
  note: "Sem painel; nada foi alterado em nenhum servidor",
};
