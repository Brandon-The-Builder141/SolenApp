import type { ConversationEvidence, TopicKeywords } from "./signal-adapters";

// Grammar and generic conversational/task words, not a vocabulary of allowed topics.
const STOP = new Set(
  `a an the this that these those i me my mine you your yours he she it its we our they their them
  and or but so if then than as at by for from in into of on to with without about up out over
  is are was were be been being am do does did have has had can could would should will may might must
  not no yes yeah yep okay ok alright hey yo bro dude man please thanks thank just really very still
  what which who when where why how all any some something anything nothing everything thing things
  today tomorrow yesterday week weeks day days hour hours minute minutes time now later again
  work working worked project projects platform platforms app apps build building built plan planning
  need needs want wants trying try get got getting go going make making say said tell talking talk
  done fixed handled resolved completed finished shipped cancelled canceled abandoned finish fix
  start started stop keep help set reminder reminders timer timers remember think know look like
  also only more much back been never well let lets dont doesnt didnt isnt arent wasnt werent
  havent hasnt cant wont thats whats im ive youre ill weve
  gonna gotta wanna kinda sorta little bit here there somewhere anywhere everywhere
  pretty quite rather enough actually basically literally probably maybe perhaps almost already
  simply right wrong sure good bad better best worse worst nice great fine awesome
  anyway anyways somehow whatever whenever whoever whichever another other others each every
  someone somebody anybody nobody everybody anyone everyone something stuff lot lots
  talking saying doing having looking feeling thinking getting coming going anything`.split(/\s+/)
);

function terms(text: string) {
  return (
    text
      .toLowerCase()
      .replace(/['\u2019]/g, "")
      .match(/[a-z][a-z0-9]{2,}/g) ?? []
  ).filter((word) => !STOP.has(word) && !/\d/.test(word));
}
function canonical(word: string) {
  if (word.length > 5 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && word.endsWith("s") && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
  return word;
}

/** Stable lexical anchors: recurrence admits a topic, adapter evidence decides whether it matters. */
export function extractConversationTopics(
  messages: ConversationEvidence[],
  nowMs = Date.now()
): TopicKeywords[] {
  if (!Number.isFinite(nowMs)) return [];
  const groups = new Map<string, { ids: Set<string>; variants: Set<string> }>();
  const seen = new Set<string>();
  for (const message of messages) {
    if (
      message.role !== "user" ||
      !message.id ||
      seen.has(message.id) ||
      !Number.isFinite(message.createdAtMs) ||
      message.createdAtMs > nowMs ||
      nowMs - message.createdAtMs > 90 * 86400000
    )
      continue;
    seen.add(message.id);
    // URLs and fenced code aren't useful conversational topic evidence in this first pass.
    const content = message.content.replace(/```[\s\S]*?```/g, " ").replace(/https?:\/\/\S+/g, " ");
    for (const word of terms(content)) {
      const key = canonical(word);
      const group = groups.get(key) ?? { ids: new Set<string>(), variants: new Set<string>([key]) };
      group.ids.add(message.id);
      group.variants.add(word);
      groups.set(key, group);
    }
  }
  return [...groups.entries()]
    .filter(([, group]) => group.ids.size >= 2)
    .sort(([a, x], [b, y]) => y.ids.size - x.ids.size || a.localeCompare(b))
    .slice(0, 100)
    .map(([topic, group]) => ({ topic, keywords: [...group.variants].sort() }));
}
