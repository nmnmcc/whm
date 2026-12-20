import type { Messages } from "../../Messages.ts";
import { details, given, letter, paragraphs } from "../../Template.ts";
import { templates } from "./templates.ts";

const service = "{{product}}{{#domain}} para {{domain}}{{/domain}}";
const paidMeanwhile = "Se você já fez o pagamento, desconsidere esta mensagem.";

export const mail: Messages["mail"] = {
  ...templates,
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
    DomainTransferBegun: {
      subject: "A transferência de {{domain}} começou",
      body: letter(
        "Solicitamos a transferência do domínio {{domain}} para nós. Isso pode levar alguns dias. O registrador atual talvez peça a sua autorização por e-mail.",
        "Avisaremos você quando ela for concluída. Você pode acompanhá-la aqui:\n{{link}}",
      ),
    },
    DomainTransferred: {
      subject: "A transferência de {{domain}} foi concluída",
      body: letter(
        "O domínio {{domain}} foi transferido para nós.{{#expiresOn}} Ele está registrado até {{expiresOn}}.{{/expiresOn}}",
        "Você pode gerenciá-lo aqui:\n{{link}}",
      ),
    },
    DomainTransferFailed: {
      subject: "A transferência de {{domain}} falhou",
      body: letter(
        "Não foi possível transferir o domínio {{domain}} para nós.{{#reason}} O registrador informa este motivo:\n{{reason}}{{/reason}}",
        "Muitas vezes o domínio ainda está bloqueado no registrador atual ou o código de transferência perdeu a validade. Avise-nos quando isso estiver resolvido, e iniciaremos a transferência novamente.",
        "Você encontra o domínio aqui:\n{{link}}",
      ),
    },
    DomainRenewed: {
      subject: "O domínio {{domain}} foi renovado",
      body: letter(
        "O domínio {{domain}} foi renovado{{#expiresOn}} até {{expiresOn}}{{/expiresOn}}.",
        "Você pode gerenciá-lo aqui:\n{{link}}",
      ),
    },
    DomainExpiring: {
      subject: "O domínio {{domain}} expira em {{expiresOn}}",
      body: letter(
        "O registro do domínio {{domain}} termina em {{expiresOn}}.",
        "{{renewal}}",
        given("link", "Você pode gerenciá-lo aqui:\n{{link}}"),
      ),
    },
    DomainExpired: {
      subject: "O domínio {{domain}} expirou",
      body: letter(
        "O registro do domínio {{domain}} terminou em {{expiresOn}}. Os sites e endereços de e-mail que o utilizam podem ter parado de funcionar.",
        "Você ainda pode renová-lo até {{renewableUntil}}. Depois disso, ele pode ser perdido, e outras pessoas poderão registrá-lo.",
        "{{renewal}}",
        given("link", "Você pode gerenciá-lo aqui:\n{{link}}"),
      ),
    },
    DomainEnded: {
      subject: "O domínio {{domain}} não pode mais ser renovado",
      body: letter(
        "O registro do domínio {{domain}} terminou em {{expiresOn}} e não foi renovado a tempo. Não podemos mais renová-lo para você.",
        "Assim que o registro responsável liberar o domínio, qualquer pessoa poderá registrá-lo.",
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
    MailRefused: {
      subject: "Sua mensagem não foi aceita",
      body: letter("Sua mensagem{{#subject}} “{{subject}}”{{/subject}} não foi aceita, e ninguém a leu.", "{{reason}}"),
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
    TaxIdUnknown: {
      subject: "Não foi possível confirmar seu número de IVA",
      body: letter(
        "A autoridade fiscal não conhece o número de IVA {{taxId}} que está na sua conta.",
        "Enquanto seu número não for confirmado, cobramos impostos como de quem não tem um.",
        "Verifique o número aqui:\n{{link}}",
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
    StaffHeldMail: {
      subject: "{{subject}}",
      body: paragraphs(
        "{{customer}} enviou um e-mail para o chamado {{ticket}}, mas não participa dele. Só a equipe vê a mensagem até que alguém a aceite:",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffAssignment: {
      subject: "{{subject}}",
      body: paragraphs(
        "O chamado {{ticket}} foi atribuído a você. A última mensagem, de {{customer}}:",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffDomains: {
      subject: "Diferenças nos registradores",
      body: paragraphs(
        "Os registradores têm dados destes domínios diferentes dos que estavam aqui:",
        "{{items}}",
        "{{link}}",
      ),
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
  greeting: (name) => (name === null ? "Olá!" : `Olá, ${name}!`),
  signature: (company) => `Atenciosamente,\n${company}`,
  border: "Escreva sua resposta acima desta linha",
  refusal: {
    unreadable: "Não é possível ler esta mensagem.",
    too_large: "Esta mensagem é grande demais.",
    no_sender: "Esta mensagem não diz quem a enviou.",
    empty: "Esta mensagem está vazia.",
    no_department: "Este endereço não existe aqui.",
    customers_only: "Este endereço só aceita mensagens de clientes.",
    ticket_closed: "Este chamado está encerrado. Escreva uma nova mensagem, sem o número dele no assunto.",
  },
  trial: {
    subject: "Um e-mail do wsctl",
    body: letter("Este e-mail foi enviado pela conta de e-mail {{account}}. Está funcionando."),
  },
  item: (description, amount) => `${description}: ${amount}`,
  findings: { taken: "Adotados:", open: "Aguardando sua decisão:", more: "A página mostra mais diferenças." },
  renewal: {
    automatic: (price) => `Ele será renovado assim que a renovação for paga. A renovação custa ${price}.`,
    paid: "A renovação está paga e será realizada. Você não precisa fazer nada.",
    off: "A renovação automática está desativada. Se quiser manter o domínio, renove-o a tempo.",
  },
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
