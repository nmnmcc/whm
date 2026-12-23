import { type Count, pluralOf } from "../../../Plural.ts";
import type { StaffTexts } from "../../en/staff/index.ts";

const plural = pluralOf("pt-BR");

export const campaigns: StaffTexts["campaigns"] = {
  intro:
    "Uma campanha é um e-mail para muitos clientes. Você define por condições a quem ele se destina, e ele sai em lotes, que você pode pausar quando quiser.",
  none: "Ainda não há campanhas.",
  add: "Nova campanha",
  state: "Status",
  starts: "Início",
  ends: "Fim",
  recipients: "Destinatários",
  nameHint: "Só a equipe vê.",
  conditions: "Quem recebe",
  conditionsHint:
    "O que ficar vazio não faz diferença. Se você marcar vários itens de uma lista, basta um deles. Contas encerradas nunca recebem e-mails.",
  status: "Status",
  countries: "Países",
  languages: "Idiomas",
  registeredFrom: "Cadastrados a partir de",
  registeredUntil: "Cadastrados até",
  services: "Somente com estes serviços",
  addService: "Adicionar uma condição sobre serviços",
  domains: "Somente com estes domínios",
  addDomain: "Adicionar uma condição sobre domínios",
  fields: "Somente com estes campos personalizados",
  addField: "Adicionar uma condição sobre um campo personalizado",
  field: "Campo",
  fieldIs: "Valor",
  fieldsHint: "Sem valor, qualquer preenchimento conta, e uma caixa precisa estar marcada.",
  filledIn: "preenchido",
  quantityHint: "Zero nos dois significa: clientes que não têm nenhum.",
  atLeast: "No mínimo",
  atMost: "No máximo",
  noLimit: "sem limite",
  cycles: "Ciclos de cobrança",
  fit: (count: Count) =>
    plural(count, {
      one: `${count.text} cliente atende a estas condições agora.`,
      many: `${count.text} de clientes atendem a estas condições agora.`,
      other: `${count.text} clientes atendem a estas condições agora.`,
    }),
  everyone: "Todos os clientes",
  portions: "Lotes",
  portionsHint: "Lotes pequenos poupam o servidor de e-mail e dão tempo de parar se algo estiver errado.",
  portion: "Clientes por vez",
  minutes: "Minutos até os próximos",
  start: "Envio",
  startHint:
    "Os destinatários são definidos quando a campanha começa. Quem encerrar a conta ou não quiser mais novidades antes da sua vez fica de fora.",
  at: "Quando",
  atHint: "Deixe em branco para começar agora.",
  begin: "Começar",
  steps: {
    withdraw: "Voltar para rascunho",
    pause: "Pausar",
    resume: "Continuar",
    cancel: "Encerrar antes do fim",
    retry: "Reenviar os que falharam",
  },
  cancelQuestion: "Encerrar esta campanha antes do fim?",
  cancelConsequence: "Quem ainda não recebeu o e-mail não vai mais receber, e a campanha não pode ser retomada.",
  progress: "Andamento",
  receipts: {
    waiting: "Aguardando",
    ordered: "A caminho",
    sent: "Enviado",
    returned: "Devolvido",
    failed: "Falhou",
    skipped: "Fora do envio",
  },
  nobody: "Ninguém.",
  customer: "Cliente",
  error: "Motivo",
  mail: "O e-mail",
  copy: "Criar uma cópia",
  question: (name: string): string => `Excluir ${name}?`,
  consequence: "A lista de destinatários também é excluída. Os e-mails enviados continuam no registro.",
  followUps: {
    intro:
      "Estes e-mails saem sozinhos com o trabalho diário, alguns dias antes ou depois de um acontecimento, e uma única vez para cada um.",
    none: "Ainda não há mensagens de acompanhamento.",
    add: "Nova mensagem de acompanhamento",
    enabled: "Ativada",
    off: "Desativada",
    enabledHint: "Vale a partir do dia em que você a ativa; nada do que veio antes é recuperado.",
    moment: "Quando",
    moments: {
      Registered: "Dias depois do cadastro",
      Ordered: "Dias depois de um pedido aceito",
      Renewal: "Dias antes da renovação de um serviço",
      Ended: "Dias depois do fim de um serviço",
    },
    days: "Dias",
    of: "Somente para estes serviços",
    customers: "Somente para estes clientes",
    when: {
      Registered: (count: Count) =>
        plural(count, {
          one: `${count.text} dia depois do cadastro`,
          many: `${count.text} de dias depois do cadastro`,
          other: `${count.text} dias depois do cadastro`,
        }),
      Ordered: (count: Count) =>
        plural(count, {
          one: `${count.text} dia depois de um pedido`,
          many: `${count.text} de dias depois de um pedido`,
          other: `${count.text} dias depois de um pedido`,
        }),
      Renewal: (count: Count) =>
        plural(count, {
          one: `${count.text} dia antes de uma renovação`,
          many: `${count.text} de dias antes de uma renovação`,
          other: `${count.text} dias antes de uma renovação`,
        }),
      Ended: (count: Count) =>
        plural(count, {
          one: `${count.text} dia depois do fim de um serviço`,
          many: `${count.text} de dias depois do fim de um serviço`,
          other: `${count.text} dias depois do fim de um serviço`,
        }),
    },
    sent: "Enviadas",
    last: "Último envio",
    consequence: "Nenhum outro e-mail sairá por causa dela. Os que foram enviados continuam no registro.",
  },
};
