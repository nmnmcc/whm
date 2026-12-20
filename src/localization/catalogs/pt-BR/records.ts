import type { RecordKind } from "#domain/Activity";

import type { Messages } from "../../Messages.ts";
import { type Count, pluralOf } from "../../Plural.ts";
import { vocabulary } from "./vocabulary.ts";

const plural = pluralOf("pt-BR");
const years = (n: Count) => plural(n, { one: `${n.text} ano`, many: `${n.text} de anos`, other: `${n.text} anos` });

export const invoice: Messages["invoice"] = {
  payment: (number, company) => `Fatura ${number} – ${company}`,
  named: (name, domain) => `${name} – ${domain}`,
  during: (what, period) => `${what} (${period})`,
  option: (name, choice) => `${name}: ${choice}`,
  setupFee: (name) => `${name} – taxa de instalação`,
  promotion: (code, name) => `Promoção ${code} – ${name}`,
  registration: (domain, n) => `Registro de ${domain} por ${years(n)}`,
  transfer: (domain, n) => `Transferência de ${domain}, com extensão de ${years(n)}`,
  renewal: (domain, n) => `Renovação de ${domain} por ${years(n)}`,
  change: (from, to) => `Mudança de ${from} para ${to}`,
  changedOptions: (name) => `Alteração das opções de ${name}`,
  quote: (number, subject) => `Orçamento ${number}: ${subject}`,
  lateFee: "Taxa por atraso no pagamento",
  funds: "Crédito na conta",
};

export const suspension: Messages["suspension"] = {
  Overdue: () => "Pagamento em atraso",
  WithParent: () => "Suspenso junto com o serviço a que pertence",
  Staff: ({ note }) => note,
};

export const credit: Messages["credit"] = () => ({
  Applied: ({ invoice: number }) => `Usado na fatura ${number}`,
  Overpaid: ({ invoice: number }) => `Pagamento a mais da fatura ${number}`,
  FundsAdded: ({ invoice: number }) => `Comprado com a fatura ${number}`,
  InvoiceCancelled: ({ invoice: number }) => `Devolvido pela fatura cancelada ${number}`,
  InvoiceReduced: ({ invoice: number }) => `Devolvido pela fatura reduzida ${number}`,
  PaymentCredited: ({ payment }) => `Reembolso do pagamento ${payment}`,
  OrderWithdrawn: ({ order }) => `Pagamento do pedido cancelado ${order}`,
  RefundTaken: ({ refund }) => `Devolvido com o reembolso ${refund}`,
  WrittenOff: ({ refund }) => `Baixa: o reembolso ${refund} incluía crédito já gasto`,
  Downgraded: ({ service }) => `Tempo não utilizado de ${service}`,
  Commission: () => "Comissão de afiliado",
  Adjusted: ({ note }) => note,
});

const records: Readonly<Record<RecordKind, string>> = {
  admin: "conta de administrador",
  affiliate: "conta de afiliado",
  announcement: "aviso",
  apiKey: "chave de API",
  article: "artigo",
  authority: "autoridade fiscal",
  cannedReply: "resposta pronta",
  category: "categoria",
  contact: "contato",
  currency: "moeda",
  customer: "cliente",
  customerGroup: "grupo de clientes",
  department: "departamento",
  domain: "domínio",
  gateway: "forma de pagamento",
  mailAccount: "conta de e-mail",
  mailFilter: "filtro de e-mails",
  networkIssue: "incidente de rede",
  optionGroup: "grupo de opções",
  order: "pedido",
  orderLabel: "status de pedido",
  product: "produto",
  productGroup: "grupo de produtos",
  promotion: "promoção",
  quote: "orçamento",
  registrar: "registrador",
  role: "função",
  server: "servidor",
  service: "serviço",
  settings: "configurações",
  taxRule: "regra de imposto",
  template: "modelo de e-mail",
  tld: "extensão de domínio",
};

