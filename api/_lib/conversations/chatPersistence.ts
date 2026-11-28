import type { Request, Response } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { consentRecords, conversations, messages } from '../../../db/schema.ts';
import { guardStateChanging } from '../auth/guard.ts';
import { encryptField } from '../crypto.ts';
import { getApiDb, isDatabaseConfigured, type Db } from '../db.ts';
import { readSessionToken, requireSession, type SessionUser } from '../session.ts';
import { fieldAad } from '../users/fieldAad.ts';
import { uuid } from '../validation/index.ts';
import { cycleContextProvider, memoryContextProvider } from '../ai/contextProviders.ts';
import { DEFAULT_TITLE } from './conversations.ts';

/** Consent purpose that gates saving Girl AI conversations to the account. Default OFF (no record = not granted). */
export const CONVERSATION_CONSENT_PURPOSE = 'conversation_history';

export interface ChatContextInput {
  user: SessionUser;
  db: Db;
}

/**
 * Extension hook for later tasks (AI memory, cycle context): register a function that returns a short
 * context string for the signed-in user, or null. Results are passed to `LlmClient.complete` as
 * `{ context }` and appended after the Safety_Rules, which always stay first. Defaults: approved AI memory and cycle summary (each returns null without the user's consents).
 * Providers must enforce their own consent checks and must never throw into the chat flow (errors are swallowed).
 */
export type ChatContextProvider = (input: ChatContextInput) => Promise<string | null> | string | null;
export const chatContextProviders: ChatContextProvider[] = [memoryContextProvider, cycleContextProvider];

export async function collectChatContext(input: ChatContextInput): Promise<string[]> {
  const out: string[] = [];
  for (const provider of chatContextProviders) {
    try {
      const text = await provider(input);
      if (text) out.push(text);
    } catch {
      // A failing provider must not break the chat.
    }
  }
  return out;
}

/** Returns the signed-in user when a valid session cookie is present; null otherwise (never writes a response). */
export async function optionalSessionUser(req: Request): Promise<{ user: SessionUser; db: Db } | null> {
  if (!isDatabaseConfigured() || !readSessionToken(req)) return null;
  try {
    const db = await getApiDb();
    const auth = await requireSession(req, { db });
    return auth.ok ? { user: auth.user, db } : null;
  } catch {
    return null;
  }
}

export interface ChatExtras {
  conversationId?: string;
  save: boolean;
}

/** Reads the optional `conversationId` / `save` fields; null when present but malformed. */
export function parseChatExtras(body: unknown): ChatExtras | null {
  const b = (body ?? {}) as { conversationId?: unknown; save?: unknown };
  let conversationId: string | undefined;
  if (b.conversationId !== undefined) {
    const parsed = uuid.safeParse(b.conversationId);
    if (!parsed.success) return null;
    conversationId = parsed.data;
  }
  if (b.save !== undefined && typeof b.save !== 'boolean') return null;
  return { ...(conversationId ? { conversationId } : {}), save: b.save === true || conversationId !== undefined };
}

export async function hasConversationConsent(db: Db, userId: string): Promise<boolean> {
  const [latest] = await db
    .select({ state: consentRecords.state })
    .from(consentRecords)
    .where(and(eq(consentRecords.userId, userId), eq(consentRecords.purpose, CONVERSATION_CONSENT_PURPOSE)))
    .orderBy(desc(consentRecords.createdAt))
    .limit(1);
  return latest?.state === 'granted';
}

export type PersistPlan =
  | { kind: 'none'; reason?: 'not_signed_in' | 'consent_not_granted' }
  | { kind: 'save'; db: Db; userId: string; conversationId?: string };

/**
 * Decides whether this chat request is saved. Saving needs: a request opt-in, a valid session,
 * the user's conversation-history consent, CSRF + chat rate limit, and (when given) an owned conversation.
 * Returns 'responded' after writing an error response (403 csrf, 429, 404 unknown conversation).
 */
export async function planPersistence(
  req: Request,
  res: Response,
  extras: ChatExtras,
  session: { user: SessionUser; db: Db } | null,
): Promise<PersistPlan | 'responded'> {
  if (!extras.save) return { kind: 'none' };
  if (!session) return { kind: 'none', reason: 'not_signed_in' };
  const { user, db } = session;
  if (!(await guardStateChanging(req, res, 'chat'))) return 'responded';
  if (extras.conversationId) {
    const [owned] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(and(eq(conversations.id, extras.conversationId), eq(conversations.userId, user.id)));
    if (!owned) {
      res.status(404).json({ error: 'not_found' });
      return 'responded';
    }
  }
  if (!(await hasConversationConsent(db, user.id))) return { kind: 'none', reason: 'consent_not_granted' };
  return { kind: 'save', db, userId: user.id, ...(extras.conversationId ? { conversationId: extras.conversationId } : {}) };
}

/** Stores the latest user message and the assistant reply, encrypted. Creates the conversation when needed. */
export async function persistExchange(
  plan: Extract<PersistPlan, { kind: 'save' }>,
  userMessage: string | null,
  reply: string,
): Promise<string> {
  const { db, userId } = plan;
  const aad = fieldAad.messageContent(userId);
  return db.transaction(async (tx) => {
    let conversationId = plan.conversationId;
    if (!conversationId) {
      const [c] = await tx.insert(conversations).values({ userId, title: DEFAULT_TITLE }).returning({ id: conversations.id });
      conversationId = c!.id;
    }
    const now = Date.now();
    const rows: (typeof messages.$inferInsert)[] = [];
    if (userMessage !== null) {
      rows.push({ conversationId, role: 'user', contentEnc: encryptField(userMessage, aad), source: 'llm', createdAt: new Date(now) });
    }
    rows.push({ conversationId, role: 'assistant', contentEnc: encryptField(reply, aad), source: 'llm', createdAt: new Date(now + 1) });
    await tx.insert(messages).values(rows);
    return conversationId;
  });
}
