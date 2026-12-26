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
    SignInCode: {
      subject: "Seu código para {{company}}",
      body: letter(
        "Este é o seu código para entrar na {{company}} ou escolher uma nova senha:\n{{code}}",
        "Ele vale por 10 minutos e somente no navegador em que foi pedido. Não o informe a ninguém. Na {{company}}, ninguém vai pedir esse código a você.",
        "Dispositivo: {{device}}\nEndereço de rede: {{origin}}",
        "Se você não pediu um código, pode ignorar esta mensagem. Ninguém entra sem ele.",
      ),
    },
    AccountCode: {
      subject: "Seu código para {{company}}",
      body: letter(
        "com este código você confirma seu endereço de e-mail para uma nova conta na {{company}}:\n{{code}}",
        "Ele vale por 10 minutos e somente no navegador em que foi pedido. Não o informe a ninguém. Na {{company}}, ninguém vai pedir esse código a você.",
        "Dispositivo: {{device}}\nEndereço de rede: {{origin}}",
        "Se você não quer uma conta, pode ignorar esta mensagem. Nenhuma conta é criada sem o código.",
      ),
    },
    PhoneCode: {
      subject: "Seu código para a ligação com {{company}}",
      body: letter(
        "alguém está ao telefone com {{company}} e diz ser você. Se for você, informe este código agora:\n{{code}}",
        "Ele vale uma única vez, por 10 minutos. Se você não ligou para nós, não o informe a ninguém, seja quem for que o peça, e nos avise.",
      ),
    },
    MailCodesOff: {
      subject: "Sem códigos por e-mail na {{company}}",
      body: letter(
        "Alguém pediu um código por e-mail para o seu endereço na {{company}}. Não há nenhum, porque você desativou o acesso com esses códigos.",
        "Entre com a sua senha, uma chave de acesso ou um serviço vinculado. Se nada disso estiver mais disponível, fale conosco e nós ajudaremos.",
        "Dispositivo: {{device}}\nEndereço de rede: {{origin}}",
        "Se não foi você, não é preciso fazer nada. Ninguém entrou.",
      ),
    },
    SignInServiceOff: {
      subject: "Fim do acesso com {{signInService}} na {{company}}",
      body: letter(
        "Não é mais possível entrar na {{company}} com a sua conta {{signInService}}. A sua conta na {{company}} continua como está.",
        "Ao entrar, informe o endereço {{email}} e nós enviaremos um código por e-mail:\n{{link}}",
        "Depois, você também pode escolher uma senha ou uma chave de acesso em “Segurança”.",
      ),
    },
    PasswordLocked: {
      subject: "Senhas incorretas demais na {{company}}",
      body: letter(
        "Foram digitadas senhas incorretas demais para o seu endereço na {{company}}. Por isso, nenhuma é aceita de lá até {{until}}. As outras formas de entrar continuam funcionando.",
        "Dispositivo: {{device}}\nEndereço de rede: {{origin}}",
        "Se não foi você, não é preciso fazer nada. Ninguém entrou.",
      ),
    },
    SecondStepLocked: {
      subject: "Códigos incorretos demais na {{company}}",
      body: letter(
        "Alguém passou pela primeira etapa do seu acesso na {{company}} e depois digitou códigos incorretos demais na segunda. Por isso, nenhum é aceito de lá até {{until}}. Ninguém entrou.",
        "Dispositivo: {{device}}\nEndereço de rede: {{origin}}",
        "Se foi você, não é preciso fazer nada. Se não foi, talvez outra pessoa saiba a sua senha. Escolha uma nova:\n{{link}}",
      ),
    },
    SecondStepsEnding: {
      subject: "O acesso em duas etapas na {{company}} termina em {{until}}",
      body: letter(
        "Foi pedido à nossa equipe que removesse a segunda etapa do seu acesso na {{company}}, como se tivesse sido perdida. Ela termina em {{until}}. Depois disso, só a sua senha é suficiente.",
        "Se não foi você, talvez outra pessoa saiba a sua senha. Mantenha a segunda etapa aqui e depois escolha outra senha:\n{{link}}",
        "Ela também continua se você entrar com a segunda etapa até lá.",
      ),
    },
    Invitation: {
      subject: "Sua conta na {{company}}",
      body: letter(
        "Uma conta na {{company}} foi criada para você. Para entrar, use o endereço {{email}}.",
        "Escolha uma senha aqui em até 7 dias:\n{{link}}",
      ),
    },
    AccountInvitation: {
      subject: "Convite para a conta de {{customer}}",
      body: letter(
        "{{customer}} convida você para a própria conta na {{company}}.",
        "Abra este link em até 7 dias para aceitar. Se você já entra na {{company}}, continue entrando como antes:\n{{link}}",
        "Se você não esperava este convite, pode ignorar esta mensagem.",
      ),
    },
    InvitationDeclined: {
      subject: "{{invited}} recusou o convite",
      body: letter(
        "{{invited}} não quer participar da conta de {{customer}} na {{company}}.",
        "O convite não vale mais. Você pode enviar outro pela lista de membros.",
      ),
    },
    InvitationWanted: {
      subject: "{{invited}} pede um novo convite",
      body: letter(
        "{{invited}} queria aceitar o convite para a conta de {{customer}}, mas ele já tinha expirado.",
        "Você pode enviá-lo de novo pela lista de membros:\n{{link}}",
        "Se você não quer mais dar esse acesso, não precisa fazer nada.",
      ),
    },
    PermissionsRequested: {
      subject: "{{member}} pede mais permissões",
      body: letter(
        "{{member}} gostaria de poder fazer mais na conta de {{customer}}.",
        "Permissões: {{permissions}}\nPrazo: {{time}}",
        "{{#reason}}{{reason}}{{/reason}}",
        "Você pode permitir ou recusar em até 7 dias:\n{{link}}",
        "Se você não fizer nada, tudo continua como está.",
      ),
    },
    PermissionsGranted: {
      subject: "Novas permissões na conta de {{customer}}",
      body: letter(
        "Agora você tem estas permissões na conta de {{customer}} na {{company}}: {{permissions}}.{{#until}} Elas terminam em {{until}}.{{/until}}",
        "Você pode continuar aqui:\n{{link}}",
      ),
    },
    PermissionsDeclined: {
      subject: "Permissões recusadas na conta de {{customer}}",
      body: letter(
        "Estas permissões na conta de {{customer}} na {{company}} não foram concedidas a você: {{permissions}}.",
        "As permissões que você já tem continuam como estão.",
      ),
    },
    OwnerChanged: {
      subject: "A conta de {{customer}} mudou de titular",
      body: letter(
        "A conta de {{customer}} na {{company}} agora pertence a {{owner}}.",
        "As formas de pagamento do titular anterior foram excluídas. Até que uma nova seja adicionada, nada é cobrado automaticamente, e as novas faturas precisam ser pagas manualmente.",
        "Se você não esperava por isso, entre em contato conosco imediatamente.",
      ),
    },
    AccountsMerged: {
      subject: "Duas contas na {{company}} agora são uma só",
      body: letter(
        "A conta de {{other}} ({{email}}) na {{company}} agora faz parte da conta de {{customer}}. Os serviços, domínios, faturas e chamados dela estão lá, e quem tinha acesso a uma das duas agora tem acesso a tudo.",
        "Se você não esperava por isso, entre em contato conosco imediatamente.",
      ),
    },
    AccountsSplit: {
      subject: "Sua conta na {{company}} voltou a ser independente",
      body: letter(
        "A conta de {{customer}} na {{company}} não está mais unida à de {{other}} ({{email}}). Cada uma voltou a ter seus próprios serviços, domínios, faturas e chamados, e quem antes tinha acesso a apenas uma das duas voltou a ter acesso somente a ela.",
        "Se você não esperava por isso, entre em contato conosco imediatamente.",
      ),
    },
    AccountOffered: {
      subject: "{{owner}} quer transferir a conta de {{customer}} para você",
      body: letter(
        "{{owner}} quer transferir para você a conta de {{customer}} na {{company}}.",
        "Ela será sua assim que você aceitar. Você pode aceitar ou recusar aqui até {{until}}:\n{{link}}",
      ),
    },
    OfferDeclined: {
      subject: "{{invited}} não vai assumir a conta",
      body: letter(
        "{{invited}} não quer assumir a conta de {{customer}} na {{company}}.",
        "A conta continua sendo sua. Você pode oferecê-la a outro membro.",
      ),
    },
    AccountClosed: {
      subject: "A conta de {{customer}} foi encerrada",
      body: letter(
        "A conta de {{customer}} na {{company}} foi encerrada. Ninguém mais pode entrar nela, e nada mais é cobrado.",
        "Se você não esperava por isso, entre em contato conosco imediatamente. Podemos reabrir a conta.",
      ),
    },
    SignatureWanted: {
      subject: "Para assinar: {{file}}",
      body: letter(
        "Assine “{{file}}” e envie de volta para nós.",
        given("dueOn", "O prazo é {{dueOn}}."),
        "Você pode baixar o arquivo e enviá-lo assinado aqui:\n{{link}}",
      ),
    },
    EmailChanged: {
      subject: "Seu endereço de acesso foi alterado",
      body: letter(
        "A partir de agora, você entra na {{company}} com {{email}}, e não mais com este endereço.",
        "Se você não fez esta alteração, entre em contato conosco imediatamente, pois outra pessoa pode conseguir entrar em seu nome.",
      ),
    },
    EmailReplaced: {
      subject: "Seu endereço de acesso foi alterado",
      body: letter(
        "A partir de agora, você entra na {{company}} com {{email}}, e não mais com este endereço.",
        "Se você não fez esta alteração, desfaça-a aqui até {{until}}. Todos os dispositivos serão desconectados, e você escolherá uma nova senha:\n{{link}}",
      ),
    },
    SignInChanged: {
      subject: "Seu acesso à {{company}} foi alterado",
      body: letter(
        "{{change}}",
        "Se não foi você, escolha imediatamente uma nova senha e entre em contato conosco, pois outra pessoa pode conseguir entrar em seu nome.",
      ),
    },
    NewSignIn: {
      subject: "Novo acesso à {{company}}",
      body: letter(
        "Alguém entrou em seu nome na {{company}} com um navegador que você ainda não tinha usado lá, ou não usou mais desde que todas as suas sessões foram encerradas.",
        "Horário: {{at}}\nDispositivo: {{device}}\nEndereço de rede: {{origin}}",
        "Se foi você, não é preciso fazer nada. Se não foi, escolha imediatamente uma nova senha e saia de todos os outros lugares:\n{{link}}",
      ),
    },
    AddressChanged: {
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
    OrderCancelled: {
      subject: "Seu pedido {{order}} foi cancelado",
      body: letter(
        "Seu pedido {{order}} foi cancelado.",
        given("message", "{{message}}"),
        "Você pode ver o pedido aqui:\n{{link}}",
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
        "A fatura {{invoice}} venceu em {{dueOn}} e ainda não foi paga. Este é o {{notice}}º aviso de atraso.",
        "Valor a pagar: {{balance}}\nAtraso: {{daysLate}}",
        given("suspendOn", "Se o pagamento não chegar antes, seu serviço será suspenso em {{suspendOn}}."),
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
    PaymentPending: {
      subject: "Pagamento de {{invoice}} em andamento",
      body: letter(
        "Seu pagamento de {{invoice}} está em andamento. Pode levar alguns dias até o dinheiro chegar.",
        "Valor: {{balance}}",
        "Você não precisa fazer nada, nem deve pagar de novo. Escreveremos quando o dinheiro chegar ou se o pagamento falhar. Vamos aguardá-lo até {{awaitedUntil}} e não enviaremos lembretes antes disso.",
        "Você pode acompanhar o andamento aqui:\n{{link}}",
      ),
    },
    PaymentFailed: {
      subject: "Falha no pagamento: {{invoice}}",
      body: letter(
        "O pagamento de {{invoice}} não foi concluído.",
        "Valor a pagar: {{balance}}\nVencimento: {{dueOn}}",
        "Verifique a forma de pagamento ou pague aqui:\n{{link}}",
      ),
    },
    ChargeAhead: {
      subject: "Vamos cobrar {{balance}} por {{invoice}} em {{day}}",
      body: letter(
        "Vamos cobrar {{invoice}} automaticamente em {{day}}.",
        "Valor: {{balance}}\nForma de pagamento: {{description}}",
        "Se você preferir pagar de outra forma, pode fazer isso até lá:\n{{link}}",
      ),
    },
    ChargeImpossible: {
      subject: "Nenhuma forma de pagamento para {{invoice}}",
      body: letter(
        "Queríamos cobrar {{invoice}} automaticamente, mas não há nenhuma forma de pagamento salva para isso.",
        "Valor a pagar: {{balance}}\nVencimento: {{dueOn}}",
        "Pague aqui. Lá você também pode salvar uma forma de pagamento para a próxima vez:\n{{link}}",
      ),
    },
    PayMethodEnding: {
      subject: "Seu cartão {{description}} vence este mês",
      body: letter(
        "Seu cartão {{description}} é válido até {{validUntil}}. Depois disso, não poderemos mais cobrar suas renovações nele.",
        "Se o seu banco enviou um cartão novo, adicione-o ou informe a nova data de validade aqui:\n{{link}}",
      ),
    },
    PaymentReminder: {
      subject: "Lembrete de pagamento: {{invoice}}",
      body: letter(
        "Ainda há um valor a pagar nestas faturas: {{invoice}}.",
        details(["Valor a pagar: ", "balance"], ["Vencimento: ", "dueOn"], ["Atraso: ", "daysLate"]),
        given(
          "awaitedUntil",
          "Conforme combinado, aguardamos o seu pagamento até {{awaitedUntil}}. Até lá, nada será suspenso e você não receberá outros lembretes.",
        ),
        given("link", "Você pode pagar aqui:\n{{link}}"),
        paidMeanwhile,
      ),
    },
    PaymentRequested: {
      subject: "Pagar em conjunto: {{invoice}}",
      body: letter(
        "Você pode pagar estas faturas com um único pagamento: {{invoice}}.",
        "Total a pagar: {{balance}}\nPrimeiro vencimento: {{dueOn}}",
        "Você pode pagar aqui:\n{{link}}",
      ),
    },
    PaymentShared: {
      subject: "Fatura de {{customer}}: {{invoice}}",
      body: letter(
        "{{customer}} pede que você pague: {{invoice}}.",
        given("message", "{{message}}"),
        "A pagar: {{balance}}\nVencimento: {{dueOn}}",
        "Você pode pagar aqui até {{validUntil}}, sem ter uma conta:\n{{link}}",
      ),
    },
    SharedPaid: {
      subject: "Pagamento de {{invoice}} recebido",
      body: letter("Agradecemos pelo pagamento. {{invoice}} de {{customer}}, no valor de {{total}}, está paga."),
    },
    PaymentRefunded: {
      subject: "Reembolso da fatura {{invoice}}",
      body: letter(
        "Reembolsamos {{amount}} do seu pagamento da fatura {{invoice}}. Pode levar alguns dias até o dinheiro chegar a você.",
        "Você pode consultar a fatura aqui:\n{{link}}",
      ),
    },
    PaymentCredited: {
      subject: "Crédito da fatura {{invoice}}",
      body: letter(
        "Adicionamos {{amount}} do seu pagamento da fatura {{invoice}} ao crédito da sua conta. Você pode usá-lo em outras faturas.",
        "Você pode consultar a fatura aqui:\n{{link}}",
      ),
    },
    PaymentRecorded: {
      subject: "Pagamento recebido: {{amount}}{{#invoice}} para {{invoice}}{{/invoice}}",
      body: letter(
        "Agradecemos pelo pagamento. Recebemos {{amount}}.",
        "Data: {{day}}\nReferência: {{reference}}{{#invoice}}\nFaturas: {{invoice}}{{/invoice}}{{#credit}}\nCrédito atual: {{credit}}{{/credit}}",
        "Você pode consultar todos os pagamentos do mês aqui:\n{{link}}",
      ),
    },
    PayoutRecorded: {
      subject: "Repasse para você: {{amount}}",
      body: letter(
        "Pagamos {{amount}} a você.",
        "Data: {{day}}\nReferência: {{reference}}{{#credit}}\nCrédito atual: {{credit}}{{/credit}}",
        "Você pode consultar todos os pagamentos do mês aqui:\n{{link}}",
      ),
    },
    CreditChanged: {
      subject: "Seu crédito mudou: {{amount}}",
      body: letter(
        "Alteramos o crédito da sua conta.",
        "Alteração: {{amount}}\nMotivo: {{reason}}\nCrédito atual: {{credit}}",
        "Você pode consultar todas as alterações aqui:\n{{link}}",
      ),
    },
    CreditNoteIssued: {
      subject: "Nota de crédito {{note}} da fatura {{invoice}}",
      body: letter(
        "Esta é a nota de crédito {{note}}, no valor de {{total}}. Ela corrige a fatura {{invoice}}.",
        "Motivo: {{reason}}",
        "Você pode consultar a fatura aqui:\n{{link}}",
      ),
    },
    DebitNoteIssued: {
      subject: "Nota de débito {{note}} da fatura {{invoice}}",
      body: letter(
        "Esta é a nota de débito {{note}}, no valor de {{total}}. Ela se soma à fatura {{invoice}}.",
        "Motivo: {{reason}}",
        "Valor a pagar: {{balance}}\nVencimento: {{dueOn}}",
        "Você pode consultá-la e pagá-la aqui:\n{{link}}",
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
    ServicePassword: {
      subject: `Nova senha: ${service}`,
      body: letter(
        `O seu serviço ${service} tem uma nova senha.`,
        "Este link mostra a senha uma única vez, até {{until}}:\n{{link}}",
      ),
    },
    MailboxSettings: {
      subject: "Caixa de e-mail: {{mailbox}}",
      body: letter(
        "A caixa de e-mail {{mailbox}} está pronta. Os programas de e-mail precisam destas configurações.",
        details(["Nome de usuário: ", "mailbox"], ["Servidor: ", "server"]),
        "Entrada: IMAP, porta 993, SSL/TLS\nSaída: SMTP, porta 465, SSL/TLS",
        "Quem criou a caixa de e-mail sabe a senha.",
      ),
    },
    ServiceSuspended: {
      subject: `Serviço suspenso: ${service}`,
      body: letter(
        `O seu serviço ${service} foi suspenso.`,
        "Motivo: {{reason}}",
        given("resumesOn", "Ele voltará a ficar disponível em {{resumesOn}}."),
        "Você encontra os detalhes aqui:\n{{link}}",
      ),
    },
    ServiceUnsuspended: {
      subject: `Serviço reativado: ${service}`,
      body: letter(`O seu serviço ${service} está ativo novamente.`, "Você pode gerenciá-lo aqui:\n{{link}}"),
    },
    ServiceChanged: {
      subject: `Serviço alterado: ${service}`,
      body: letter(
        `O seu serviço foi alterado. Agora você tem ${service}.{{#price}} Ele custa {{price}} ({{cycle}}).{{/price}}`,
        "Você pode gerenciá-lo aqui:\n{{link}}",
      ),
    },
    PricesChanged: {
      subject: "Novos preços a partir de {{day}}",
      body: letter(
        "A partir de {{day}}, estes preços mudam:",
        "{{items}}",
        "{{#reason}}{{reason}}{{/reason}}",
        "O novo preço vale a partir da primeira renovação nesse dia ou depois. O que já foi pago não muda.",
        "Você encontra seus serviços e domínios aqui:\n{{link}}",
      ),
    },
    UsageWarning: {
      subject: `{{share}} da quantidade incluída usados: ${service}`,
      body: letter(
        `O seu serviço ${service} já usou {{share}} do que o mês inclui.`,
        "{{metric}}: {{used}}\nIncluído: {{included}}",
        "O que passar disso é cobrado pelos preços do plano, na fatura emitida depois do fim do mês.",
        "Você pode ver o uso e definir um limite aqui:\n{{link}}",
      ),
    },
    UsageLimitReached: {
      subject: `Limite de uso atingido: ${service}`,
      body: letter(
        `O uso do seu serviço ${service} neste mês chegou ao limite que você definiu.`,
        "Até agora: {{amount}}\nLimite: {{limit}}",
        "O serviço continua, e o que ele usa é cobrado. Aqui você pode mudar o limite ou pedir que o serviço seja suspenso quando ele for atingido:\n{{link}}",
      ),
    },
    CancellationReceived: {
      subject: `O seu cancelamento: ${service}`,
      body: letter(
        `Recebemos o seu pedido de cancelamento de ${service}. {{#endsOn}}O serviço funciona até {{endsOn}} e depois é excluído com todos os dados.{{/endsOn}}{{^endsOn}}O serviço está sendo excluído com todos os dados.{{/endsOn}}`,
        "Se não era isso que você queria, escreva para nós imediatamente:\n{{link}}",
      ),
    },
    ServiceEnding: {
      subject: `Serviço termina: ${service}`,
      body: letter(
        `O seu serviço ${service} funciona até {{endsOn}} e depois é excluído com todos os dados.`,
        given("reason", "Motivo: {{reason}}"),
        "Salve até lá o que você precisa. Se tiver alguma dúvida, escreva para nós:\n{{link}}",
      ),
    },
    LastDayAhead: {
      subject: `Termina em {{endsOn}}: ${service}`,
      body: letter(
        `O seu serviço ${service} funciona até {{endsOn}} e depois é excluído com todos os dados.`,
        given("change", "Para continuar com ele, mude de plano até lá:\n{{change}}"),
        "Salve até lá o que você precisa. O seu serviço está aqui:\n{{link}}",
      ),
    },
    ServiceEnded: {
      subject: `Serviço encerrado: ${service}`,
      body: letter(
        `O seu serviço ${service} foi encerrado. Nada mais será cobrado por ele.`,
        "Se precisar dele novamente ou tiver alguma dúvida, escreva para nós.",
      ),
    },
    HoldingsGiven: {
      subject: "Transferido para outro cliente: {{holdings}}",
      body: letter(
        "Transferimos da sua conta para a de outro cliente: {{holdings}}.",
        "Nada mais será cobrado de você por isso. As suas faturas continuam na sua conta.",
        "Se você não sabia disso, escreva para nós.",
      ),
    },
    HoldingsTaken: {
      subject: "Transferido para a sua conta: {{holdings}}",
      body: letter(
        "Transferimos para a sua conta: {{holdings}}.",
        "A partir de agora, a cobrança é feita a você. Você encontra tudo aqui:\n{{link}}",
      ),
    },
    DomainRegistered: {
      subject: "O domínio {{domain}} está registrado",
      body: letter(
        "O domínio {{domain}} agora está registrado para você{{#expiresOn}} até {{expiresOn}}{{/expiresOn}}.",
        "Você pode gerenciá-lo aqui:\n{{link}}",
      ),
    },
    TransferCodeMissing: {
      subject: "Falta o código de transferência de {{domain}}",
      body: letter(
        "A transferência do domínio {{domain}} para nós pode começar assim que tivermos o código de transferência. Você o obtém no registrador atual, que talvez o chame de código de autorização ou código EPP. O domínio não pode estar bloqueado lá.",
        "Você pode informar o código aqui:\n{{link}}",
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
        "Muitas vezes o domínio ainda está bloqueado no registrador atual ou o código de transferência perdeu a validade. Quando isso estiver resolvido, você pode iniciar a transferência novamente com um novo código.",
        "Você pode fazer isso aqui:\n{{link}}",
      ),
    },
    DomainRenewed: {
      subject: "O domínio {{domain}} foi renovado",
      body: letter(
        "O domínio {{domain}} foi renovado{{#expiresOn}} até {{expiresOn}}{{/expiresOn}}.",
        "Você pode gerenciá-lo aqui:\n{{link}}",
      ),
    },
    DomainFree: {
      subject: "{{domain}} está disponível",
      body: letter(
        "O domínio {{domain}}, que estava em uso quando você pediu este aviso, agora está disponível. Fica com ele quem fizer o pedido primeiro.",
        "Você pode registrá-lo aqui:\n{{link}}",
        "Este é o único aviso sobre ele. Se outra pessoa for mais rápida, você pode pedir o monitoramento de novo.",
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
    TicketFee: {
      subject: "{{subject}}",
      body: letter(
        "Para a sua solicitação {{ticket}}, podemos fazer isto assim que você aceitar:",
        "{{description}}\nNo máximo: {{total}}\nVálido até: {{validUntil}}",
        given("link", "Você pode aceitar ou recusar aqui:\n{{link}}"),
      ),
    },
    TicketLink: {
      subject: "{{subject}}",
      body: letter(
        "Aqui está um novo link para a sua solicitação {{ticket}}. Ele vale até {{validUntil}}, e os anteriores não funcionam mais.",
        given("link", "{{link}}"),
      ),
    },
    TicketClosed: {
      subject: "{{subject}}",
      body: letter(
        "Como não tivemos notícias suas há algum tempo, encerramos a sua solicitação {{ticket}}. Se ainda houver algo em aberto, basta responder a este e-mail para reabri-la.",
        given("link", "Todas as mensagens estão aqui:\n{{link}}"),
        given("opinion", "Como foi a nossa ajuda? Conte para nós aqui:\n{{opinion}}"),
      ),
    },
    TicketOpinion: {
      subject: "Como foi a nossa ajuda? {{subject}}",
      body: letter(
        "Encerramos a sua solicitação {{ticket}}. Como foi a nossa ajuda?",
        given("link", "Leva só um minuto para nos contar:\n{{link}}"),
      ),
    },
    MailRefused: {
      subject: "Sua mensagem não foi aceita",
      body: letter("Sua mensagem{{#subject}} “{{subject}}”{{/subject}} não foi aceita, e ninguém a leu.", "{{reason}}"),
    },
    IssueTold: {
      subject: "{{status}}: {{subject}}",
      body: letter(
        "Há novidades sobre “{{subject}}”: {{status}}",
        "{{message}}",
        given("until", "Término previsto: {{until}}"),
        given("link", "Tudo o que informamos sobre isso está aqui:\n{{link}}"),
      ),
    },
    WorkAhead: {
      subject: "Trabalhos planejados: {{subject}}",
      body: letter(
        "Vamos trabalhar em nossa rede.",
        "Início: {{at}}{{#until}}\nTérmino previsto: {{until}}{{/until}}",
        "{{message}}",
        given("link", "Mais detalhes estão aqui:\n{{link}}"),
      ),
    },
    IssueSummary: {
      subject: "O que aconteceu: {{subject}}",
      body: letter(
        "O incidente terminou. Veja o que aconteceu e o que estamos fazendo a respeito:",
        "{{message}}",
        given("link", "As medidas e todo o andamento estão aqui:\n{{link}}"),
      ),
    },
    StockWaitInvited: {
      subject: "Confirme: lista de espera de {{product}}",
      body: letter(
        "Alguém nos pediu para avisar este endereço quando {{product}} estiver disponível de novo. Se foi você, abra este link até {{validUntil}}:\n{{link}}",
        "Se não foi você, ignore esta mensagem. Não enviaremos outras.",
      ),
    },
    StockArrived: {
      subject: "{{product}} está disponível",
      body: letter(
        "{{product}} está disponível de novo e reservado para você até {{until}}.",
        "Você pode contratar aqui:\n{{link}}",
        "Depois disso, a reserva passa para a próxima pessoa da lista de espera.",
      ),
    },
    FollowerInvited: {
      subject: "Confirme: status da rede de {{company}}",
      body: letter(
        "Alguém nos pediu para enviar a este endereço avisos sobre nossa rede. Se foi você, abra este link até {{validUntil}}:\n{{link}}",
        "Se não foi você, ignore esta mensagem. Não enviaremos outras.",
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
    QuoteShared: {
      subject: "Orçamento {{quote}} para {{customer}}: {{subject}}",
      body: letter(
        "Um pedido para {{customer}} aguarda uma decisão: {{subject}}",
        given("message", "{{message}}"),
        "{{items}}",
        "Total: {{total}}\nVálido até: {{validUntil}}",
        given("link", "Você pode consultá-lo e aceitá-lo aqui:\n{{link}}"),
      ),
    },
    QuoteEnding: {
      subject: "Orçamento {{quote}} válido até {{validUntil}}: {{subject}}",
      body: letter(
        "Nosso orçamento vence em breve: {{subject}}",
        "{{items}}",
        "Total: {{total}}\nVálido até: {{validUntil}}",
        given("link", "Você pode consultá-lo e aceitá-lo aqui:\n{{link}}"),
      ),
    },
    QuoteAccepted: {
      subject: "Orçamento {{quote}} aceito: {{subject}}",
      body: letter(
        "Agradecemos por aceitar o orçamento {{quote}}. Foi isto que combinamos: {{subject}}",
        "{{items}}",
        `Total: {{total}}\n${details(["Entrada: ", "deposit"], ["Restante: ", "rest"])}`,
        "{{#deposit}}Próximos passos: a entrada vence em {{dueOn}} e o restante em {{restOn}}. Você recebe uma fatura para cada parte, em mensagens separadas.{{/deposit}}{{^deposit}}Próximos passos: você recebe a fatura em uma mensagem separada. Ela vence em {{dueOn}}.{{/deposit}}",
        "Você pode ver e pagar a fatura aqui:\n{{link}}",
      ),
    },
    QuoteMessage: {
      subject: "Orçamento {{quote}}: resposta de {{actor}}",
      body: letter(
        "{{actor}} escreveu sobre o orçamento “{{subject}}”:",
        "{{message}}",
        "Você pode ver o orçamento e responder aqui:\n{{link}}",
      ),
    },
    ProjectMessage: {
      subject: "{{project}}: mensagem de {{actor}}",
      body: letter(
        "{{actor}} escreveu sobre o projeto “{{project}}”:",
        "{{message}}",
        "Você pode ver o projeto e responder aqui:\n{{link}}",
      ),
    },
    TaskWaiting: {
      subject: "{{project}} – a confirmar: {{task}}",
      body: letter(
        "No projeto “{{project}}”, esta tarefa aguarda a sua confirmação: {{task}}",
        given("dueOn", "O prazo é {{dueOn}}."),
        "Você pode confirmar ou devolver a tarefa aqui:\n{{link}}",
      ),
    },
    TaskAnswered: {
      subject: "{{project}} – {{event}}: {{task}}",
      body: letter(
        "Esta foi a resposta à tarefa “{{task}}” do projeto “{{project}}”.",
        "Resposta: {{event}}",
        given("details", "{{details}}"),
        given("message", "Observação: {{message}}"),
        "Você pode ver o projeto aqui:\n{{link}}",
      ),
    },
    CommissionPaid: {
      subject: "Sua comissão: {{amount}}",
      body: letter(
        "Adicionamos {{amount}} de comissão de afiliado ao crédito da sua conta. Agradecemos pelas indicações.",
      ),
    },
    PayoutRequested: {
      subject: "Pagamento de {{amount}} solicitado",
      body: letter(
        "Recebemos sua solicitação de pagamento de {{amount}}. Vamos enviar o valor para a conta bancária de {{holder}} com final {{ending}} e avisar você assim que ele for enviado.",
        "Se você não fez essa solicitação, fale conosco imediatamente.",
      ),
    },
    PayoutSent: {
      subject: "Pagamento de {{amount}} enviado",
      body: letter(
        "Enviamos {{amount}} para a conta bancária de {{holder}} com final {{ending}}.",
        "Identificação: {{reference}}",
      ),
    },
    PayoutDeclined: {
      subject: "Pagamento de {{amount}} recusado",
      body: letter(
        "Não podemos fazer o pagamento de {{amount}} que você solicitou.",
        "Motivo: {{reason}}",
        "O valor está novamente disponível na sua conta.",
      ),
    },
    AffiliateMonthly: {
      subject: "Seu programa de afiliados: {{period}}",
      body: letter(
        "Estes são os seus números no programa de afiliados em {{period}}.",
        "Serviços pedidos: {{referred}}\nComissão ganha: {{earned}}\nComissão paga: {{paidOut}}",
        "Esta é a situação da sua comissão hoje.",
        "Disponível para pagamento: {{payable}}\nAinda não confirmada: {{maturing}}",
        "Você pode ver todos os detalhes aqui:\n{{link}}",
      ),
    },
    Statement: {
      subject: "Extrato da sua conta: {{period}}",
      body: letter(
        "Segue em anexo o extrato da sua conta referente a {{period}}.",
        "Saldo no fim: {{closing}}",
        given("link", "Você também pode vê-lo aqui:\n{{link}}"),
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
    StaffProfileChanged: {
      subject: "{{customer}} alterou seus dados",
      body: paragraphs("{{customer}} alterou os dados da conta:", "{{changes}}", "O cliente está aqui:\n{{link}}"),
    },
    StaffFileReceived: {
      subject: "Arquivo de {{customer}}: {{file}}",
      body: paragraphs("{{customer}} enviou o arquivo “{{file}}”.", "Os arquivos do cliente estão aqui:\n{{link}}"),
    },
    StaffDomains: {
      subject: "Diferenças nos registradores",
      body: paragraphs(
        "Os registradores têm dados destes domínios diferentes dos que estavam aqui:",
        "{{items}}",
        "{{link}}",
      ),
    },
    StaffKeyEnding: {
      subject: "A chave de API “{{description}}” expira em {{until}}",
      body: paragraphs(
        "Sua chave de API “{{description}}”, que termina em {{ending}}, é válida até {{until}}. Depois disso, os programas que a usam serão recusados.",
        given("at", "Último uso: {{at}}"),
        "A chave que a substitui tem os mesmos direitos. A anterior continua válida por alguns dias, para que você possa configurar a nova com calma:\n{{link}}",
      ),
    },
    StaffTicketRule: {
      subject: "Chamado à espera: {{subject}} ({{rule}})",
      body: paragraphs(
        "O chamado {{ticket}} está esperando há tempo demais, segundo a regra “{{rule}}”. A última mensagem, de {{customer}}:",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffReplyDue: {
      subject: "Resposta até {{dueBy}}: {{subject}}",
      body: paragraphs(
        "O chamado {{ticket}} deve ser respondido até {{dueBy}}. A mensagem que espera resposta, de {{customer}}:",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffAnswerUnsent: {
      subject: "Não enviada: resposta a {{subject}}",
      body: paragraphs(
        "Sua resposta no chamado {{ticket}} de {{customer}} não foi enviada. Ela ficou lá como rascunho.",
        "Motivo: {{reason}}",
        "A última mensagem no chamado:",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffTicketNews: {
      subject: "Novidade: {{subject}}",
      body: paragraphs(
        "{{actor}} fez algo no chamado {{ticket}}, que você acompanha:",
        "{{event}}",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffMention: {
      subject: "{{actor}} citou você: {{subject}}",
      body: paragraphs("{{actor}} citou você em uma nota do chamado {{ticket}}:", "{{message}}", "{{link}}"),
    },
    StaffProjectNews: {
      subject: "Novidade: {{project}}",
      body: paragraphs("{{actor}} fez algo no projeto “{{project}}”, que você acompanha:", "{{event}}", "{{link}}"),
    },
    StaffProjectMention: {
      subject: "{{actor}} citou você: {{project}}",
      body: paragraphs("{{actor}} citou você em uma mensagem do projeto “{{project}}”:", "{{message}}", "{{link}}"),
    },
    StaffCancellation: {
      subject: "Cancelamento: {{product}}{{#domain}} – {{domain}}{{/domain}}",
      body: paragraphs(
        "{{customer}} quer encerrar este serviço: {{product}}{{#domain}} – {{domain}}{{/domain}}",
        "Quando: {{endsOn}}",
        given("reason", "Motivo: {{reason}}"),
        "{{link}}",
      ),
    },
    StaffQuoteAnswered: {
      subject: "Orçamento {{quote}} – {{event}}",
      body: paragraphs(
        "{{customer}} respondeu a este orçamento: {{subject}}",
        "Orçamento: {{quote}}\nResposta: {{event}}\nTotal: {{total}}",
        "{{link}}",
      ),
    },
    StaffQuoteMessage: {
      subject: "Orçamento {{quote}} – {{#event}}{{event}}{{/event}}{{^event}}mensagem de {{customer}}{{/event}}",
      body: paragraphs(
        "{{customer}} escreveu sobre este orçamento: {{subject}}",
        given("event", "{{event}}"),
        given("details", "{{details}}"),
        given("message", "{{message}}"),
        "{{link}}",
      ),
    },
    StaffTodo: {
      subject: "A fazer: {{todo}}",
      body: paragraphs(
        "Isto precisa ser feito: {{todo}}",
        given("dueOn", "Até: {{dueOn}}"),
        given("details", "{{details}}"),
        "{{link}}",
      ),
    },
    StaffView: {
      subject: "{{view}}: novidades ({{count}})",
      body: paragraphs("Novidades na visualização “{{view}}”: {{count}}", given("details", "{{details}}"), "{{link}}"),
    },
    StaffReports: {
      subject: "Relatórios: {{period}}",
      body: "Período: {{period}}\n\n{{#reports}}{{report}}\n{{details}}{{#reason}}\n{{reason}}{{/reason}}{{#link}}\n{{link}}{{/link}}\n\n{{/reports}}",
    },
    StaffSummary: {
      subject: "Tarefas diárias de {{day}}{{#failures}}: {{failures}} com falha{{/failures}}",
      body: paragraphs(
        "Isto foi feito em {{day}}:",
        "{{details}}",
        given("failures", "Com falha: {{failures}}"),
        given("heldBack", "Aguardando aprovação:\n{{heldBack}}"),
        "Todos os detalhes:\n{{link}}",
      ),
    },
    StaffNoteMention: {
      subject: "{{actor}} citou você: {{customer}}",
      body: paragraphs("{{actor}} citou você em uma nota sobre o cliente {{customer}}:", "{{message}}", "{{link}}"),
    },
    StaffDigest: {
      subject: "Resumo de {{day}}",
      body: "O que chegou desde o último resumo:\n\n{{#entries}}{{at}} – {{subject}}\n{{link}}\n\n{{/entries}}",
    },
    StaffFailure: {
      subject: "Falha: {{task}}{{#subject}} – {{subject}}{{/subject}}",
      body: paragraphs(
        "Esta tarefa falhou: {{task}}{{#subject}} – {{subject}}{{/subject}}",
        "Motivo: {{reason}}",
        "Você pode repeti-la ou descartá-la aqui:\n{{link}}",
      ),
    },
    StaffDispute: {
      subject: "Contestado: {{amount}} de {{customer}}",
      body: paragraphs(
        "{{customer}} contesta {{amount}} do pagamento {{payment}} via {{provider}}. Motivo: {{reason}}",
        "{{#dueBy}}Você pode responder até {{dueBy}}.{{/dueBy}}{{^dueBy}}Por enquanto, não é preciso responder.{{/dueBy}}",
        "A disputa está aqui:\n{{link}}",
      ),
    },
    StaffDisputeDecided: {
      subject: "Disputa decidida: {{amount}} de {{customer}}",
      body: paragraphs(
        "A disputa de {{customer}} sobre {{amount}} do pagamento {{payment}} via {{provider}} foi decidida.",
        "{{event}}",
        "A disputa está aqui:\n{{link}}",
      ),
    },
    StaffRefundFailed: {
      subject: "Reembolso com falha: {{customer}}",
      body: paragraphs(
        "{{customer}} não recebeu um reembolso: {{event}}",
        "O que foi registrado continua como está até você resolver. O pagamento está aqui:\n{{link}}",
      ),
    },
    StaffDelivery: {
      subject: "Fatura eletrônica para {{customer}}: {{event}}",
      body: paragraphs(
        "{{event}}",
        "Cliente: {{customer}}",
        given("reason", "Resposta do ponto de acesso: {{reason}}"),
        "A fatura está aqui:\n{{link}}",
      ),
    },
    StaffServer: {
      subject: "{{event}}",
      body: paragraphs(
        "{{event}}",
        "A cada minuto, o wsctl tenta se conectar ao servidor a partir da máquina em que roda. O último resultado está aqui:\n{{link}}",
      ),
    },
    StaffMailReturned: {
      subject: "E-mail para {{email}} devolvido",
      body: paragraphs(
        "Não foi possível entregar um e-mail a {{email}}.",
        given("customer", "Cliente: {{customer}}"),
        "Resposta do servidor de e-mail: {{reason}}",
        "Provavelmente ninguém lê o que é enviado a este endereço. Você não será avisado de outros que forem devolvidos de lá durante um mês. O e-mail está aqui:\n{{link}}",
      ),
    },
    StaffCampaignHalted: {
      subject: "Campanha interrompida: {{event}}",
      body: paragraphs(
        "A campanha “{{event}}” não está avançando.",
        "Motivo: {{reason}}",
        "Depois de resolver isso, você pode iniciá-la ou retomá-la aqui:\n{{link}}",
      ),
    },
    StaffVisitorBlocked: {
      subject: "Tentativas demais de acesso como {{email}}",
      body: paragraphs(
        "Alguém na rede {{network}} tentou entrar como equipe vezes demais sem sucesso, a última delas como {{email}}.",
        "Ninguém pode entrar com senha a partir dela até {{until}}.",
        "Se não foi você nem alguém da equipe, veja o que mais veio dessa rede e bloqueie-a por mais tempo se for preciso:\n{{link}}",
      ),
    },
    StaffEvent: {
      subject: "Evento: {{event}}",
      body: paragraphs("{{event}}", "{{details}}", given("link", "Veja aqui:\n{{link}}")),
    },
  },
  action: {
    accept_invitation: "Aceitar convite",
    see_members: "Abrir membros",
    see_accounts: "Abrir contas",
    answer: "Responder",
    check_details: "Conferir dados",
    choose_password: "Escolher uma senha",
    keep_second_step: "Manter a segunda etapa",
    take_back: "Recuperar endereço",
    see_password: "Mostrar a senha",
    confirm_address: "Confirmar endereço",
    open: "Abrir",
    pay: "Pagar agora",
    rate: "Avaliar o atendimento",
    see_account: "Abrir sua conta",
    see_issue: "Ver detalhes",
    see_blocks: "Ver redes bloqueadas",
    see_commissions: "Ver comissões",
    see_customer: "Abrir cliente",
    see_day: "Ver tarefas diárias",
    replace_key: "Substituir chave",
    see_differences: "Ver diferenças",
    see_dispute: "Abrir disputa",
    see_domain: "Ver domínio",
    order_domain: "Registrar domínio",
    order_product: "Contratar agora",
    see_failures: "Ver tarefas com falha",
    see_invoice: "Ver fatura",
    see_credit: "Ver crédito",
    see_notes: "Ver notas",
    see_order: "Abrir pedido",
    see_payment: "Abrir pagamento",
    see_pay_methods: "Ver formas de pagamento",
    see_project: "Ver projeto",
    see_files: "Ver arquivos",
    see_quote: "Ver orçamento",
    see_service: "Ver serviço",
    see_services: "Ver serviços",
    see_mail: "Ver e-mail",
    see_campaign: "Abrir campanha",
    see_servers: "Ver servidores",
    see_statement: "Ver extrato",
    see_ticket: "Abrir chamado",
    see_todo: "Abrir tarefa",
    see_view: "Abrir visualização",
    sign_in: "Entrar",
    see_sign_ins: "Ver seus acessos",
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
    replies_only: "Este endereço só aceita respostas a chamados existentes. Escreva para nós pelo nosso site.",
    ticket_closed: "Este chamado está encerrado. Escreva uma nova mensagem, sem o número dele no assunto.",
  },
  trial: {
    subject: "Um e-mail do wsctl",
    body: letter("O wsctl enviou este e-mail por {{way}}. Está funcionando."),
  },
  item: (description, amount) => `${description}: ${amount}`,
  changed: (what, before, after) => `${what}: ${before} → ${after}`,
  findings: { taken: "Adotados:", open: "Aguardando sua decisão:", more: "A página mostra mais diferenças." },
  fault: "Erro no wsctl; detalhes no log do programa",
  undelivered: (failed, of) => `${failed} de ${of} e-mails não entregues`,
  repriced: ({ cycle, next, now }) =>
    cycle === null ? `${next} em vez de ${now}` : `${next} em vez de ${now} (${cycle})`,
  renewal: {
    automatic: (price) => `Ele será renovado assim que a renovação for paga. A renovação custa ${price}.`,
    paid: "A renovação está paga e será realizada. Você não precisa fazer nada.",
    off: "A renovação automática está desativada. Se quiser manter o domínio, renove-o a tempo.",
  },
  ending: {
    news: "Você recebe esta mensagem porque pediu novidades e ofertas. Você pode cancelar a inscrição aqui:",
    following: "Você pode escolher aqui quais destas mensagens são enviadas e para quem:",
    follower: "Você recebe esta mensagem porque acompanha o status da nossa rede. Você pode cancelar a inscrição aqui:",
  },
  reports: {
    entries: "Entradas",
    tooLarge: "Sem arquivo, pois seria grande demais para um e-mail",
  },
  signInChange: {
    password: "Sua senha foi alterada",
    password_removed: "Sua senha foi removida. A partir de agora, você entra sem ela.",
    mail_codes_on: "O acesso com códigos por e-mail foi ativado",
    mail_codes_off:
      "O acesso com códigos por e-mail foi desativado. Também não é mais possível escolher uma nova senha por e-mail.",
    notices: "A partir de agora, você recebe menos e-mails sobre o seu acesso, como escolhido em “Acesso e segurança”",
    authenticator_added: "Um aplicativo autenticador foi configurado",
    authenticator_removed: "O aplicativo autenticador foi removido",
    passkey_added: "Uma chave de acesso foi adicionada",
    passkey_removed: "Uma chave de acesso foi removida",
    identity_added: "Uma conta de outro serviço foi vinculada. Você pode entrar com ela.",
    identity_removed: "Uma conta de outro serviço foi desvinculada",
    application_allowed:
      "Um aplicativo nosso agora fica sabendo quem você é quando você entra nele com o seu acesso daqui. Você pode revogar isso em “Acesso e segurança”.",
    recovery_codes: "Novos códigos de recuperação foram criados. Os anteriores não funcionam mais.",
    recovery_code_used: "Alguém entrou com um dos seus códigos de recuperação",
    second_steps_removed: "O acesso em duas etapas foi removido para você. Agora só a sua senha é suficiente.",
    let_in: "Um navegador foi autorizado por outro dos seus dispositivos, sem a segunda etapa",
  },
  disputeOutcome: {
    won: "A disputa foi ganha. O dinheiro fica com você.",
    takenBack:
      "A disputa foi perdida. O pagamento saiu dos livros, e as faturas que ele pagou devem ser pagas novamente.",
    refunded: "A disputa foi perdida. O provedor de pagamento devolve o dinheiro, o que é registrado como reembolso.",
    left: "A disputa foi perdida, mas o pagamento continua nos livros: uma parte já foi devolvida, o cliente recuperou só uma parte ou o crédito que veio dele já foi gasto. Decida no pagamento o que fazer com ele.",
  },
  sample: {
    customer: "Alex Souza",
    message: "Agradecemos pela sua mensagem.\n\nVerificamos o problema, e tudo voltou a funcionar.",
    name: "Alex Souza",
    product: "Hospedagem M",
    project: "Novo site",
    status: "Em andamento",
    reason: "Pagamento em atraso",
    event: "Prioridade: média → alta",
    rule: "Sem resposta há um dia",
    subject: "Dúvida sobre o meu site",
  },
};
