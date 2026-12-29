// A player-facing text that is not a finished sentence yet: a translation key with its values, or
// several texts in a row. View-model helpers return messages, and components say them in the
// language that is active at that moment.

export type MessageValue = string | number | Message;

export type Message =
  | { key: string; values?: Record<string, MessageValue> }
  | { separator: string; parts: Message[] };

export type Translate = (key: string, values?: Record<string, string | number>) => string;

export function message(key: string, values?: Record<string, MessageValue>): Message {
  return values ? { key, values } : { key };
}

/** Several messages in a row, for example "3 wood delivered · 1 kill". */
export function sequence(parts: Message[], separator = " · "): Message {
  return { separator, parts };
}

export function say(translate: Translate, text: Message): string {
  if ("parts" in text) return text.parts.map((part) => say(translate, part)).join(text.separator);
  const values = Object.fromEntries(
    Object.entries(text.values ?? {}).map(([name, value]) => [
      name,
      typeof value === "object" ? say(translate, value) : value,
    ]),
  );
  return translate(text.key, values);
}
