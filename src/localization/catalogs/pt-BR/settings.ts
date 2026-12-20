import type { Messages } from "../../Messages.ts";

export const settings: Messages["settings"] = {
  section: {
    company: "Empresa",
    invoices: "Faturas",
    services: "Pedidos e serviços",
    taxes: "Impostos",
    accounts: "Contas",
    security: "Acesso e segurança",
    affiliates: "Afiliados",
    support: "Suporte",
    mails: "E-mails",
    automation: "Automação",
  },
  setting: {
    companyName: { label: "Nome da empresa", help: "Aparece nas faturas, nos e-mails e no topo de cada página." },
    companyEmail: {
      label: "E-mail da empresa",
      help: "Recebe as respostas dos clientes e os avisos para a equipe que mais ninguém receberia.",
    },
    companyAddress: {
      label: "Endereço da empresa",
      help: "Aparece linha por linha nas faturas e no fim de cada e-mail.",
    },
    companyTaxId: { label: "Número fiscal", help: "Aparece nas faturas. Deixe em branco se você não tiver um." },
    companyCountry: { label: "País ou região", help: "Os endereços que ficam nele são escritos sem o seu nome." },
    language: {
      label: "Idioma padrão",
      help: "Para visitantes cujo idioma não está disponível, para textos sem tradução e para o registro de atividades.",
    },
    footerLinks: {
      label: "Links no fim de cada página",
      help: "Por exemplo, um aviso legal onde a lei o exige.",
    },
    timeZone: { label: "Fuso horário", help: "Define quando um dia começa e quando algo vence." },
    termsUrl: {
      label: "Termos de serviço",
      help: "Endereço da página com a qual os clientes concordam ao fazer um pedido.",
    },

    invoicePrefix: {
      label: "Prefixo do número da fatura",
      help: "É seguido por um número sequencial, sem lacunas.",
    },
    invoiceDaysBefore: {
      label: "Faturar com antecedência (dias)",
      help: "Quantos dias antes do vencimento uma renovação é faturada.",
    },
    remindDaysBefore: {
      label: "Lembrete de pagamento (dias)",
      help: "Quantos dias antes do vencimento é enviado um lembrete de uma fatura não paga. Deixe em branco para não enviar nenhum.",
    },
    overdueNoticeDays: {
      label: "Avisos de atraso (dias)",
      help: "Quantos dias após o vencimento os avisos são enviados, por exemplo 1, 3 e 7. As formas de pagamento salvas são cobradas novamente nesses dias.",
    },
    applyCredit: {
      label: "Pagar com crédito",
      help: "As novas faturas são pagas com o crédito do cliente, até onde ele for suficiente.",
    },
    chargeDaysBefore: {
      label: "Cobrar com antecedência (dias)",
      help: "Quantos dias antes do vencimento a forma de pagamento salva é cobrada. Com 0, a cobrança é feita no dia do vencimento.",
    },
    lateFee: {
      label: "Multa por atraso",
      help: "Acrescentada uma única vez a uma fatura em atraso: uma porcentagem do total ou um valor fixo na moeda padrão.",
    },

    suspendAfter: {
      label: "Suspender serviços (dias)",
      help: "Quantos dias após o vencimento um serviço não pago é suspenso. Deixe em branco para não suspender nada automaticamente.",
    },
    unsuspendWhenPaid: {
      label: "Reativar após o pagamento",
      help: "Um serviço suspenso por falta de pagamento é reativado assim que é pago.",
    },
    terminateAfter: {
      label: "Excluir serviços (dias)",
      help: "Quantos dias após o vencimento um serviço suspenso é excluído com todos os seus dados. O prazo precisa ser maior que o da suspensão. Deixe em branco para não excluir nada automaticamente.",
    },
    cancelOrdersAfter: {
      label: "Cancelar pedidos não pagos (dias)",
      help: "Quantos dias após o vencimento da fatura um pedido não pago é cancelado. Deixe em branco para manter os pedidos não pagos.",
    },
    restAfter: {
      label: "Marcar clientes como inativos (dias)",
      help: "Quantos dias após o último acesso um cliente sem nada ativo nem em aberto passa a contar como inativo. Um pedido o torna ativo de novo. Deixe vazio para que só a equipe decida.",
    },
    creditDowngrades: {
      label: "Crédito na troca por um plano menor",
      help: "Clientes que mudam para um plano mais barato recebem como crédito a diferença referente ao período já pago.",
    },
    acceptPaidOrders: {
      label: "Aceitar pedidos pagos automaticamente",
      help: "Caso contrário, a equipe aceita cada pedido. Os produtos que são ativados depois da aceitação esperam por ela.",
    },
    cancellation: {
      label: "Cancelamento pelos clientes",
      help: "Os clientes podem solicitar o fim de um serviço, imediatamente ou ao fim do período pago.",
    },
    panelLinks: {
      label: "Links nos painéis dos serviços",
      help: "O cPanel os mostra em cada conta, nesta ordem, e eles levam a estas páginas daqui. Se os links que fazem o login de clientes estiverem permitidos, eles fazem o login do titular da conta.",
    },

    taxes: { label: "Cobrar impostos", help: "São calculados de acordo com as regras de impostos." },
    taxInclusive: {
      label: "Preços com impostos incluídos",
      help: "Quem não paga impostos paga o preço sem o imposto do seu país. Caso contrário, os impostos são acrescentados aos preços.",
    },
    taxCompound: {
      label: "Aplicar o segundo imposto sobre o primeiro",
      help: "O segundo imposto é calculado sobre o valor que já inclui o primeiro.",
    },
    taxPerLine: {
      label: "Arredondar os impostos por item",
      help: "Cada imposto é arredondado em cada item e depois somado. Caso contrário, é arredondado uma única vez para a fatura inteira.",
    },
    taxDomains: {
      label: "Tributar domínios",
      help: "Registros, transferências e renovações de domínios são tributados.",
    },
    taxLateFees: {
      label: "Tributar multas por atraso",
      help: "Se isso é necessário depende da legislação que se aplica a você.",
    },
    taxWrittenLines: {
      label: "Tributar itens escritos à mão",
      help: "Define se um item que você escreve em uma fatura ou um orçamento vem marcado como “Com imposto”. Você pode mudar isso em cada item.",
    },

    registration: {
      label: "Quem pode criar uma conta",
      help: "A equipe sempre pode criar contas para clientes.",
    },
    verifyEmail: {
      label: "Exigir e-mail confirmado",
      help: "Os clientes só podem fazer pedidos depois de abrir o link enviado ao seu endereço.",
    },
    requiredFields: {
      label: "O que os clientes precisam informar",
      help: "Nome e e-mail são sempre necessários. O imposto é calculado pelo endereço.",
    },
    lockedFields: {
      label: "O que os clientes não podem alterar por conta própria",
      help: "Eles ainda podem preencher o que está vazio. Depois disso, só a equipe altera.",
    },
    consentBox: {
      label: "Pergunta sobre novidades e ofertas no cadastro",
      help: "Na União Europeia, entre outros lugares, uma caixa já marcada não vale como consentimento.",
    },
    consentText: {
      label: "Texto ao lado da caixa",
      help: "Diga o que você envia e com que frequência. Sem texto, o wsctl pergunta com as próprias palavras. O histórico do cliente guarda o texto exibido.",
    },
    chooseMails: {
      label: "Os clientes escolhem seus e-mails",
      help: "O proprietário da conta decide o que é enviado sobre faturas, serviços e o restante. Os e-mails sobre domínios sempre vão para alguém. Os que tratam de senhas e de acesso sempre são enviados.",
    },
    staffSecondStep: {
      label: "Exigir acesso em duas etapas da equipe",
      help: "Quem ainda não configurou, inclusive você, não pode fazer mais nada antes disso. As chaves de API continuam funcionando.",
    },
    customerSecondStep: {
      label: "Exigir acesso em duas etapas dos clientes",
      help: "Todas as pessoas que entram no lado dos clientes precisam configurá-lo antes de acessar uma conta.",
    },
    passwordLength: {
      label: "Tamanho mínimo de uma senha",
      help: "De 12 a 64 caracteres. Vale para as senhas escolhidas a partir de agora.",
    },
    passwordHistory: {
      label: "Senhas anteriores que não podem voltar",
      help: "A atual sempre conta, e mais tantas antes dela. O wsctl guarda só os hashes.",
    },
    askForLeaks: {
      label: "Consultar o Have I Been Pwned sobre senhas vazadas",
      help: "Ele conhece muito mais do que a lista que vem com o wsctl. Recebe só os cinco primeiros caracteres de um hash, que muitas senhas têm em comum, e nunca a senha. Se não responder, vale a lista do próprio wsctl.",
    },
    entryLinks: {
      label: "Links que conectam clientes",
      help: "Um programa seu, como um portal, pode pedir à API um link com o qual o cliente entra sem senha. Os clientes podem recusar isso.",
    },
    phonePin: {
      label: "PIN de telefone",
      help: "Os clientes veem um PIN na conta e o informam ao telefonar. A equipe o digita na página da pessoa e fica sabendo apenas se está certo.",
    },
    staffReset: {
      label: "A equipe pode pedir um link para escolher uma nova senha",
      help: "Sem isso, ler uma caixa de correio não basta para entrar. Um colega ou a linha de comando ainda pode gerar um link.",
    },
    blockStaffAfter: {
      label: "Tentativas de acesso da equipe antes de uma pausa",
      help: "Tantas tentativas sem sucesso da mesma rede, dentro do tempo de uma pausa, são demais. Deixe em branco para não haver pausa.",
    },
    blockStaffFor: {
      label: "Duração da pausa (minutos)",
      help: "Durante esse tempo, ninguém pode entrar como equipe a partir dessa rede.",
    },
    trustedNetworks: {
      label: "Redes que nunca são bloqueadas",
      help: "Uma por linha, como a do seu escritório. Elas sempre têm acesso, seja o que for que a lista de redes bloqueadas diga.",
    },

    affiliates: {
      label: "Programa de afiliados",
      help: "Os clientes ganham uma comissão pelos pedidos feitos por meio do seu link.",
    },
    commission: {
      label: "Comissão",
      help: "Uma porcentagem de cada pagamento ou um valor fixo na moeda padrão. Vale para os clientes que participarem a partir de agora.",
    },
    commissionMaturesAfter: {
      label: "Prazo de espera (dias)",
      help: "Quantos dias se passam até que uma comissão possa ser paga. Nesse prazo, alguns pagamentos ainda são reembolsados.",
    },
    minimumPayout: {
      label: "Pagamento mínimo",
      help: "Saldo, na moeda padrão, a partir do qual os clientes podem receber suas comissões.",
    },

    closeTicketsAfter: {
      label: "Fechar chamados respondidos (horas)",
      help: "Quantas horas após a sua resposta um chamado é fechado se o cliente não responder. Deixe em branco para manter os chamados abertos.",
    },
    reopenByMail: {
      label: "Um e-mail reabre um chamado encerrado",
      help: "Caso contrário, o e-mail é recusado e o remetente é orientado a escrever um novo.",
    },
    copiesByMail: {
      label: "Cópias para quem o e-mail menciona em Cc",
      help: "Essas pessoas passam a receber todas as respostas do chamado e podem escrever nele. Ative isto apenas se o seu servidor de e-mail verifica quem enviou cada mensagem.",
    },
    attachmentTypes: {
      label: "Tipos de arquivo permitidos",
      help: "Extensões dos arquivos que podem ser anexados a chamados, por exemplo .pdf.",
    },
    attachmentMegabytes: {
      label: "Tamanho máximo do arquivo (MB)",
      help: "Vale para cada arquivo anexado a um chamado.",
    },

    sendMails: {
      label: "Enviar e-mails",
      help: "Caso contrário, o wsctl apenas os anota no registro, por exemplo enquanto você traz seus clientes para cá.",
    },
    copyOfAll: {
      label: "Cópia de todos os e-mails",
      help: "Todo e-mail também vai para este endereço, sem que os destinatários vejam. Senhas e links que dão acesso a uma conta ficam de fora.",
    },
    staffSender: {
      label: "Remetente dos e-mails para a equipe",
      help: "Caso contrário, aparece o nome da sua empresa.",
    },
    mailHeader: {
      label: "No início de cada e-mail",
      help: "Fica acima do texto de cada e-mail para clientes. Endereços de páginas viram links.",
    },
    mailSignature: {
      label: "Assinatura",
      help: "Substitui {{signature}} em todos os e-mails. Sem texto, é uma despedida curta com o nome da sua empresa.",
    },
    mailFooter: {
      label: "No fim de cada e-mail",
      help: "Fica abaixo de cada e-mail para clientes, depois do nome e do endereço da sua empresa, por exemplo com os dados que a lei exige em comunicações comerciais.",
    },
    dailyHour: {
      label: "Hora das tarefas diárias",
      help: "Renovações, lembretes, suspensões e outras tarefas são executados uma vez por dia a partir desta hora, no seu fuso horário.",
    },
    syncDomainsEvery: {
      label: "Verificar domínios (horas)",
      help: "Quantas horas se passam até que um domínio seja comparado novamente com os dados do registrador.",
    },
    nameservers: {
      label: "Servidores de nomes padrão",
      help: "Para novos domínios, se o cliente não informar nenhum. Se estiver em branco, o registrador usa os próprios.",
    },
    keepModuleLogs: {
      label: "Manter o registro dos módulos (dias)",
      help: "Por quanto tempo as chamadas a painéis, registradores e serviços de pagamento ficam registradas.",
    },
    keepIncomingMails: {
      label: "Manter os e-mails recebidos (dias)",
      help: "Por quanto tempo os e-mails enviados aos departamentos ficam registrados. O que está em um chamado continua lá.",
    },
  },
};

