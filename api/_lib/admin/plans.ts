import type { Request, Response } from 'express';
import { asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { plans, subscriptions, users } from '../../../db/schema.js';
import { writeAuditLog } from '../audit.js';
import type { Db } from '../db.js';
import { parseBody, uuid } from '../validation/index.js';
import { adminRead, adminWrite, invalidRequest } from './gate.js';

export const PLAN_NAMES = ['Free', 'Premium', 'Organization'] as const;
type PlanName = (typeof PLAN_NAMES)[number];

/** Initial feature limits, written once when a plan row is missing. Admins can change them afterwards. */
const DEFAULT_LIMITS: Record<PlanName, { girlAiDailyLimit: number; maxContacts: number }> = {
  Free: { girlAiDailyLimit: 20, maxContacts: 5 },
  Premium: { girlAiDailyLimit: 200, maxContacts: 20 },
  Organization: { girlAiDailyLimit: 1000, maxContacts: 100 },
};

/** No Billing_Provider exists in v2: nothing is charged and no paid subscription is ever active. */
const BILLING = 'not_configured' as const;

async function ensurePlans(db: Db): Promise<void> {
  await db
    .insert(plans)
    .values(PLAN_NAMES.map((name) => ({ name, ...DEFAULT_LIMITS[name] })))
    .onConflictDoNothing({ target: plans.name });
}

const planView = (p: typeof plans.$inferSelect) => ({
  name: p.name,
  girlAiDailyLimit: p.girlAiDailyLimit,
  maxContacts: p.maxContacts,
  billing: BILLING,
  billingStatus: 'Planned – not implemented',
});

const limitsBody = z
  .object({
    girlAiDailyLimit: z.number('invalid_type').int('invalid_type').min(0, 'out_of_range').max(100000, 'out_of_range').optional(),
    maxContacts: z.number('invalid_type').int('invalid_type').min(0, 'out_of_range').max(10000, 'out_of_range').optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'empty_update');

const assignBody = z.object({ plan: z.enum(PLAN_NAMES, 'invalid_value') }).strict();

export async function listPlansHandler(req: Request, res: Response): Promise<void> {
  const ctx = await adminRead(req, res);
  if (!ctx) return;
  await ensurePlans(ctx.db);
  const rows = await ctx.db.select().from(plans).orderBy(asc(plans.name));
  const order = (n: string) => PLAN_NAMES.indexOf(n as PlanName);
  res.json({ billing: BILLING, plans: rows.sort((a, b) => order(a.name) - order(b.name)).map(planView) });
}

export async function updatePlanHandler(req: Request, res: Response): Promise<void> {
  const ctx = await adminWrite(req, res);
  if (!ctx) return;
  const name = z.enum(PLAN_NAMES).safeParse(req.params.name);
  if (!name.success) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const parsed = parseBody(limitsBody, req.body);
  if (!parsed.ok) return invalidRequest(res, parsed.errors);
  await ensurePlans(ctx.db);
  const [row] = await ctx.db.update(plans).set(parsed.data).where(eq(plans.name, name.data)).returning();
  await writeAuditLog(ctx.actorId, 'admin.plan.update', 'plan', name.data, { result: 'success', plan: name.data, field_count: Object.keys(parsed.data).length }, ctx.db);
  res.json({ plan: planView(row!) });
}

async function currentPlan(db: Db, userId: string): Promise<PlanName> {
  const rows = await db
    .select({ name: plans.name, startedAt: subscriptions.startedAt })
    .from(subscriptions)
    .innerJoin(plans, eq(plans.id, subscriptions.planId))
    .where(eq(subscriptions.userId, userId));
  rows.sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  return (rows[0]?.name as PlanName | undefined) ?? 'Free';
}

const assignmentView = (userId: string, plan: PlanName) => ({
  userId,
  plan,
  billing: BILLING,
  paymentStatus: 'none' as const,
});

export async function getAssignmentHandler(req: Request, res: Response): Promise<void> {
  const ctx = await adminRead(req, res);
  if (!ctx) return;
  const id = uuid.safeParse(req.params.userId);
  if (!id.success) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const [u] = await ctx.db.select({ id: users.id }).from(users).where(eq(users.id, id.data));
  if (!u) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  res.json({ assignment: assignmentView(u.id, await currentPlan(ctx.db, u.id)) });
}

/** PUT /plans/assignments/:userId {plan}: records the plan (limits only). No payment is taken or implied. */
export async function assignPlanHandler(req: Request, res: Response): Promise<void> {
  const ctx = await adminWrite(req, res);
  if (!ctx) return;
  const id = uuid.safeParse(req.params.userId);
  if (!id.success) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  const parsed = parseBody(assignBody, req.body);
  if (!parsed.ok) return invalidRequest(res, parsed.errors);
  const [u] = await ctx.db.select({ id: users.id }).from(users).where(eq(users.id, id.data));
  if (!u) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  await ensurePlans(ctx.db);
  const [plan] = await ctx.db.select().from(plans).where(eq(plans.name, parsed.data.plan));
  await ctx.db.delete(subscriptions).where(eq(subscriptions.userId, u.id));
  await ctx.db.insert(subscriptions).values({ userId: u.id, planId: plan!.id });
  await writeAuditLog(ctx.actorId, 'admin.plan.assign', 'user', u.id, { result: 'success', plan: parsed.data.plan }, ctx.db);
  res.json({ assignment: assignmentView(u.id, parsed.data.plan) });
}
