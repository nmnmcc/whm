import type { Messages } from "../../Messages.ts";

export const settings: Messages["settings"] = {
  section: {
    company: "Empresa",
    invoices: "Faturas",
    services: "Pedidos e serviços",
    taxes: "Impostos",
    accounts: "Contas",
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
    invoiceDaysBefore: { label: "Faturar renovações", help: "Para que haja tempo de pagar." },
    remindDaysBefore: {
      label: "Lembrar antes do vencimento",
      help: "Um e-mail lembra de uma fatura que ainda não foi paga.",
    },
    overdueNoticeDays: {
      label: "Avisos de atraso",
      help: "Em cada um desses dias, por exemplo 1, 3 e 7, um aviso é enviado e a forma de pagamento salva é cobrada de novo. Sem nenhum dia, nada é enviado.",
    },
    applyCredit: {
      label: "Pagar com crédito",
      help: "As novas faturas são pagas com o crédito do cliente, até onde ele for suficiente.",
    },
    chargeDaysBefore: {
      label: "Cobrar formas de pagamento salvas",
      help: "Com 0, elas são cobradas no dia do vencimento.",
    },
    lateFee: {
      label: "Cobrar multa por atraso",
      help: "É acrescentada uma vez a uma fatura que continua sem pagamento.",
    },

    suspendAfter: {
      label: "Suspender serviços não pagos",
      help: "Um serviço suspenso para de funcionar e mantém seus dados.",
    },
    unsuspendWhenPaid: {
      label: "Reativar após o pagamento",
      help: "Um serviço suspenso por falta de pagamento é reativado assim que é pago.",
    },
    terminateAfter: {
      label: "Excluir serviços que continuam sem pagamento",
      help: "São excluídos com todos os dados. Isso precisa acontecer depois da suspensão.",
    },
    cancelOrdersAfter: {
      label: "Cancelar pedidos que continuam sem pagamento",
      help: "Caso contrário, eles esperam até que alguém pague ou cancele.",
    },
    creditDowngrades: {
      label: "Crédito na troca por um plano menor",
      help: "Clientes que mudam para um plano mais barato recebem como crédito a diferença referente ao período já pago.",
    },
    customerActions: {
      label: "O que os clientes podem fazer com as suas máquinas",
      help: "Somente onde o painel da máquina permite. Reinstalar apaga tudo o que há nela.",
    },
    acceptPaidOrders: {
      label: "Aceitar pedidos pagos automaticamente",
      help: "Caso contrário, a equipe aceita cada pedido. Os produtos que são ativados depois da aceitação esperam por ela.",
    },
    cancellation: {
      label: "Cancelamento pelos clientes",
      help: "Os clientes podem solicitar o fim de um serviço, imediatamente ou ao fim do período pago.",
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
      label: "Cadastro aberto",
      help: "Caso contrário, somente a equipe pode criar contas de clientes.",
    },
    verifyEmail: {
      label: "Exigir e-mail confirmado",
      help: "Os clientes só podem fazer pedidos depois de abrir o link enviado ao seu endereço.",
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
      label: "Prazo de espera",
      help: "Só depois dele uma comissão pode ser paga, pois às vezes há reembolsos.",
    },
    minimumPayout: {
      label: "Pagamento mínimo",
      help: "Saldo, na moeda padrão, a partir do qual os clientes podem receber suas comissões.",
    },

    closeTicketsAfter: { label: "Fechar chamados respondidos", help: "Quando o cliente não responde." },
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
    attachmentMegabytes: { label: "Tamanho máximo do arquivo", help: "Vale para cada arquivo anexado a um chamado." },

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
      label: "Verificar domínios a cada",
      help: "Cada domínio é comparado com o que o registrador sabe dele.",
    },
    nameservers: {
      label: "Servidores de nomes padrão",
      help: "Para novos domínios, se o cliente não informar nenhum. Se estiver em branco, o registrador usa os próprios.",
    },
    keepModuleLogs: {
      label: "Manter o registro dos módulos por",
      help: "Chamadas a painéis, registradores e provedores de pagamento.",
    },
    keepIncomingMails: {
      label: "Manter os e-mails recebidos por",
      help: "O que as pessoas escrevem aos departamentos. O que está em um chamado fica nele.",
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
    allocations: "Portas adicionais",
    backups: "Backups",
    cpuPercent: "CPU (%)",
    databases: "Bancos de dados",
    diskMegabytes: "Disco (MB)",
    dockerImage: "Imagem Docker",
    eggId: "ID do egg",
    environment: "Variáveis",
    io: "Peso de E/S de bloco",
    startup: "Comando de inicialização",
    swapMegabytes: "Swap (MB)",
    cores: "Núcleos de CPU",
    customerId: "ID do cliente",
    dedicatedIp: "Endereço IP dedicado",
    diskGigabytes: "Disco (GB)",
    guest: "Tipo de convidado",
    instructions: "Instruções de pagamento",
    ip: "Endereço IP",
    ips: "Endereços IPv4",
    image: "Imagem",
    locationId: "ID da localização",
    location: "Localização",
    memoryMegabytes: "Memória (MB)",
    node: "Nó",
    osId: "ID do sistema operacional",
    package: "Pacote",
    plan: "Plano de serviço",
    planId: "ID do plano",
    serverType: "Tipo de servidor",
    projectId: "ID do projeto",
    reseller: "Conta de revenda",
    resellerId: "ID de revenda",
    sandbox: "Ambiente de testes",
    saveCards: "Salvar cartões para renovações",
    secret: "Segredo",
    secretKey: "Chave secreta",
    serverId: "ID do servidor",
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
    "hetzner.image": "A imagem com a qual as máquinas são criadas e reinstaladas, como ubuntu-24.04.",
    "hetzner.location": "Onde as máquinas são criadas, como nbg1.",
    "hetzner.serverType": "Como cpx22. Uma máquina recebe dele seus núcleos, sua memória e seu disco.",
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
    "pterodactyl.cpuPercent": "100 para cada núcleo. 0 remove o limite.",
    "pterodactyl.diskMegabytes": "0 remove o limite.",
    "pterodactyl.environment": 'As variáveis do egg como objeto JSON, como {"SERVER_JARFILE": "server.jar"}.',
    "pterodactyl.io": "Entre 10 e 1000.",
    "pterodactyl.locationId": "O Pterodactyl escolhe ali um node e portas livres nele.",
    "pterodactyl.swapMegabytes": "-1 remove o limite, 0 desativa o swap.",
    "resellerclub.apiKey":
      "No painel da ResellerClub, em Settings > API. Libere ali também o endereço IP deste servidor.",
    "resellerclub.customerId": "O cliente na ResellerClub em cujo nome todos os domínios são registrados.",
    "resellerclub.resellerId": "Aparece no seu perfil no painel da ResellerClub.",
    "resellerclub.sandbox": "Usa test.httpapi.com, que exige uma conta de demonstração.",
    "solusvm2.osId": "A imagem de sistema operacional com a qual as máquinas são criadas e reinstaladas.",
    "solusvm2.projectId": "Um projeto do usuário cujo token o wsctl usa. Todas as máquinas são criadas nele.",
    "stripe.saveCards":
      "Os clientes podem salvar o cartão ao pagar, e as renovações passam a ser cobradas automaticamente.",
    "stripe.secretKey": "No painel da Stripe, em Developers > API keys. Começa com sk_ ou rk_.",
    "stripe.webhookSecret":
      "Crie um endpoint de webhook no painel da Stripe com o endereço e os eventos acima. Depois, copie a chave de assinatura, que começa com whsec_.",
    "virtualizor.cores": "Deixe em branco para usar o valor do plano.",
    "virtualizor.memoryMegabytes": "Deixe em branco para usar o valor do plano.",
    "virtualizor.osId": "O modelo de sistema operacional com o qual as máquinas são criadas e reinstaladas.",
    "virtualizor.planId": "O plano no Virtualizor. A máquina recebe dele tudo o que o produto não define.",
    "virtualizor.serverId": "O servidor em que as máquinas são criadas. O servidor mestre é o 0.",
  },
  guest: { lxc: "Contêiner (LXC)", qemu: "Máquina virtual (QEMU)" },
  limit: {
    disk: "Espaço em disco (GB)",
    traffic: "Tráfego por mês (GB)",
    domains: "Domínios",
    subdomains: "Subdomínios",
    parkedDomains: "Domínios estacionados",
    mailboxes: "Caixas de e-mail",
    forwarders: "Encaminhamentos de e-mail",
    mailingLists: "Listas de e-mail",
    autoresponders: "Respostas automáticas",
    databases: "Bancos de dados",
    ftpAccounts: "Contas FTP",
    anonymousFtp: "FTP anônimo (1 ou 0)",
    cgi: "Scripts CGI (1 ou 0)",
    php: "PHP (1 ou 0)",
    shell: "Acesso shell (1 ou 0)",
    cron: "Tarefas cron (1 ou 0)",
    ssl: "SSL (1 ou 0)",
    spamFilter: "Filtro de spam (1 ou 0)",
    dnsControl: "Registros DNS (1 ou 0)",
    systemInfo: "Informações do sistema (1 ou 0)",
  },
  addons: "Plano adicional",
};
