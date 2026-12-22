import type { Messages } from "../../Messages.ts";

export const settings: Messages["settings"] = {
  section: {
    company: "Empresa",
    look: "Aparência",
    front: "Página inicial",
    frame: "Menu e rodapé",
    web: "Busca, estatísticas, scripts",
    documents: "Documentos",
    maintenance: "Manutenção",
    invoices: "Faturas",
    services: "Pedidos e serviços",
    domains: "Domínios",
    taxes: "Impostos",
    accounts: "Contas",
    security: "Acesso e segurança",
    retention: "Retenção de dados",
    affiliates: "Afiliados",
    support: "Suporte",
    content: "Ajuda, novidades e rede",
    mails: "E-mails",
    automation: "Automação",
    projects: "Projetos",
    books: "Contabilidade",
    einvoicing: "Faturas eletrônicas",
  },
  setting: {
    companyName: { label: "Nome da empresa", help: "Aparece nas faturas, nos e-mails e no topo de cada página." },
    companyEmail: {
      label: "E-mail da empresa",
      help: "Recebe as respostas dos clientes e os avisos para a equipe que mais ninguém receberia.",
    },
    companyAddress: {
      label: "Endereço da empresa",
      help: "Aparece linha por linha nas faturas e no fim de cada e-mail. Os endereços no país dela são escritos sem o nome do país.",
    },
    companyTaxId: { label: "Número fiscal", help: "Aparece nas faturas. Deixe em branco se você não tiver um." },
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
    privacyUrl: {
      label: "Endereço da sua política de privacidade",
      help: "Aparece no rodapé de cada página e onde se pede o consentimento dos visitantes.",
    },
    brandColor: {
      label: "Cor",
      help: "Todas as outras cores das páginas e dos e-mails vêm dela, para que tudo possa ser lido de dia e de noite.",
    },
    brandPalette: {
      label: "Tons",
      help: "Como as outras cores são feitas a partir dela.",
    },
    brandCorners: {
      label: "Cantos",
      help: "De botões, cartões e campos.",
    },
    ownStyles: {
      label: "Sua folha de estilos",
      help: "CSS para as páginas dos clientes, que tem a última palavra. A equipe nunca o recebe, então um erro não deixa ninguém de fora.",
    },
    startHeadline: {
      label: "Título",
      help: "Sem ele, os visitantes são recebidos em nome da sua empresa.",
    },
    startText: {
      label: "Texto",
      help: "O que você quer dizer primeiro.",
    },
    startParts: {
      label: "O que a página tem",
      help: "De cima para baixo.",
    },
    startPanels: {
      label: "Seus painéis",
      help: "Por exemplo, por que escolher você, cada um com um link se quiser.",
    },
    menu: {
      label: "Menu",
      help: "O que todos veem no topo das páginas, nesta ordem.",
    },
    socialAccounts: {
      label: "Suas contas nas redes",
      help: "Cada uma aparece como um ícone no rodapé de cada página.",
    },
    pageHeader: {
      label: "Texto acima de cada página",
      help: "Para clientes e visitantes, como o aviso de uma oferta.",
    },
    pageFooter: {
      label: "Texto abaixo de cada página",
      help: "Acima dos links do rodapé.",
    },
    indexed: {
      label: "Buscadores podem listar as páginas",
      help: "Só as que todos podem ler. O wsctl faz um mapa delas para os buscadores.",
    },
    statistics: {
      label: "Estatísticas",
      help: "Um serviço que conta as visitas. O wsctl escreve o script e informa cada pedido pago, sem dizer quem pediu.",
    },
    statisticsAsks: {
      label: "Perguntar aos visitantes primeiro",
      help: "Só quem concordar é contado. Deixe ligado, a não ser que o serviço não precise de consentimento onde seus clientes vivem.",
    },
    ownScript: {
      label: "Um script de outro fornecedor",
      help: "Como o de um chat. Ele roda nas páginas para clientes, nunca nas da equipe.",
    },
    websites: {
      label: "Seus sites",
      help: "Por exemplo https://example.com, um por linha. As páginas deles podem mostrar preços da loja.",
    },
    maintenance: {
      label: "Fechar as páginas dos clientes",
      help: "A equipe conectada continua a vê-las. A API, os e-mails, as tarefas e os pagamentos continuam.",
    },
    maintenanceText: {
      label: "O que as páginas dizem então",
      help: "Sem texto, o wsctl pede que voltem mais tarde.",
    },
    maintenanceUrl: {
      label: "Enviar todos a outro lugar",
      help: "Um endereço, como o da sua página de status. Então ninguém vê o texto.",
    },
    documentPaper: {
      label: "Papel",
      help: "Das faturas e dos orçamentos em PDF.",
    },
    documentLogoWidth: {
      label: "Largura do logotipo",
      help: "Em milímetros, de 10 a 120. Um logotipo que passaria de 30 de altura fica mais estreito.",
    },
    documentHeader: {
      label: "Texto no topo",
      help: "Ao lado do logotipo, na primeira página.",
    },
    documentFooter: {
      label: "Texto no rodapé",
      help: "Em todas as páginas, no máximo oito linhas. Por exemplo, os dados legais da sua empresa.",
    },
    payTo: {
      label: "Pagar a",
      help: "Por exemplo, sua conta bancária. Aparece nas faturas que ainda não foram pagas.",
    },
    documentFileName: {
      label: "Nome do arquivo",
      help: "Precisa conter {{number}}. Também pode ter {{title}}, {{date}} e {{company}}.",
    },
    mailsCarryDocuments: {
      label: "Os e-mails levam o PDF",
      help: "Caso contrário, levam apenas à página da fatura ou do orçamento.",
    },

    invoiceNumbers: {
      label: "Números das faturas",
      help: "{NUMBER} representa um número que aumenta sem lacunas, e {YEAR}, {MONTH} e {DAY}, o dia da fatura.",
    },
    proformaNumbers: {
      label: "Faturas pro forma",
      help: "Se estiverem ativadas, os clientes recebem uma fatura pro forma com número próprio. Quando é paga, ela se torna uma fatura com o próximo número de fatura e a data do pagamento.",
    },
    creditNoteNumbers: {
      label: "Números das notas de crédito",
      help: "Uma nota de crédito retira uma fatura, inteira ou em parte. As faturas emitidas nunca mudam.",
    },
    debitNoteNumbers: {
      label: "Números das notas de débito",
      help: "Uma nota de débito acrescenta algo a uma fatura, como uma multa por atraso.",
    },
    invoiceDaysBefore: { label: "Faturar renovações", help: "Para que haja tempo de pagar." },
    billOnRegistrationDay: {
      label: "Cobrar no dia do cadastro",
      help: "Cada cliente paga os serviços no dia do mês em que se cadastrou. Isso prevalece sobre o dia de cobrança de um produto e não vale para domínios e adicionais.",
    },
    renewAhead: {
      label: "Renovação antecipada",
      help: "Os clientes podem pagar o próximo período de um serviço antes de receber a fatura. Isso não é possível enquanto houver uma fatura do serviço em aberto ou um pedido de cancelamento.",
    },
    renewAheadDays: {
      label: "Antecedência da renovação",
      help: "Para cada ciclo de cobrança. 0 significa que os serviços desse ciclo não podem ser renovados antes. Um produto pode ter limites próprios.",
    },
    invoiceDaysFor: {
      label: "Faturar com antecedência, por ciclo",
      help: "Deixe um campo em branco para usar o número de dias acima. Quem paga por ano costuma querer mais tempo.",
    },
    onlyOneUnpaid: {
      label: "Uma fatura não paga por vez",
      help: "Um serviço não é faturado de novo enquanto uma fatura anterior dele não for paga. Os períodos que ficaram para trás vêm depois, um por dia. Caso contrário, cada período é faturado no seu vencimento.",
    },
    remindDaysBefore: {
      label: "Lembrar antes do vencimento",
      help: "Um e-mail lembra de uma fatura que ainda não foi paga.",
    },
    overdueNoticeDays: {
      label: "Avisos de atraso",
      help: "Em cada um desses dias, por exemplo 1, 3 e 7, um aviso é enviado. Sem nenhum dia, nada é enviado.",
    },
    applyCredit: {
      label: "Pagar com crédito",
      help: "As novas faturas são pagas com o crédito do cliente, até onde ele for suficiente.",
    },
    creditMinimum: {
      label: "Menor compra de crédito",
      help: "O mínimo que um cliente pode adicionar de uma vez, na moeda padrão. Deixe vazio para não limitar.",
    },
    creditMaximum: {
      label: "Maior compra de crédito",
      help: "O máximo que um cliente pode adicionar de uma vez, na moeda padrão. Deixe vazio para não limitar.",
    },
    creditLimit: {
      label: "Saldo máximo ao comprar crédito",
      help: "Os clientes só podem adicionar crédito até este saldo. Reembolsos e pagamentos a mais contam, mas nunca são recusados. Deixe vazio para não limitar.",
    },
    creditNeedsOrder: {
      label: "Só clientes com um pedido ativo podem adicionar crédito",
      help: "Isso evita que desconhecidos testem cartões roubados.",
    },
    groupLines: {
      label: "Agrupar linhas iguais",
      help: "A fatura mostra “5 × Hospedagem” em vez de cinco linhas. Você pode desativar isso para um cliente ou um grupo.",
    },
    jointPayments: {
      label: "Permitir pagar várias faturas juntas",
      help: "Os clientes escolhem faturas em aberto e pagam a soma de uma só vez. Cada fatura continua e recebe a sua parte. A equipe pode pedir isso em qualquer caso.",
    },
    chargeDaysBefore: {
      label: "Cobrar formas de pagamento salvas",
      help: "Com 0, elas são cobradas no dia do vencimento.",
    },
    chargeAgain: {
      label: "Cobrar de novo após uma recusa",
      help: "Contado a partir da primeira tentativa. Os provedores de pagamento contam as tentativas recusadas, por isso elas não acontecem todos os dias.",
    },
    gatewayChoice: {
      label: "Permitir que os clientes escolham outro provedor de pagamento para uma fatura",
      help: "A fatura de um serviço ou de um pedido é paga pelo provedor escolhido para ele. Se isto estiver desligado, os clientes pagam por esse provedor, e só a equipe pode mudá-lo.",
    },
    payMethodsRemovable: {
      label: "Permitir que os clientes removam formas de pagamento salvas",
      help: "Caso contrário, só a equipe pode removê-las, para que as renovações sejam cobradas como combinado. Os clientes sempre podem adicionar outras e escolher qual é cobrada.",
    },
    endingNoticeDay: {
      label: "Avisar os clientes cujo cartão vence este mês",
      help: "Com um e-mail para cada cartão, neste dia do mês.",
    },
    keepExpiredMethods: {
      label: "Manter cartões vencidos",
      help: "Caso contrário, um cartão é removido no mês seguinte ao último, aqui e no provedor de pagamento.",
    },
    lateFee: {
      label: "Cobrar multa por atraso",
      help: "É acrescentada uma vez a uma fatura que continua sem pagamento.",
    },
    cancelInvoicesAfter: {
      label: "Cancelar faturas não pagas",
      help: "Se nada foi pago. Faturas de serviços e domínios que ainda existem são mantidas.",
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
    restAfter: {
      label: "Marcar clientes como inativos (dias)",
      help: "Quantos dias após o último acesso um cliente sem nada ativo nem em aberto passa a contar como inativo. Um pedido o torna ativo de novo. Deixe vazio para que só a equipe decida.",
    },
    creditDowngrades: {
      label: "Crédito na troca por um plano menor",
      help: "Clientes que mudam para um plano mais barato recebem como crédito a diferença referente ao período já pago.",
    },
    customerActions: {
      label: "O que os clientes podem fazer com as suas máquinas",
      help: "Somente onde o painel da máquina permite. Reinstalar apaga tudo o que há nela.",
    },
    handWork: {
      label: "Departamento para trabalho manual",
      help: "Para um produto sem painel, o wsctl abre um ticket nele quando um serviço precisa ser configurado, suspenso, reativado, excluído ou alterado, a menos que a equipe já o tenha feito. Nenhum: ninguém é avisado.",
    },
    accountNames: {
      label: "Como os nomes de conta são criados",
      help: "Painéis com limites próprios podem encurtá-los.",
    },
    panelPasswordLength: {
      label: "Tamanho das novas senhas",
      help: "Das contas nos painéis. Elas têm letras minúsculas e maiúsculas e dígitos.",
    },
    panelPasswordSigns: {
      label: "Sinais nas novas senhas",
      help: "Como ! ou %. Alguns painéis e programas dos clientes lidam mal com eles.",
    },
    acceptPaidOrders: {
      label: "Aceitar pedidos pagos automaticamente",
      help: "Caso contrário, a equipe aceita cada pedido. Os produtos que são ativados depois da aceitação esperam por ela.",
    },
    checkNewCustomers: {
      label: "Verificar pedidos de novos clientes",
      help: "Pedidos de clientes sem serviço ativo esperam até que a equipe os aceite, mesmo pagos. Antes disso, nada é instalado nem registrado.",
    },
    afterOrder: {
      label: "Depois do pedido, mostrar",
      help: "O que o cliente vê primeiro. Ele só é levado ao provedor de pagamento se tiver escolhido um; caso contrário, vê a fatura.",
    },
    mailFirstInvoice: {
      label: "Enviar a primeira fatura por e-mail",
      help: "Define se a fatura do pedido também é enviada por e-mail. Sem isso, ela fica na sua página e na confirmação do pedido.",
    },
    firstInvoiceDays: {
      label: "Prazo para pagar um pedido",
      help: "Quantos dias depois do pedido vence a sua fatura.",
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
    askForConsent: {
      label: "Perguntar sobre novidades e ofertas no cadastro",
      help: "Com uma caixa para marcar. Só vale como consentimento o que a própria pessoa marca.",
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
      label: "Falhas de acesso da equipe",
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

    projects: {
      label: "Projetos",
      help: "A equipe organiza o trabalho para clientes em projetos, com tarefas, horas trabalhadas, arquivos e mensagens. Desativados, ninguém vê nada deles.",
    },
    projectRate: {
      label: "Valor por hora",
      help: "Quanto custa uma hora de trabalho quando o tempo é cobrado, a menos que a equipe informe outro valor. Para clientes que pagam em outra moeda, ele é convertido.",
    },
    projectsShown: {
      label: "Mostrar aos clientes os projetos deles",
      help: "Eles veem a situação dos projetos e as partes que você escolher. Nunca veem as mensagens que a equipe troca internamente.",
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

    closeTicketsAfter: {
      label: "Encerrar chamados sem resposta",
      help: "Quando o cliente não responde a um chamado cujo status indica que o aguarda. O cliente recebe um e-mail sobre isso.",
    },
    ticketNumbers: {
      label: "Números dos chamados",
      help: "{{code}} é um código que ninguém adivinha, e {{number}} aumenta a cada chamado. Você pode acrescentar {{year}}, {{month}}, {{day}}, letras maiúsculas, algarismos e hifens, por exemplo AJUDA-{{year}}-{{number}}. Os chamados existentes mantêm seus números.",
    },
    keepPlaceInQueue: {
      label: "Manter o lugar na fila",
      help: "Os chamados em espera são ordenados pela primeira mensagem sem resposta. Quem escreve de novo não vai para o fim. Caso contrário, conta a última mensagem.",
    },
    latestMessageFirst: {
      label: "Mensagem mais recente primeiro",
      help: "As mensagens de um chamado aparecem da mais recente para a mais antiga, para a equipe e para os clientes. Caso contrário, seguem a ordem em que foram escritas.",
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
    attachmentMegabytes: { label: "Tamanho máximo do arquivo", help: "Vale para cada arquivo anexado a um chamado." },

    networkReaders: {
      label: "Quem vê o status da rede",
      help: "Em todo caso, os clientes ficam sabendo na conta o que afeta um servidor com um serviço deles.",
    },
    shareOn: {
      label: "Compartilhar novidades em",
      help: "Abaixo de cada novidade há um link para estas redes. Elas só ficam sabendo dos leitores quando alguém segue o link.",
    },
    downloadMegabytes: {
      label: "Tamanho máximo dos downloads",
      help: "Para arquivos que a equipe oferece aos clientes. O servidor web à frente do wsctl precisa deixar passar requisições desse tamanho.",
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
    ratesDaily: {
      label: "Adotar todos os dias as taxas de câmbio do Banco Central Europeu",
      help: "Junto com as tarefas diárias. Ele publica cerca de 30 moedas nos dias úteis. As demais mantêm a taxa que você informar.",
    },
    pricesFollowRates: {
      label: "Fazer os preços acompanharem as taxas de câmbio",
      help: "Sempre que as taxas são adotadas, os preços em outras moedas são recalculados a partir dos preços na sua moeda padrão: de produtos, complementos, opções e domínios. Um preço que só existe em outra moeda fica como está.",
    },
    domainNoticesBefore: {
      label: "Avisos antes da expiração",
      help: "Quantos dias antes da expiração de um domínio o cliente e o titular são avisados, por exemplo 30 e 7. Para domínios genéricos, a ICANN exige um aviso cerca de um mês antes e outro cerca de uma semana antes.",
    },
    domainNoticesAfter: {
      label: "Avisos após a expiração",
      help: "Quantos dias após a expiração de um domínio eles são avisados, por exemplo 3. Para domínios genéricos, a ICANN exige um aviso em até 5 dias.",
    },
    domainsDueBefore: {
      label: "Vencimento da renovação de domínios",
      help: "Com 0, a renovação vence no dia em que o domínio expira. Alguns dias antes dão folga, pois um domínio renovado com atraso pode custar mais ou ser perdido.",
    },
    syncDomainsEvery: {
      label: "Verificar domínios a cada",
      help: "Cada domínio é comparado com o que o registrador sabe dele.",
    },
    syncComingEvery: {
      label: "Verificar domínios a caminho a cada",
      help: "O mesmo para registros e transferências que demoram. Os clientes são avisados assim que o domínio chega.",
    },
    followRegistrars: {
      label: "Adotar os dados dos registradores",
      help: "Se o registrador tiver outra data de expiração, outra situação ou outros servidores de nomes, o cadastro é atualizado. Caso contrário, as diferenças ficam em uma lista e a equipe decide sobre cada uma.",
    },
    internationalNames: {
      label: "Vender nomes em outras escritas",
      help: "Por exemplo bücher.example ou 例え.example. Só onde o registrador da extensão de domínio os registra; os clientes informam o idioma do nome, que alguns registros pedem.",
    },
    nameservers: {
      label: "Servidores de nomes padrão",
      help: "Para novos domínios, se o cliente não informar nenhum. Se estiver em branco, o registrador usa os próprios.",
    },
    domainContact: {
      label: "Contato de todos os domínios",
      help: "Quem cuida da administração, da parte técnica e da cobrança de todos os domínios perante os registros. Se ninguém for informado, é o titular de cada domínio.",
    },
    lateRenewals: {
      label: "Domínios expirados ainda podem ser renovados",
      help: "Pelo tempo que a extensão prevê e com as taxas indicadas nela. Caso contrário, o domínio é perdido aqui no dia seguinte ao vencimento.",
    },
    customersRelease: {
      label: "Clientes entregam domínios por conta própria",
      help: "Os domínios do Reino Unido vão para a tag de outro registrador. Caso contrário, só a equipe faz isso.",
    },
    customersRemove: {
      label: "Clientes excluem domínios por conta própria",
      help: "O registro exclui o domínio antes de expirar, se o registrador permitir. Caso contrário, só a equipe pode pedir isso.",
    },
    premiumDomains: {
      label: "Vender nomes premium",
      help: "Os registros cobram mais por alguns nomes. Os clientes veem então o que o seu registrador cobra, com a sua margem, e podem pedir e renovar esses nomes ano a ano. Caso contrário, são convidados a escrever para vocês.",
    },
    spotlight: {
      label: "Extensões em destaque",
      help: "Uma por linha, no máximo oito. Elas aparecem no topo dos resultados de qualquer nome, com os preços.",
    },
    suggestions: {
      label: "Número de sugestões",
      help: "Quantos outros nomes livres são mostrados a quem procura um. 0 para nenhum.",
    },
    suggestedExtensions: {
      label: "Extensões das sugestões",
      help: "Uma por linha. Se ficar vazio, as quatro primeiras à venda cuja disponibilidade o wsctl consegue verificar.",
    },
    keepModuleLogs: {
      label: "Manter o registro dos módulos por",
      help: "Chamadas a painéis, registradores e provedores de pagamento, tarefas com falha, erros do wsctl, notificações enviadas e os dias das tarefas diárias.",
    },
    deleteActivitiesAfter: {
      label: "Excluir entradas do registro de atividades após",
      help: "No mínimo 30 dias. O que clientes e equipe fizeram antes disso não pode mais ser consultado.",
    },
    deleteMailsAfter: {
      label: "Excluir e-mails enviados após",
      help: "No mínimo 30 dias. Eles somem do registro da equipe e da conta do cliente.",
    },
    deleteAttachmentsAfter: {
      label: "Excluir anexos após",
      help: "No mínimo 30 dias, contados a partir da última mensagem de um chamado fechado. As mensagens ficam.",
    },
    deleteTicketsAfter: {
      label: "Excluir chamados fechados após",
      help: "No mínimo 30 dias, contados a partir da última mensagem. Mensagens, notas e anexos são excluídos junto.",
    },
    eraseAccountsAfter: {
      label: "Eliminar contas inativas e encerradas",
      help: "Contado a partir da última fatura paga ou do último pagamento. Uma conta que nunca pagou é eliminada imediatamente. Faturas, notas de crédito e pagamentos ficam, como a lei exige.",
    },
    eraseLoneUsers: {
      label: "Eliminar também as pessoas que não estão em outra conta",
      help: "Quem entra apenas nesta conta é eliminado junto com ela.",
    },
    keepIncomingMails: {
      label: "Manter os e-mails recebidos por",
      help: "O que as pessoas escrevem aos departamentos. O que está em um chamado fica nele.",
    },
    askForReleases: {
      label: "Consultar o GitHub sobre novas versões",
      help: "Quando o wsctl inicia e uma vez por dia. O GitHub fica sabendo de onde vem a consulta, e nada mais. Sem isso, a visão geral não avisa quando sai uma versão mais nova.",
    },
    watchServers: {
      label: "Verificar os servidores a cada minuto",
      help: "Se respondem e o que o endereço de status informa, conforme configurado em cada servidor em “Servidores”. Sem isso, nenhum servidor é consultado.",
    },
    lookAtHostedDomains: {
      label: "Verificar os domínios hospedados todo dia",
      help: "Para onde seus nomes levam e qual certificado seus sites mostram. Sem isso, nada é consultado, e o que foi visto antes permanece.",
    },
    bookAccounts: {
      label: "Contas da contabilidade",
      help: "Onde o diário e o DATEV lançam cada tipo de dinheiro. Todas têm o mesmo número de dígitos, como no seu plano de contas.",
    },
    datev: {
      label: "DATEV",
      help: "Os números pelos quais seu consultor tributário identifica você, e o mês em que seu exercício fiscal começa.",
    },
    invoiceFormat: {
      label: "O que os clientes recebem",
      help: "A menos que uma conta escolha por si. Cada formato vem com o PDF.",
    },
    companyRegistration: {
      label: "Número no registro comercial",
      help: "Faturas eletrônicas precisam dele se sua empresa não tiver número de IVA.",
    },
    invoiceContact: {
      label: "Contato para faturas",
      help: "Uma pessoa ou um departamento que os compradores podem procurar. A XRechnung precisa dele.",
    },
    invoicePhone: {
      label: "Telefone para faturas",
      help: "A XRechnung precisa dele, junto com o endereço de e-mail da sua empresa. Sem + e o código do país, vale o número como é discado no país da sua empresa.",
    },
    bankAccount: {
      label: "Conta bancária",
      help: "O IBAN ou número da conta para o qual os clientes transferem o dinheiro.",
    },
    bankCode: {
      label: "BIC",
      help: "O código do seu banco, se as transferências precisarem dele.",
    },
    untaxedCategory: {
      label: "Linhas sem imposto",
      help: "Como as faturas eletrônicas chamam as linhas que suas regras de impostos não tributam.",
    },
    untaxedReason: {
      label: "Por que não são tributadas",
      help: "Aparece nas faturas eletrônicas ao lado dessas linhas, como a lei que as isenta.",
    },
    peppolId: {
      label: "Identificador Peppol",
      help: "Onde sua empresa recebe documentos pelo Peppol, e de onde eles são enviados.",
    },
  },
  lookFile: {
    logo: {
      label: "Logotipo",
      help: "No alto de cada página, no lugar do nome. SVG, PNG ou JPEG.",
    },
    darkLogo: {
      label: "Logotipo em páginas escuras",
      help: "Sem ele, o outro também aparece ali.",
    },
    paperLogo: {
      label: "Logotipo em e-mails e documentos",
      help: "PNG ou JPEG, pois programas de e-mail não mostram SVG. Sem ele, usa-se o logotipo das páginas, se for um arquivo desses.",
    },
    icon: {
      label: "Ícone",
      help: "Na aba do navegador e para quem instala as páginas como aplicativo. Um SVG quadrado ou um PNG com pelo menos 192 pixels. Sem ele, é a primeira letra da sua empresa.",
    },
    typeface: {
      label: "Fonte",
      help: "Um arquivo WOFF2 para todas as páginas, de preferência com todos os pesos. As letras que faltam nele vêm de outra fonte.",
    },
  },
};

export const modules: Messages["modules"] = {
  bankTransfer: "Transferência bancária",
  setting: {
    accessToken: "Token de acesso",
    account: "Conta",
    apiKey: "Chave de API",
    apiLoginId: "ID de login da API",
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
    currency: "Moeda",
    customerId: "ID do cliente",
    dedicatedIp: "Endereço IP dedicado",
    diskGigabytes: "Disco (GB)",
    guest: "Tipo de convidado",
    instructions: "Instruções de pagamento",
    ip: "Endereço IP",
    image: "Imagem",
    ips: "Endereços IPv4",
    keepDns: "Manter a zona DNS",
    keepMethods: "Salvar formas de pagamento para renovações",
    location: "Localização",
    locationId: "ID da localização",
    memoryMegabytes: "Memória (MB)",
    node: "Nó",
    nodeGroup: "ID do grupo de nós",
    osId: "ID do sistema operacional",
    osTemplate: "Modelo de sistema operacional",
    package: "Pacote",
    plan: "Plano de serviço",
    planId: "ID do plano",
    planName: "Nome do plano",
    projectId: "ID do projeto",
    publishableKey: "Chave publicável",
    serverType: "Tipo de servidor",
    reseller: "Conta de revenda",
    resellerAccounts: "Contas da revenda",
    resellerDiskGigabytes: "Disco da revenda em GB",
    resellerTrafficGigabytes: "Tráfego da revenda em GB",
    oversell: "Venda acima da capacidade",
    resellerId: "ID de revenda",
    sandbox: "Ambiente de testes",
    secret: "Segredo",
    secretKey: "Chave secreta",
    serverId: "ID do servidor",
    start: "Iniciar após a criação",
    storage: "Armazenamento",
    template: "Modelo de contêiner",
    virtualization: "Virtualização",
    transactionKey: "Chave de transação",
    webhookId: "ID do webhook",
    webhookSecret: "Chave de assinatura do webhook",
  },
  help: {
    "authorizenet.apiLoginId":
      "Na Merchant Interface, em Account › Settings › API Credentials and Keys, junto com uma nova chave de transação.",
    "authorizenet.currency":
      "A única moeda da sua conta no Authorize.net. Faturas em outras moedas só podem ser pagas assim se essa forma as converter.",
    "authorizenet.keepMethods":
      "Cartões e contas bancárias salvos ficam em perfis de cliente no Authorize.net, e as renovações passam a ser cobradas automaticamente.",
    "authorizenet.sandbox": "Usa apitest.authorize.net, que exige uma conta separada.",
    "banktransfer.instructions":
      "Banco, titular, agência e número da conta ou IBAN, e o que mais for necessário para a transferência.",
    "cpanel.dedicatedIp": "Cada conta recebe um endereço IP livre do servidor.",
    "cpanel.keepDns":
      "Quando a conta é excluída, o domínio continua no DNS do servidor, por exemplo para e-mails hospedados em outro lugar.",
    "cpanel.oversell": "A revenda pode dar aos clientes mais disco e tráfego do que tem. Só com limites para ambos.",
    "cpanel.package": "Nome do pacote no WHM, com o prefixo da revenda, se houver, por exemplo reseller_basic.",
    "cpanel.reseller": "Os clientes podem criar e administrar as próprias contas.",
    "einvoicebe.apiKey":
      "No e-invoice.be, em API settings da empresa. Com a chave de uma empresa sandbox, cada documento vai por e-mail para a empresa em vez de passar pelo Peppol.",
    "directadmin.ip": "Deixe em branco para usar o endereço IP do servidor.",
    "directadmin.reseller":
      "Os clientes podem criar e administrar as próprias contas. O pacote passa a ser um pacote de revenda, e o endereço IP fica em branco.",
    "enhance.plan":
      "Nome de um plano de hospedagem da sua organização no Enhance. Ele define todos os limites da assinatura.",
    "gocardless.accessToken": "Um token de acesso da GoCardless com permissão de leitura e escrita.",
    "gocardless.sandbox": "Usa api-sandbox.gocardless.com, que exige uma conta separada.",
    "gocardless.webhookSecret":
      "Crie na GoCardless um endpoint de webhook com o endereço acima. Depois, copie o segredo dele.",
    "hestiacp.ip": "Deixe em branco para que o HestiaCP escolha o endereço.",
    "hestiacp.package": "Nome de um pacote no HestiaCP. Ele define todos os limites da conta.",
    "hetzner.image": "A imagem com a qual as máquinas são criadas e reinstaladas, como ubuntu-24.04.",
    "hetzner.location": "Onde as máquinas são criadas, como nbg1.",
    "hetzner.serverType": "Como cpx22. Uma máquina recebe dele seus núcleos, sua memória e seu disco.",
    "hmrc.clientId":
      "No Developer Hub do HMRC, no seu aplicativo, junto com o segredo. Ele precisa da API “Check a UK VAT number”, versão 2.",
    "hmrc.sandbox": "Usa test-api.service.hmrc.gov.uk, que só conhece números fictícios.",
    "interworx.ip": "Deixe em branco para usar o endereço IP do servidor.",
    "interworx.package": "Nome de um pacote do SiteWorx no NodeWorx. Os limites dele são copiados para a conta.",
    "mollie.apiKey":
      "No painel do Mollie, em Developers › API keys. Uma chave de teste, que começa com test_, faz pagamentos apenas de teste.",
    "mollie.keepMethods":
      "O primeiro pagamento de um cliente deixa um mandato no Mollie, pelo qual as renovações passam a ser cobradas automaticamente. O Mollie então oferece só as formas de pagar que ele pode cobrar de novo, e verifica um cartão adicionado sem pagamento com um pagamento de zero.",
    "namecheap.account": "A conta em que os domínios são registrados. Deixe em branco se for a do usuário da API.",
    "namecheap.apiKey": "Na sua conta da Namecheap, em Profile > Tools > API Access.",
    "namecheap.clientIp":
      "Endereço IPv4 público deste servidor. Inclua-o também na lista de endereços permitidos em API Access.",
    "namecheap.sandbox": "Usa sandbox.namecheap.com, que exige uma conta separada.",
    "namesilo.apiKey": "Na sua conta da NameSilo, em API Manager. Restrinja a chave ao endereço IP deste servidor.",
    "namesilo.sandbox": "Usa ote.namesilo.com, que exige uma chave de API separada.",
    "paypal.keepMethods":
      "As contas PayPal que os clientes autorizam ficam guardadas no PayPal, e as renovações delas passam a ser cobradas automaticamente. O PayPal precisa permitir que o app salve formas de pagamento.",
    "paypal.clientId": "No PayPal Developer Dashboard, em Apps & Credentials, junto com o segredo.",
    "paypal.webhookId":
      "Crie um webhook no mesmo aplicativo com o endereço e os eventos acima. Depois, copie o ID dele.",
    "plesk.ip": "Deixe em branco para usar o endereço IP do servidor.",
    "plesk.reseller":
      "Os clientes podem criar e administrar os próprios clientes. O plano de serviço passa a ser um plano de revenda, e o endereço IP fica em branco.",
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
    "solusvm1.node": "O nome do nó em que as máquinas são criadas. Deixe em branco para usar um grupo de nós.",
    "solusvm1.nodeGroup": "Quando nenhum nó é informado, o SolusVM escolhe um deste grupo.",
    "solusvm1.osTemplate":
      "O nome do arquivo do modelo sem a extensão, por exemplo centos-7-x86_64. As máquinas são criadas e reinstaladas a partir dele.",
    "solusvm1.planName": "O nome do plano no SolusVM. A máquina recebe dele seus recursos.",
    "solusvm2.osId": "A imagem de sistema operacional com a qual as máquinas são criadas e reinstaladas.",
    "solusvm2.projectId": "Um projeto do usuário cujo token o wsctl usa. Todas as máquinas são criadas nele.",
    "stripe.keepMethods":
      "Os cartões e as contas bancárias com que os clientes pagam ficam salvos na Stripe, e as renovações passam a ser cobradas automaticamente.",
    "stripe.publishableKey":
      "Ao lado da chave secreta, começa com pk_. Com ela, os clientes pagam em um formulário da Stripe nas suas páginas, com tudo o que a Stripe oferece para o valor e o país deles. Sem ela, pagam em uma página da Stripe.",
    "stripe.secretKey": "No painel da Stripe, em Developers > API keys. Começa com sk_ ou rk_.",
    "stripe.webhookSecret":
      "Crie um endpoint de webhook no painel da Stripe com o endereço e os eventos acima. Depois, copie a chave de assinatura, que começa com whsec_.",
    "virtualizor.cores": "Deixe em branco para usar o valor do plano.",
    "virtualizor.memoryMegabytes": "Deixe em branco para usar o valor do plano.",
    "virtualizor.osId": "O modelo de sistema operacional com o qual as máquinas são criadas e reinstaladas.",
    "virtualizor.planId": "O plano no Virtualizor. A máquina recebe dele tudo o que o produto não define.",
    "virtualizor.serverId": "O servidor em que as máquinas são criadas. O servidor mestre é o 0.",
    "virtualmin.plan":
      "Nome de um plano de conta (Account Plan) no Virtualmin. Um servidor novo recebe os recursos e os limites dele; uma alteração, só os limites.",
  },
  guest: {
    lxc: "Contêiner (LXC)",
    qemu: "Máquina virtual (QEMU)",
    openvz: "OpenVZ",
    xen: "Xen",
    "xen hvm": "Xen HVM",
    kvm: "KVM",
  },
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