export const activity: Messages["activity"] = (format) => ({
  DraftCreated: ({ total }) => `Rascunho de fatura de ${format.money(total)} criado`,
  DraftEdited: () => "Rascunho de fatura editado",
  DraftCancelled: () => "Rascunho de fatura cancelado",
  InvoiceCreated: ({ invoice: number, total }) => `Fatura ${number} de ${format.money(total)} criada`,
  InvoiceIssued: ({ invoice: number }) => `Fatura ${number} emitida`,
  InvoiceEdited: ({ invoice: number }) => `Fatura ${number} editada`,
  InvoiceReduced: ({ invoice: number }) => `Itens removidos da fatura ${number}`,
  InvoiceCancelled: ({ invoice: number }) => `Fatura ${number} cancelada`,
  InvoiceWaived: ({ invoice: number }) => `Fatura ${number} cancelada; o período fica sem custo`,
  InvoicePaid: ({ invoice: number }) => `Fatura ${number} paga`,
  LateFeeAdded: ({ invoice: number, fee }) => `Taxa de atraso de ${format.money(fee)} adicionada à fatura ${number}`,
  PaymentReceived: ({ invoice: number, amount, gateway, reference }) =>
    `${format.money(amount)} recebido para a fatura ${number} via ${gateway} (${reference})`,
  PaymentRefunded: ({ invoice: number, amount, reference }) =>
    `${format.money(amount)} do pagamento ${reference} da fatura ${number} reembolsado`,
  PaymentCredited: ({ invoice: number, amount, reference }) =>
    `${format.money(amount)} do pagamento ${reference} da fatura ${number} convertido em crédito`,
  ChargeFailed: ({ invoice: number, gateway, reason }) =>
    `Falha na cobrança da fatura ${number} via ${gateway}: ${reason}`,
  CreditAdjusted: ({ amount, note }) => `Crédito ajustado em ${format.money(amount)}: ${note}`,
  PayMethodKept: ({ label }) => `Forma de pagamento ${label} salva`,
  PayMethodPreferred: ({ label }) => `Forma de pagamento ${label} escolhida para pagamentos automáticos`,
  PayMethodRemoved: ({ label }) => `Forma de pagamento ${label} removida`,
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
  ServiceActed: ({ service, action }) =>
    ({
      create: `Serviço ${service} instalado`,
      suspend: `Serviço ${service} suspenso`,
      unsuspend: `Suspensão do serviço ${service} encerrada`,
      terminate: `Serviço ${service} excluído`,
      change: `Plano do serviço ${service} alterado no painel`,
      password: `Senha do serviço ${service} alterada`,
      login: `Acesso ao painel do serviço ${service}`,
    })[action],
  CancellationRequested: ({ service, kind }) =>
    ({
      immediate: `Cancelamento imediato do serviço ${service} solicitado`,
      end_of_period: `Cancelamento do serviço ${service} ao fim do período solicitado`,
    })[kind],
  CancellationDismissed: ({ service }) => `Cancelamento do serviço ${service} descartado`,
  UpgradeApplied: ({ service }) => `Plano do serviço ${service} alterado`,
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
    })[action],
  AutoRenewChanged: ({ domain, on }) =>
    `Renovação automática do domínio ${format.host(domain)} ${on ? "ativada" : "desativada"}`,
  AffiliateJoined: () => "Entrada no programa de afiliados",
  CommissionPaid: ({ amount }) => `${format.money(amount)} de comissão pago como crédito`,
  CommissionApproved: ({ amount }) => `Comissão de ${format.money(amount)} aprovada`,
  CommissionReversed: ({ amount }) => `Comissão de ${format.money(amount)} estornada`,
  CommissionSettled: ({ amount, reference }) =>
    `Pagamento de ${format.money(amount)} de comissão registrado (${reference})`,
  QuoteDelivered: ({ quote }) => `Orçamento ${quote} enviado`,
  QuoteAccepted: ({ quote, invoice: number }) => `Orçamento ${quote} aceito, fatura ${number}`,
  QuoteDeclined: ({ quote }) => `Orçamento ${quote} recusado`,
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
  TicketEdited: ({ ticket }) => `Chamado ${ticket} editado`,
  TicketClosed: ({ ticket }) => `Chamado ${ticket} encerrado`,
  AccountCreated: () => "Conta criada",
  AccountClosed: () => "Conta encerrada",
  ProfileChanged: () => "Dados da conta alterados",
  EmailChanged: ({ email }) => `Endereço de e-mail alterado para ${email}`,
  EmailVerified: () => "Endereço de e-mail confirmado",
  TaxIdConfirmed: ({ taxId }) => `Número ${taxId} confirmado pela autoridade fiscal`,
  TaxIdUnknown: ({ taxId }) => `Número ${taxId} desconhecido pela autoridade fiscal`,
  PasswordChanged: () => "Senha alterada",
  PasswordResetRequested: () => "Redefinição de senha solicitada",
  TotpEnabled: () => "Acesso em duas etapas ativado",
  TotpDisabled: () => "Acesso em duas etapas desativado",
  SignedIn: () => "Acesso à conta",
  SignInFailed: () => "Falha no acesso à conta",
  ActingBegun: () => "Início de ações em nome do cliente",
  RecordSaved: ({ record, name }) => `Registro salvo: ${records[record]} “${name}”`,
  RecordDeleted: ({ record, name }) => `Registro excluído: ${records[record]} “${name}”`,
  RecordsArranged: ({ record }) => `Ordem alterada: ${records[record]}`,
  UnionRulesAdded: ({ rules }) =>
    `${plural(format.count(rules), { one: `${format.number(rules)} regra de imposto adicionada`, many: `${format.number(rules)} de regras de imposto adicionadas`, other: `${format.number(rules)} regras de imposto adicionadas` })} para a União Europeia`,
  TaxRateChanged: ({ before, country, rate }) =>
    `Alíquota alterada de ${format.rate(before)} para ${format.rate(rate)} (${format.country(country)})`,
  JobRetried: ({ task, subject }) => `Nova tentativa de tarefa com falha: ${vocabulary.task[task]} (${subject})`,
  JobDismissed: ({ task, subject }) => `Tarefa com falha descartada: ${vocabulary.task[task]} (${subject})`,
  DailyWorkOrdered: () => "Tarefas diárias iniciadas manualmente",
  DailyWorkDone: ({ failures }) =>
    failures === 0
      ? "Tarefas diárias concluídas"
      : `Tarefas diárias concluídas com ${plural(format.count(failures), {
          one: `${format.number(failures)} falha`,
          many: `${format.number(failures)} de falhas`,
          other: `${format.number(failures)} falhas`,
        })}`,
});

export const installation: Messages["installation"] = {
  full: "Acesso total",
  support: "Suporte",
  billing: "Financeiro",
};
