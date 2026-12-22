import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("pt-BR");

export const health: StaffTexts["health"] = {
  health: {
    well: "Tudo o que o wsctl verifica está em ordem.",
    fine: "O que está em ordem",
    check: {
      DailyWorkLate: "As tarefas diárias são executadas",
      JobsWaiting: "As tarefas são feitas a tempo",
      MailsOnlyLogged: "Um servidor de e-mail está configurado",
      MailsNotSent: "Os e-mails são enviados",
      WorkFailed: "Nenhuma tarefa foi abandonada",
      SystemSilent: "Os outros sistemas respondem",
      HookFailing: "As notificações chegam",
      TestMode: "Provedores de pagamento e registradores operam de verdade",
      BackupLate: "Os backups são feitos",
      OneStepOnly: "Quem tem acesso total usa o acesso em duas etapas",
    },
    DailyWorkLate: {
      never:
        "As tarefas diárias nunca foram executadas. Até lá, nada é faturado, lembrado ou suspenso. O wsctl está sempre em execução?",
      since: (moment: string) =>
        `As tarefas diárias foram executadas pela última vez em ${moment}. Até a próxima vez, nada é faturado, lembrado ou suspenso. O wsctl está sempre em execução?`,
    },
    JobsWaiting: (jobs: Count, moment: string) =>
      plural(jobs, {
        one: `${jobs.text} tarefa espera desde ${moment}. O wsctl está sempre em execução?`,
        many: `${jobs.text} tarefas esperam, a mais antiga desde ${moment}. O wsctl está sempre em execução?`,
        other: `${jobs.text} tarefas esperam, a mais antiga desde ${moment}. O wsctl está sempre em execução?`,
      }),
    MailsOnlyLogged:
      "Nenhum servidor de e-mail está configurado. Os e-mails só são gravados no registro do programa. Adicione uma conta de e-mail que envia ou peça a quem opera o wsctl que defina WSCTL_SMTP_HOST.",
    MailsNotSent: (mails: Count) =>
      plural(mails, {
        one: `${mails.text} e-mail dos últimos sete dias não foi enviado.`,
        many: `${mails.text} e-mails dos últimos sete dias não foram enviados.`,
        other: `${mails.text} e-mails dos últimos sete dias não foram enviados.`,
      }),
    WorkFailed: (jobs: Count) =>
      plural(jobs, {
        one: `${jobs.text} tarefa foi abandonada.`,
        many: `${jobs.text} tarefas foram abandonadas.`,
        other: `${jobs.text} tarefas foram abandonadas.`,
      }),
    SystemSilent: (name: string, calls: Count) =>
      plural(calls, {
        one: `${name} não respondeu na última vez, e ${calls.text} vez em um dia.`,
        many: `${name} não respondeu na última vez, e ${calls.text} vezes em um dia.`,
        other: `${name} não respondeu na última vez, e ${calls.text} vezes em um dia.`,
      }),
    HookFailing: (name: string, moment: string) => `A notificação “${name}” não chega desde ${moment}.`,
    TestMode: (name: string) => `${name} está em modo de teste. Nada do que passa por ele é real.`,
    BackupLate: {
      never: "O wsctl ainda não fez nenhum backup, embora deva fazer um por dia.",
      since: (moment: string) => `O último backup foi feito em ${moment}. Deve haver um por dia.`,
    },
    OneStepOnly: (admins: Count) =>
      plural(admins, {
        one: `${admins.text} conta de administrador tem acesso total e só é protegida por uma senha.`,
        many: `${admins.text} contas de administrador têm acesso total e só são protegidas por uma senha.`,
        other: `${admins.text} contas de administrador têm acesso total e só são protegidas por uma senha.`,
      }),
    vitals: "Em que o wsctl é executado",
    engine: "Executado com",
    database: "Tamanho do banco de dados",
    attachments: "Anexos",
    files: (files: Count, size: string) =>
      plural(files, {
        one: `${files.text} arquivo, ${size}`,
        many: `${files.text} arquivos, ${size}`,
        other: `${files.text} arquivos, ${size}`,
      }),
    jobs: "Tarefas em espera",
    lastBackup: "Último backup",
    noBackup: "Nenhum ainda",
    backups: {
      unplanned:
        "O wsctl não faz backups enquanto não estiver definido para onde eles vão. Até lá, inclua o banco de dados, o diretório dos anexos e a chave secreta nos seus.",
      planned:
        "Um backup do wsctl contém o banco de dados e os anexos que estão na máquina dele. A chave secreta não está incluída. Guarde uma cópia dela em outro lugar.",
      plan: "Configurar backups",
    },
  },
  first: {
    intro:
      "De uma instalação vazia ao primeiro pedido. Um passo está concluído quando existe aquilo de que ele trata, e você pode voltar a qualquer um mais tarde.",
    all: "Todas as etapas",
    done: "Concluído",
    optional: "Opcional",
    open: "A fazer",
    ready: "Os clientes podem vir. Tudo de que precisam está pronto.",
    left: (steps: Count) =>
      plural(steps, {
        one: `Falta ${steps.text} passo para que os clientes possam vir.`,
        many: `Faltam ${steps.text} passos para que os clientes possam vir.`,
        other: `Faltam ${steps.text} passos para que os clientes possam vir.`,
      }),
    go: "Mostrar os primeiros passos",
    step: {
      company: {
        title: "A empresa",
        text: "O nome, o endereço e o e-mail aparecem nas faturas e nos e-mails.",
      },
      security: {
        title: "Uma segunda etapa no acesso",
        text: "Quem tem acesso total deve precisar de mais do que uma senha antes que as credenciais dos seus servidores estejam aqui.",
      },
      mail: {
        title: "E-mails",
        text: "Adicione uma conta de e-mail que envia ou peça a quem opera o wsctl que defina um servidor de e-mail com WSCTL_SMTP_HOST. Depois, envie um teste para você a partir de um modelo de e-mail.",
      },
      taxes: {
        title: "Impostos",
        text: "Só se você os cobra: ative-os nas configurações e adicione uma regra para cada imposto.",
      },
      currencies: {
        title: "Outras moedas",
        text: "Os preços podem estar em várias moedas. A da instalação já existe.",
      },
      payment: {
        title: "Uma forma de pagamento",
        text: "Ative pelo menos um provedor de pagamento ou a transferência bancária. Comece pelo modo de teste do provedor.",
      },
      server: {
        title: "Um servidor",
        text: "Se um painel deve criar as contas. Sem servidor, a equipe faz isso à mão.",
      },
      product: {
        title: "Um produto",
        text: "Adicione um grupo e, nele, um produto com seus preços. Ele aparece na loja imediatamente.",
      },
      registrar: {
        title: "Um registrador",
        text: "Se você vende domínios. Sem registrador, a equipe registra cada um à mão.",
      },
      extensions: {
        title: "Extensões de domínio",
        text: "Cada extensão que você vende, com seus preços.",
      },
      colleagues: {
        title: "A equipe",
        text: "Uma função define o que alguém pode ver e fazer. Cada pessoa recebe um e-mail para escolher uma senha.",
      },
      order: {
        title: "O primeiro pedido",
        text: "Faça um pedido na sua própria loja e pague no modo de teste, para ver o que seus clientes verão.",
      },
    },
  },
};
