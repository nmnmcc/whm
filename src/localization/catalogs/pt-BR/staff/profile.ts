import type { StaffTexts } from "../../en/staff/index.ts";

export const profile: StaffTexts["profile"] = {
  own: {
    name: "Nome",
    nameHint: "Os clientes o veem ao lado das suas respostas aos chamados.",
    language: "Idioma",
    languageHint: "Destas páginas e dos e-mails que você recebe.",
    timeZone: "Fuso horário",
    timeZoneNone: "O do seu navegador",
    signature: "Assinatura nos chamados",
    signatureHint: "Ela é acrescentada ao final de cada resposta sua.",
    picture: "Foto",
    pictureHint:
      "Ela representa você no topo de cada página e na lista de contas de administrador. Uma imagem quadrada fica melhor.",
    pictureSave: "Usar a foto",
    pictureRemove: "Remover a foto",
    afterAnswer: "Depois de responder a um chamado",
    afterAnswers: { stay: "Continuar nele", list: "Voltar à lista", next: "Ir para o próximo que espera" },
    notices: "Avisos por e-mail",
    noticesHint:
      "Só sobre o que a função permite ver. Um chamado é avisado a todo o departamento e, depois que tem um responsável, somente a ele.",
    notice: {
      tickets: "Novas mensagens em chamados",
      orders: "Novos pedidos",
      customers: "Dados que os clientes alteram",
      failures: "Tarefas com falha",
      disputes: "Pagamentos contestados",
      security: "Tentativas demais de acesso da equipe",
      domains: "Diferenças nos registradores",
    },
  },
  keys: {
    intro:
      "Com uma chave, um programa seu pode usar a API. Ele pode fazer o que você escolher aqui, e nunca mais do que você mesmo.",
    manual: "O que a API pode fazer (OpenAPI)",
    add: "Nova chave",
    description: "Para que serve?",
    descriptionHint: "Para você distinguir suas chaves depois.",
    networks: "De onde pode ser usada",
    networksHint:
      "Um endereço ou rede por linha, como 203.0.113.7 ou 2001:db8::/32. Sem nenhum, a chave funciona de qualquer lugar.",
    permissions: "O que ela pode fazer",
    uses: "O que ela fez",
    create: "Criar a chave",
    fresh: "Sua nova chave",
    freshHint: "Copie agora e guarde em lugar seguro. Ela nunca mais será mostrada.",
    header: "Os programas a enviam em cada requisição neste cabeçalho:",
    kept: "Já copiei",
    anywhere: "Qualquer lugar",
    createdAt: "Criada em",
    lastUsedAt: "Último uso",
    never: "Nunca",
    question: (name: string) => `Remover a chave “${name}”?`,
    consequence: "Os programas que a usam deixam de funcionar na hora.",
  },
};
