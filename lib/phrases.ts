// The few fixed lines AIVA says without asking the model, in every language
// it speaks.
import type { Business } from "./types";

type Phrase = "welcomeBack" | "stillThere" | "goodbye" | "willCallBack";

const PHRASES: Record<string, Record<Phrase, string>> = {
  en: {
    welcomeBack: "Welcome back to {business}, {name}! This is AIVA. How can I help you today?",
    stillThere: "Are you still there? How can I help you?",
    goodbye: "It seems we've lost each other. Please call again any time. Goodbye!",
    willCallBack: "Nobody can pick up right now, so I've asked the team to call you back. Goodbye!",
  },
  hi: {
    welcomeBack: "{business} में आपका फिर से स्वागत है, {name} जी! मैं AIVA हूँ। मैं आपकी कैसे मदद कर सकती हूँ?",
    stillThere: "क्या आप अभी भी लाइन पर हैं? मैं आपकी कैसे मदद कर सकती हूँ?",
    goodbye: "लगता है आवाज़ नहीं आ रही। कृपया फिर से कॉल करें। नमस्ते!",
    willCallBack: "अभी कोई फ़ोन नहीं उठा पा रहा है, हमारी टीम आपको जल्द ही वापस कॉल करेगी। नमस्ते!",
  },
  es: {
    welcomeBack: "¡Qué gusto oírle de nuevo en {business}, {name}! Soy AIVA. ¿En qué puedo ayudarle hoy?",
    stillThere: "¿Sigue ahí? ¿En qué puedo ayudarle?",
    goodbye: "Parece que se ha cortado. Llámenos cuando quiera. ¡Hasta luego!",
    willCallBack: "Ahora mismo nadie puede atenderle, pero el equipo le devolverá la llamada. ¡Hasta luego!",
  },
  fr: {
    welcomeBack: "Bon retour chez {business}, {name} ! C'est AIVA. Comment puis-je vous aider ?",
    stillThere: "Êtes-vous toujours là ? Comment puis-je vous aider ?",
    goodbye: "Je ne vous entends plus. Rappelez-nous quand vous voulez. Au revoir !",
    willCallBack: "Personne ne peut répondre pour le moment, l'équipe vous rappellera. Au revoir !",
  },
  de: {
    welcomeBack: "Willkommen zurück bei {business}, {name}! Hier ist AIVA. Wie kann ich helfen?",
    stillThere: "Sind Sie noch da? Wie kann ich Ihnen helfen?",
    goodbye: "Ich höre Sie leider nicht mehr. Rufen Sie gern wieder an. Auf Wiederhören!",
    willCallBack: "Gerade ist niemand erreichbar, das Team ruft Sie zurück. Auf Wiederhören!",
  },
  it: {
    welcomeBack: "Che piacere risentirla da {business}, {name}! Sono AIVA. Come posso aiutarla?",
    stillThere: "È ancora in linea? Come posso aiutarla?",
    goodbye: "Sembra che la linea sia caduta. Ci richiami quando vuole. Arrivederci!",
    willCallBack: "Al momento nessuno può rispondere, la richiameremo presto. Arrivederci!",
  },
  pt: {
    welcomeBack: "Que bom ter você de volta na {business}, {name}! Aqui é a AIVA. Como posso ajudar?",
    stillThere: "Você ainda está aí? Como posso ajudar?",
    goodbye: "Parece que a ligação caiu. Ligue quando quiser. Até logo!",
    willCallBack: "Ninguém pode atender agora, mas a equipe vai retornar a sua ligação. Até logo!",
  },
  ja: {
    welcomeBack: "{business}へおかえりなさい、{name}様。AIVAです。ご用件をどうぞ。",
    stillThere: "お電話はつながっていますか？ご用件をどうぞ。",
    goodbye: "お声が聞こえないようです。またいつでもお電話ください。失礼いたします。",
    willCallBack: "ただいま電話に出られる者がおりません。折り返しご連絡いたします。失礼いたします。",
  },
};

export function phrase(
  key: Phrase,
  language: string,
  values: { business?: string; name?: string } = {}
): string {
  return (PHRASES[language] ?? PHRASES.en)[key]
    .replace("{business}", () => values.business ?? "")
    .replace("{name}", () => values.name ?? "");
}

export function greeting(business: Business, caller: { name?: string; language: string }): string {
  if (caller.name) {
    return phrase("welcomeBack", caller.language, {
      business: business.name,
      name: caller.name.split(" ")[0],
    });
  }
  return (
    business.greeting?.replace("{name}", () => business.name) ||
    `Thank you for calling ${business.name}. This is AIVA, your virtual assistant. How can I help you today?`
  );
}
