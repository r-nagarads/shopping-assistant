import type { Conversation, Verdict } from "./types";

const CONVERSATION_KEY = "conversation";
const API_KEY_KEY = "anthropicApiKey";
const ASSOCIATE_TAGS_KEY = "associateTags";

export type AssociateTags = Record<Verdict, string>;

// Placeholders until a real Amazon Associates (amazon.in) account is enrolled —
// per-verdict tracking IDs let Associates Central report conversion rate broken
// down by verdict (e.g. do best_buy picks actually convert better than good/skip).
// Replace with real tracking IDs once enrolled; until then these tag links with
// values Amazon won't recognize, so no conversions will attribute.
export const DEFAULT_ASSOCIATE_TAGS: AssociateTags = {
  best_buy: "shopassist-bestbuy-21",
  good: "shopassist-good-21",
  skip: "shopassist-skip-21",
  wait: "shopassist-wait-21",
};

export async function getConversation(): Promise<Conversation | null> {
  const result = await chrome.storage.session.get(CONVERSATION_KEY);
  return (result[CONVERSATION_KEY] as Conversation | undefined) ?? null;
}

export async function saveConversation(conversation: Conversation): Promise<void> {
  await chrome.storage.session.set({ [CONVERSATION_KEY]: conversation });
}

export async function clearConversation(): Promise<void> {
  await chrome.storage.session.remove(CONVERSATION_KEY);
}

export async function getApiKey(): Promise<string | null> {
  const result = await chrome.storage.local.get(API_KEY_KEY);
  return (result[API_KEY_KEY] as string | undefined) ?? null;
}

export async function setApiKey(apiKey: string): Promise<void> {
  await chrome.storage.local.set({ [API_KEY_KEY]: apiKey });
}

export async function getAssociateTags(): Promise<AssociateTags> {
  const result = await chrome.storage.local.get(ASSOCIATE_TAGS_KEY);
  return (result[ASSOCIATE_TAGS_KEY] as AssociateTags | undefined) ?? DEFAULT_ASSOCIATE_TAGS;
}

export async function setAssociateTags(tags: AssociateTags): Promise<void> {
  await chrome.storage.local.set({ [ASSOCIATE_TAGS_KEY]: tags });
}
