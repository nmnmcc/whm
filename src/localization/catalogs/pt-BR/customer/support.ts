import type { CustomerTexts } from "../../en/customer/index.ts";

export const support: CustomerTexts["support"] = {
  tickets: {
    subject: "Assunto",
    department: "Departamento",
    state: "Situação",
    lastReply: "Última mensagem",
    empty: "Você ainda não escreveu para nós.",
  },
  question: {
    visitor: "Se você tem uma conta, entre primeiro. Assim sabemos de quais serviços você está falando.",
    email: "E-mail",
    emailHint: "Nossa resposta vai para esse endereço.",
    department: "Departamento",
    service: "Serviço",
    noService: "Nenhum em especial",
    subject: "Assunto",
    message: "Mensagem",
    priority: "Prioridade",
    send: "Enviar",
    nobody: "No momento, ninguém recebe mensagens por aqui.",
  },
  ticket: {
    sent: "Obrigado. Recebemos a sua mensagem.",
    number: "Número",
    guest:
      "Só o endereço desta página traz você de volta para cá. Ele também está nos nossos e-mails sobre este chamado.",
    you: "Você",
    reply: "Escreva para nós",
    live: "Novas respostas aparecem aqui automaticamente.",
    closed: "Este chamado está encerrado. Se você escrever de novo, ele será reaberto.",
    solved: "Tudo resolvido? Então você pode encerrar o chamado. Uma nova mensagem o reabre.",
    close: "Encerrar chamado",
    rate: "Esta resposta foi boa?",
  },
};
