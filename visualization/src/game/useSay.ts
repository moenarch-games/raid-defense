import { useTranslation } from "@moritzbrantner/i18n/react";
import { say, type Message, type Translate } from "./message";

/** Says a view-model message in the active language. */
export function useSay() {
  const { t } = useTranslation();
  return (text: Message) => say(t as unknown as Translate, text);
}
