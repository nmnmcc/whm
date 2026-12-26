import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("pt-BR");

export const health: StaffTexts["health"] = {
  health: {
    well: "Tudo em ordem",
    fine: "Em ordem",
    check: {
      ServerSilent: "Servidores",
      DailyWorkLate: "Tarefas diárias",
      JobsWaiting: "Tempo de espera dos trabalhos",
      MailsOnlyLogged: "Servidor de e-mail",
      MailsNotSent: "Envio dos e-mails",
      MailsReturned: "Entrega dos e-mails",
      WorkFailed: "Conclusão dos trabalhos",
      SystemSilent: "Sistemas conectados",
      UseUnknown: "Uso dos serviços",
      FilesUnavailable: "Arquivos para baixar",
      HookFailing: "Notificações",
      KeyEnding: "Chaves de API",
      SecretEnding: "Credenciais das conexões",
      TestMode: "Provedores de pagamento e registradores",
      BackupLate: "Backups",
      DiskFull: "Espaço em disco",
      MailServerClosed: "Acesso ao servidor de e-mail",
      SenderUnproven: "SPF e DMARC",
      ProxyUnknown: "Servidor web à frente do wsctl",
      ClocksApart: "Relógios",
      OneStepOnly: "Acesso em duas etapas com acesso total",
      TaskHeldBack: "Limites das tarefas diárias",
    },
    ServerSilent: (name: string, checks: string, moment: string) =>
      `Servidor “${name}” indisponível desde ${moment}: ${checks}`,
    DailyWorkLate: {
      never: "Tarefas diárias nunca executadas; sem faturas, lembretes ou suspensões até lá",
      since: (moment: string) =>
        `Tarefas diárias executadas pela última vez em ${moment}; sem faturas, lembretes ou suspensões desde então`,
    },
    JobsWaiting: (jobs: Count, moment: string) =>
      plural(jobs, {
        one: `${jobs.text} trabalho em espera desde ${moment}`,
        many: `${jobs.text} trabalhos em espera, o mais antigo desde ${moment}`,
        other: `${jobs.text} trabalhos em espera, o mais antigo desde ${moment}`,
      }),
    MailsOnlyLogged: "Nenhum servidor de e-mail; e-mails só no registro do programa",
    MailsNotSent: (mails: Count) =>
      plural(mails, {
        one: `${mails.text} e-mail dos últimos 7 dias não enviado`,
        many: `${mails.text} e-mails dos últimos 7 dias não enviados`,
        other: `${mails.text} e-mails dos últimos 7 dias não enviados`,
      }),
    MailsReturned: (mails: Count) =>
      plural(mails, {
        one: `${mails.text} e-mail dos últimos 7 dias devolvido`,
        many: `${mails.text} e-mails dos últimos 7 dias devolvidos`,
        other: `${mails.text} e-mails dos últimos 7 dias devolvidos`,
      }),
    WorkFailed: (jobs: Count) =>
      plural(jobs, {
        one: `${jobs.text} trabalho com falha`,
        many: `${jobs.text} trabalhos com falha`,
        other: `${jobs.text} trabalhos com falha`,
      }),
    SystemSilent: (name: string, calls: Count) =>
      plural(calls, {
        one: `${name} não responde; ${calls.text} chamada com falha em um dia`,
        many: `${name} não responde; ${calls.text} chamadas com falha em um dia`,
        other: `${name} não responde; ${calls.text} chamadas com falha em um dia`,
      }),
    UseUnknown: (services: Count) =>
      plural(services, {
        one: `Uso de ${services.text} serviço desconhecido há dois dias, não faturado até o servidor informar`,
        many: `Uso de ${services.text} serviços desconhecido há dois dias, não faturado até os servidores informarem`,
        other: `Uso de ${services.text} serviços desconhecido há dois dias, não faturado até os servidores informarem`,
      }),
    FilesUnavailable: (files: Count) =>
      plural(files, {
        one: `${files.text} arquivo não pode ser baixado`,
        many: `${files.text} de arquivos não podem ser baixados`,
        other: `${files.text} arquivos não podem ser baixados`,
      }),
    HookFailing: (name: string, moment: string) => `Notificação “${name}” não entregue desde ${moment}`,
    KeyEnding: {
      soon: (name: string, owner: string, moment: string) => `Chave de API “${name}” de ${owner} expira em ${moment}`,
      over: (name: string, owner: string, moment: string) => `Chave de API “${name}” de ${owner} expirou em ${moment}`,
    },
    SecretEnding: {
      soon: (name: string, day: string) => `Credenciais de ${name} expiram em ${day}`,
      over: (name: string, day: string) => `Credenciais de ${name} expiraram em ${day}`,
    },
    TestMode: (name: string) => `${name} em modo de teste`,
    BackupLate: {
      never: "Nenhum backup ainda; um previsto por dia",
      since: (moment: string) => `Último backup em ${moment}; um previsto por dia`,
    },
    TaskHeldBack: (task: string, count: string, limit: string) =>
      `${task}: ${count} itens, limite ${limit}; aguardando aprovação`,
    OneStepOnly: (admins: Count) =>
      plural(admins, {
        one: `${admins.text} conta de administrador com acesso total protegida só por senha`,
        many: `${admins.text} contas de administrador com acesso total protegidas só por senha`,
        other: `${admins.text} contas de administrador com acesso total protegidas só por senha`,
      }),
    DiskFull: (free: string, size: string) => `Só ${free} livres de ${size} no disco com os arquivos do wsctl`,
    MailServerClosed: (server: string, detail: string) => `Sem acesso ao servidor de e-mail ${server} (${detail})`,
    SenderUnproven: (domain: string, records: string) => `Nenhum registro de ${records} no DNS de ${domain}`,
    ProxyUnknown:
      "Servidor web à frente do wsctl ausente em WSCTL_TRUSTED_PROXIES; todas as visitas têm o mesmo endereço",
    ClocksApart: (seconds: Count) =>
      plural(seconds, {
        one: `Relógios do wsctl e do seu banco de dados com ${seconds.text} segundo de diferença`,
        many: `Relógios do wsctl e do seu banco de dados com ${seconds.text} segundos de diferença`,
        other: `Relógios do wsctl e do seu banco de dados com ${seconds.text} segundos de diferença`,
      }),
    copy: "Copiar como JSON",
    download: "Baixar (JSON)",
    checkAgain: "Verificar de novo",
    checked: "Todos os sistemas verificados",
    systems: "Sistemas conectados",
    part: "Componente",
    unasked: "Ainda não verificado",
    day: "Últimas 24 horas",
    silent: (slots: Count) =>
      plural(slots, {
        one: `Sem resposta em ${slots.text} meia hora das últimas 24 horas`,
        many: `Sem resposta em ${slots.text} de meias horas das últimas 24 horas`,
        other: `Sem resposta em ${slots.text} meias horas das últimas 24 horas`,
      }),
    response: "Tempo de resposta",
    checkedAt: "Última verificação",
    at: (server: string, part: string) => `${server}: ${part}`,
    wrong: "Problema",
    value: "Valor",
    lastTime: "Última vez",
    waiting: (jobs: Count) =>
      plural(jobs, {
        one: `${jobs.text} em espera`,
        many: `${jobs.text} em espera`,
        other: `${jobs.text} em espera`,
      }),
    sized: (value: string, detail: string) => `${value}, ${detail}`,
    vitals: "Esta instalação",
    engine: "Ambiente de execução",
    commit: "Commit",
    disk: "Espaço livre em disco",
    ofDisk: (free: string, size: string) => `${free} de ${size}`,
    dailyWork: "Últimas tarefas diárias",
    noDailyWork: "Nunca",
    database: "Tamanho do banco de dados",
    attachments: "Anexos",
    files: (files: Count, size: string) =>
      plural(files, {
        one: `${files.text} arquivo, ${size}`,
        many: `${files.text} arquivos, ${size}`,
        other: `${files.text} arquivos, ${size}`,
      }),
    jobs: "Trabalhos em espera",
    lastBackup: "Último backup",
    noBackup: "Nenhum",
    planBackups: "Configurar backups",
    lastUpdate: "Última atualização",
    fromTo: (from: string | null, to: string) => (from === null ? `os plugins do ${to}` : `de ${from} para ${to}`),
    backupBefore: "Backup antes da última atualização",
  },
  first: {
    all: "Todas as etapas",
    done: "Concluído",
    later: "Opcional",
    open: "Pendente",
    ready: "Nenhuma etapa obrigatória pendente",
    left: (steps: Count) =>
      plural(steps, {
        one: `${steps.text} etapa obrigatória pendente`,
        many: `${steps.text} etapas obrigatórias pendentes`,
        other: `${steps.text} etapas obrigatórias pendentes`,
      }),
    go: "Mostrar primeiros passos",
    step: {
      company: "Empresa",
      security: "Acesso em duas etapas",
      mail: "E-mails",
      taxes: "Impostos",
      currencies: "Outras moedas",
      payment: "Formas de pagamento",
      server: "Servidores",
      product: "Produtos",
      registrar: "Registradores",
      extensions: "Extensões de domínio",
      colleagues: "Equipe",
      order: "Primeiro pedido",
    },
  },
};
