import type { Messages } from "../../Messages.ts";
import { details, given, letter, paragraphs } from "../../Template.ts";

const service = "{{product}}{{#domain}} para {{domain}}{{/domain}}";
const paidMeanwhile = "Se você já fez o pagamento, desconsidere esta mensagem.";

export const mail: Messages["mail"] = {
  title: {
    Welcome: "Boas-vindas",
    VerifyEmail: "Confirmação do endereço de e-mail",
    ResetPassword: "Redefinição de senha",
    Invitation: "Convite para uma conta",
    EmailChanged: "Endereço de e-mail alterado",
    OrderConfirmation: "Confirmação do pedido",
    InvoiceCreated: "Nova fatura",
    InvoiceReminder: "Lembrete de pagamento",
    InvoiceOverdue: "Fatura em atraso",
    InvoicePaid: "Pagamento recebido",
    PaymentFailed: "Falha no pagamento automático",
    ServiceWelcome: "Serviço pronto",
    ServiceSuspended: "Serviço suspenso",
    ServiceUnsuspended: "Serviço reativado",
    DomainRegistered: "Domínio registrado",
    DomainTransferred: "Domínio transferido",
    DomainRenewed: "Domínio renovado",
    TicketOpened: "Solicitação recebida",
    TicketReplied: "Resposta a um chamado",
    QuoteDelivered: "Orçamento",
    CommissionPaid: "Comissão paga",
    Custom: "Mensagem da equipe",
    StaffNewOrder: "Para a equipe: novo pedido",
    StaffTicket: "Para a equipe: mensagem em um chamado",
    StaffFailure: "Para a equipe: tarefa com falha",
  },
  draft: {
    Welcome: {
      subject: "Boas-vindas à {{company}}",
      body: letter("Agradecemos por criar uma conta conosco.", "Entre com o endereço {{email}} aqui:\n{{link}}"),
    },
    VerifyEmail: {
      subject: "Confirme o seu endereço de e-mail",
      body: letter(
        "Abra este link em até 24 horas para confirmar o seu endereço de e-mail:\n{{link}}",
        "Se você não fez esta solicitação, pode ignorar esta mensagem.",
      ),
    },
    ResetPassword: {
      subject: "Redefinição da sua senha",
      body: letter(
        "Recebemos um pedido para redefinir a senha da sua conta na {{company}}. Se foi você, escolha uma nova senha aqui em até uma hora:\n{{link}}",
        "Se não foi você, ignore esta mensagem. A sua senha continuará a mesma.",
      ),
    },
    Invitation: {
      subject: "Sua conta na {{company}}",
      body: letter(
        "Uma conta na {{company}} foi criada para você. Para entrar, use o endereço {{email}}.",
        "Escolha uma senha aqui em até 7 dias:\n{{link}}",
      ),
    },
    EmailChanged: {
      subject: "Seu endereço de e-mail foi alterado",
      body: letter(
        "A conta na {{company}} que usava este endereço agora usa {{email}}. Não escreveremos mais para o endereço antigo.",
        "Se você não fez esta alteração, entre em contato conosco imediatamente, pois outra pessoa pode ter acesso à conta.",
      ),
    },
    OrderConfirmation: {
      subject: "Seu pedido {{order}}",
      body: letter(
        "Agradecemos pelo seu pedido {{order}}:",
        "{{items}}",
        "Total: {{total}}",
        given("link", "Você encontra a fatura aqui:\n{{link}}"),
      ),
    },
    InvoiceCreated: {
      subject: "Fatura {{invoice}}",
      body: letter(
        "Esta é a sua fatura {{invoice}}:",
        "{{items}}",
        "Total: {{total}}\nValor a pagar: {{balance}}\nVencimento: {{dueOn}}",
        "Você pode consultá-la e pagá-la aqui:\n{{link}}",
      ),
    },
    InvoiceReminder: {
      subject: "Lembrete: a fatura {{invoice}} vence em {{dueOn}}",
      body: letter(
        "A fatura {{invoice}} vence em {{dueOn}}. Valor a pagar: {{balance}}.",
        "Você pode pagá-la aqui:\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoiceOverdue: {
      subject: "Fatura {{invoice}} em atraso",
      body: letter(
        "A fatura {{invoice}} venceu em {{dueOn}}. Valor a pagar: {{balance}}.",
        "Faça o pagamento em breve para que os seus serviços não sejam interrompidos:\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoicePaid: {
      subject: "Pagamento da fatura {{invoice}} recebido",
      body: letter(
        "Agradecemos pelo pagamento. A fatura {{invoice}}, no valor de {{total}}, está paga.",
        "Você pode consultá-la aqui:\n{{link}}",
      ),
    },
    PaymentFailed: {
      subject: "Falha no pagamento da fatura {{invoice}}",
      body: letter(
        "Não foi possível cobrar a fatura {{invoice}} na sua forma de pagamento salva.",
        "Valor a pagar: {{balance}}\nVencimento: {{dueOn}}",
        "Verifique a forma de pagamento ou pague a fatura aqui:\n{{link}}",
      ),
    },
    ServiceWelcome: {
      subject: `Seu serviço está pronto: ${service}`,
      body: letter(
        `O seu serviço ${service} está pronto.`,
        details(
          ["Servidor: ", "server"],
          ["Endereço IP: ", "ip"],
          ["Servidores de nomes: ", "nameservers"],
          ["Nome de usuário: ", "username"],
          ["Senha: ", "password"],
        ),
        "Você pode gerenciar o serviço aqui:\n{{link}}",
      ),
    },
    ServiceSuspended: {
      subject: `Serviço suspenso: ${service}`,
      body: letter(
        `O seu serviço ${service} foi suspenso.`,
        "Motivo: {{reason}}",
        "Você encontra os detalhes aqui:\n{{link}}",
      ),
    },
    ServiceUnsuspended: {
      subject: `Serviço reativado: ${service}`,
      body: letter(`O seu serviço ${service} está ativo novamente.`, "Você pode gerenciá-lo aqui:\n{{link}}"),
    },
    DomainRegistered: {
      subject: "O domínio {{domain}} está registrado",
      body: letter(
        "O domínio {{domain}} agora está registrado para você{{#expiresOn}} até {{expiresOn}}{{/expiresOn}}.",
        "Você pode gerenciá-lo aqui:\n{{link}}",
      ),
    },
    DomainTransferred: {
      subject: "A transferência de {{domain}} foi concluída",
      body: letter(
        "O domínio {{domain}} foi transferido para nós.{{#expiresOn}} Ele está registrado até {{expiresOn}}.{{/expiresOn}}",
        "Você pode gerenciá-lo aqui:\n{{link}}",
      ),
    },
    DomainRenewed: {
      subject: "O domínio {{domain}} foi renovado",
      body: letter(
        "O domínio {{domain}} foi renovado{{#expiresOn}} até {{expiresOn}}{{/expiresOn}}.",
        "Você pode gerenciá-lo aqui:\n{{link}}",
      ),
    },
    TicketOpened: {
      subject: "{{subject}}",
      body: letter(
        "Recebemos a sua solicitação {{ticket}} e responderemos assim que possível.",
        given("link", "Você pode acompanhá-la aqui:\n{{link}}"),
      ),
    },
    TicketReplied: {
      subject: "{{subject}}",
      body: letter(
        "Há uma resposta para a sua solicitação {{ticket}}:",
        "{{message}}",
        given("link", "Você pode responder aqui:\n{{link}}"),
      ),
    },
    QuoteDelivered: {
      subject: "Orçamento {{quote}}: {{subject}}",
      body: letter(
        "Preparamos um orçamento para você: {{subject}}",
        "{{items}}",
        "Total: {{total}}\nVálido até: {{validUntil}}",
        given("link", "Você pode consultá-lo e aceitá-lo aqui:\n{{link}}"),
      ),
    },
    CommissionPaid: {
      subject: "Sua comissão: {{amount}}",
      body: letter(
        "Adicionamos {{amount}} de comissão de afiliado ao crédito da sua conta. Agradecemos pelas indicações.",
      ),
    },
    StaffNewOrder: {
      subject: "Novo pedido {{order}}",
      body: paragraphs("Pedido {{order}} de {{customer}}:", "{{items}}", "Total: {{total}}", "{{link}}"),
    },
    StaffTicket: {
      subject: "{{subject}}",
      body: paragraphs("{{customer}} escreveu no chamado {{ticket}}:", "{{message}}", "{{link}}"),
    },
    StaffFailure: {
      subject: "Falha: {{task}}{{#subject}} – {{subject}}{{/subject}}",
      body: paragraphs(
        "Esta tarefa falhou: {{task}}{{#subject}} – {{subject}}{{/subject}}",
        "Motivo: {{reason}}",
        "Você pode repeti-la ou descartá-la aqui:\n{{link}}",
      ),
    },
  },
  variable: {
    amount: "O valor que foi pago",
    balance: "O que ainda falta pagar da fatura",
    company: "O nome da sua empresa",
    customer: "O nome do cliente ou visitante",
    domain: "O nome de domínio",
    dueOn: "O dia do vencimento da fatura",
    email: "O endereço de e-mail usado para entrar na conta",
    expiresOn: "O dia até o qual o domínio está registrado",
    greeting: "A saudação, com o nome de quem lê, se for conhecido",
    invoice: "O número da fatura",
    ip: "O endereço IP do serviço",
    items: "O que foi pedido ou faturado, com os valores, um por linha",
    link: "O endereço da página de que a mensagem trata",
    message: "O que foi escrito no chamado",
    name: "O nome de quem lê, se for conhecido",
    nameservers: "Os servidores de nomes para o domínio",
    order: "O número do pedido",
    password: "A senha do serviço",
    product: "O nome do produto",
    quote: "O número do orçamento",
    reason: "O motivo",
    server: "O nome do servidor",
    signature: "A despedida, com o nome da sua empresa",
    subject: "O assunto do chamado, do orçamento ou da tarefa",
    task: "O que deveria ser feito",
    ticket: "O número do chamado",
    total: "O valor total",
    username: "O nome de usuário do serviço",
    validUntil: "O último dia em que o orçamento pode ser aceito",
  },
  greeting: (name) => (name === null ? "Olá!" : `Olá, ${name}!`),
  signature: (company) => `Atenciosamente,\n${company}`,
  item: (description, amount) => `${description}: ${amount}`,
  unsubscribe: "Você recebe esta mensagem porque pediu novidades e ofertas. Você pode cancelar a inscrição aqui:",
  sample: {
    customer: "Alex Souza",
    message: "Agradecemos pela sua mensagem.\n\nVerificamos o problema, e tudo voltou a funcionar.",
    name: "Alex Souza",
    product: "Hospedagem M",
    reason: "Pagamento em atraso",
    subject: "Dúvida sobre o meu site",
  },
};