export const modules: Messages["modules"] = {
  bankTransfer: "Transferência bancária",
  setting: {
    account: "Conta",
    apiKey: "Chave de API",
    apiUser: "Usuário da API",
    bridge: "Ponte de rede",
    clientId: "ID do cliente da API",
    clientSecret: "Segredo do cliente da API",
    clientIp: "Endereço IP deste servidor",
    clone: "Máquina virtual a ser clonada",
    cloudInit: "Usar cloud-init",
    cores: "Núcleos de CPU",
    customerId: "ID do cliente",
    dedicatedIp: "Endereço IP dedicado",
    diskGigabytes: "Disco (GB)",
    guest: "Tipo de convidado",
    instructions: "Instruções de pagamento",
    ip: "Endereço IP",
    memoryMegabytes: "Memória (MB)",
    node: "Nó",
    package: "Pacote",
    plan: "Plano de serviço",
    reseller: "Conta de revenda",
    resellerId: "ID de revenda",
    sandbox: "Ambiente de testes",
    saveCards: "Salvar cartões para renovações",
    secret: "Segredo",
    secretKey: "Chave secreta",
    start: "Iniciar após a criação",
    storage: "Armazenamento",
    template: "Modelo de contêiner",
    webhookId: "ID do webhook",
    webhookSecret: "Chave de assinatura do webhook",
  },
  help: {
    "banktransfer.instructions":
      "Banco, titular, agência e número da conta ou IBAN, e o que mais for necessário para a transferência.",
    "cpanel.dedicatedIp": "Cada conta recebe um endereço IP livre do servidor.",
    "cpanel.package": "Nome do pacote no WHM, com o prefixo da revenda, se houver, por exemplo reseller_basic.",
    "cpanel.reseller": "Os clientes podem criar e administrar as próprias contas.",
    "directadmin.ip": "Deixe em branco para usar o endereço IP do servidor.",
    "hmrc.clientId":
      "No Developer Hub do HMRC, no seu aplicativo, junto com o segredo. Ele precisa da API “Check a UK VAT number”, versão 2.",
    "hmrc.sandbox": "Usa test-api.service.hmrc.gov.uk, que só conhece números fictícios.",
    "namecheap.account": "A conta em que os domínios são registrados. Deixe em branco se for a do usuário da API.",
    "namecheap.apiKey": "Na sua conta da Namecheap, em Profile > Tools > API Access.",
    "namecheap.clientIp":
      "Endereço IPv4 público deste servidor. Inclua-o também na lista de endereços permitidos em API Access.",
    "namecheap.sandbox": "Usa sandbox.namecheap.com, que exige uma conta separada.",
    "namesilo.apiKey": "Na sua conta da NameSilo, em API Manager. Restrinja a chave ao endereço IP deste servidor.",
    "namesilo.sandbox": "Usa ote.namesilo.com, que exige uma chave de API separada.",
    "paypal.clientId": "No PayPal Developer Dashboard, em Apps & Credentials, junto com o segredo.",
    "paypal.webhookId":
      "Crie um webhook no mesmo aplicativo com o endereço e os eventos acima. Depois, copie o ID dele.",
    "plesk.ip": "Deixe em branco para usar o endereço IP do servidor.",
    "proxmox.clone": "O ID do modelo do qual as novas máquinas são clonadas.",
    "proxmox.cloudInit": "Somente se o modelo tiver uma unidade cloud-init. Ela define o usuário e a senha.",
    "proxmox.template": "O volume do modelo, por exemplo local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst.",
    "resellerclub.apiKey":
      "No painel da ResellerClub, em Settings > API. Libere ali também o endereço IP deste servidor.",
    "resellerclub.customerId": "O cliente na ResellerClub em cujo nome todos os domínios são registrados.",
    "resellerclub.resellerId": "Aparece no seu perfil no painel da ResellerClub.",
    "resellerclub.sandbox": "Usa test.httpapi.com, que exige uma conta de demonstração.",
    "stripe.saveCards":
      "Os clientes podem salvar o cartão ao pagar, e as renovações passam a ser cobradas automaticamente.",
    "stripe.secretKey": "No painel da Stripe, em Developers > API keys. Começa com sk_ ou rk_.",
    "stripe.webhookSecret":
      "Crie um endpoint de webhook no painel da Stripe com o endereço e os eventos acima. Depois, copie a chave de assinatura, que começa com whsec_.",
  },
  guest: { lxc: "Contêiner (LXC)", qemu: "Máquina virtual (QEMU)" },
};
