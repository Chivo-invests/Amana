/**
 * C6 — Auto-release worker
 *
 * After review_window_hours, optionally release on-chain via release_with_secret
 * only when deterministic guardrails pass. Gemini never sees the claim secret.
 */
import { and, eq, isNull, sql, inArray } from 'drizzle-orm';
import { config } from '../config.js';
import { getDb, schema, type Db } from '../db/client.js';
import { logger } from '../logger.js';
import { runReleaseAssist } from '../ai/releaseAssist.js';
import { isGeminiConfigured } from '../ai/gemini.js';
import {
  getDecryptedClaimSecret,
  markClaimSecretUsed,
  isClaimSecretCryptoConfigured,
} from '../api/claimSecrets.js';
import { callReleaseWithSecret } from '../stellar/releaseWithSecret.js';

let running = false;
let timer: ReturnType<typeof setTimeout> | null = null;

/** Terminal outcomes — do not re-attempt the same milestone */
const TERMINAL_GUARDRAILS = new Set([
  'released',
  'deferred_to_client',
  'failed_guardrail',
]);

type GuardrailFail = {
  ok: false;
  code: string;
  detail?: string;
};

type GuardrailPass = { ok: true };

function parseAmount(v: unknown): number {
  const n = Number(String(v ?? '').trim());
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Deterministic guardrails (roadmap C6). Model output is only one input.
 * Never put the claim secret here.
 */
function evaluateGuardrails(params: {
  invoiceStatus: string;
  milestoneStatus: string;
  recommendation: string | null | undefined;
  confidence: number | null | undefined;
  confidenceMin: number;
  amountUsd: number;
  maxUsd: number | null;
  hasUnusedSecret: boolean;
}): GuardrailPass | GuardrailFail {
  const {
    invoiceStatus,
    milestoneStatus,
    recommendation,
    confidence,
    confidenceMin,
    amountUsd,
    maxUsd,
    hasUnusedSecret,
  } = params;

  if (invoiceStatus !== 'Funded') {
    return { ok: false, code: 'status_not_funded', detail: invoiceStatus };
  }
  if (milestoneStatus !== 'submitted') {
    return {
      ok: false,
      code: 'milestone_not_submitted',
      detail: milestoneStatus,
    };
  }
  // v1: do not auto-chain on partial
  if (recommendation !== 'release') {
    return {
      ok: false,
      code: 'recommendation_not_release',
      detail: String(recommendation ?? 'null'),
    };
  }
  const conf = confidence ?? 0;
  if (!(conf >= confidenceMin)) {
    return {
      ok: false,
      code: 'confidence_below_min',
      detail: `${conf} < ${confidenceMin}`,
    };
  }
  if (maxUsd != null && Number.isFinite(maxUsd) && amountUsd > maxUsd) {
    return {
      ok: false,
      code: 'amount_above_cap',
      detail: `${amountUsd} > ${maxUsd}`,
    };
  }
  if (!hasUnusedSecret) {
    return { ok: false, code: 'no_unused_secret' };
  }
  return { ok: true };
}

async function alreadyTerminalForMilestone(
  db: Db,
  milestoneId: bigint
): Promise<boolean> {
  const rows = await db
    .select({
      guardrailResult: schema.aiReleaseRuns.guardrailResult,
    })
    .from(schema.aiReleaseRuns)
    .where(eq(schema.aiReleaseRuns.milestoneId, milestoneId))
    .limit(20);

  return rows.some(
    (r) => r.guardrailResult && TERMINAL_GUARDRAILS.has(r.guardrailResult)
  );
}

/**
 * Find candidates:
 * - milestone status = submitted
 * - submitted_at + review_window_hours < now
 * - invoice auto_release_enabled = 1
 * - invoice status = Funded
 */
async function findDueCandidates(db: Db) {
  // Join in SQL so review window is evaluated server-side
  const rows = await db
    .select({
      milestone: schema.milestones,
      invoice: schema.invoices,
    })
    .from(schema.milestones)
    .innerJoin(
      schema.invoices,
      eq(schema.milestones.invoiceId, schema.invoices.id)
    )
    .where(
      and(
        eq(schema.milestones.status, 'submitted'),
        eq(schema.invoices.status, 'Funded'),
        eq(schema.invoices.autoReleaseEnabled, 1),
        sql`${schema.milestones.submittedAt} IS NOT NULL`,
        sql`${schema.milestones.submittedAt} + make_interval(secs => ${schema.invoices.reviewWindowHours} * 3600) < now()`
      )
    )
    .limit(10);

  return rows;
}

async function processOne(
  db: Db,
  row: {
    milestone: typeof schema.milestones.$inferSelect;
    invoice: typeof schema.invoices.$inferSelect;
  }
): Promise<void> {
  const { milestone, invoice } = row;
  const invoiceId = invoice.id.toString();
  const milestoneId = milestone.id.toString();

  // Single attempt per milestone (idempotent under retries)
  if (await alreadyTerminalForMilestone(db, milestone.id)) {
    logger.debug(
      { milestoneId, invoiceId },
      'auto-release skip: terminal run exists'
    );
    return;
  }

  // Re-check secret presence before spending a Gemini call when possible
  const secretMeta = await db
    .select({
      usedAt: schema.claimSecrets.usedAt,
    })
    .from(schema.claimSecrets)
    .where(eq(schema.claimSecrets.invoiceId, invoice.id))
    .limit(1);

  const hasRow = secretMeta[0] != null;
  const unused = hasRow && !secretMeta[0]!.usedAt;

  if (!unused) {
    // No evaluation worth running — audit a lightweight deferred row
    await db.insert(schema.aiReleaseRuns).values({
      invoiceId: invoice.id,
      milestoneId: milestone.id,
      promptVersion: 'worker-precheck',
      inputSnapshot: {
        reason: 'no_unused_secret',
        invoiceId,
        milestoneId,
      },
      recommendation: null,
      guardrailResult: 'deferred_to_client',
      error: 'no_unused_secret',
      createdAt: new Date(),
    });
    logger.info(
      { invoiceId, milestoneId },
      'auto-release deferred: no unused secret'
    );
    return;
  }

  if (!isGeminiConfigured()) {
    logger.warn('auto-release: Gemini not configured — skip tick');
    return;
  }

  // C5 evaluation (inserts ai_release_runs with guardrail_result = pending)
  let runId: string;
  let recommendation: string;
  let confidence: number;
  try {
    const assist = await runReleaseAssist(db, {
      invoiceId,
      milestoneId,
    });
    runId = assist.runId;
    recommendation = assist.recommendation;
    confidence = assist.confidence;
  } catch (e: any) {
    logger.warn(
      { err: String(e?.message || e), invoiceId, milestoneId },
      'auto-release assist failed'
    );
    // runReleaseAssist may have already written an error row
    return;
  }

  const confidenceMin =
    invoice.autoReleaseConfidenceMin != null
      ? Number(invoice.autoReleaseConfidenceMin)
      : 0.85;

  const maxUsd =
    invoice.autoReleaseMaxUsd != null
      ? parseAmount(invoice.autoReleaseMaxUsd)
      : null;

  const amountUsd = parseAmount(invoice.amount);

  const gate = evaluateGuardrails({
    invoiceStatus: invoice.status,
    milestoneStatus: milestone.status,
    recommendation,
    confidence,
    confidenceMin: Number.isFinite(confidenceMin) ? confidenceMin : 0.85,
    amountUsd,
    maxUsd: maxUsd != null && Number.isFinite(maxUsd) ? maxUsd : null,
    hasUnusedSecret: true, // checked above; re-verified at decrypt
  });

  if (!gate.ok) {
    await db
      .update(schema.aiReleaseRuns)
      .set({
        guardrailResult: 'deferred_to_client',
        error: `${gate.code}${gate.detail ? `: ${gate.detail}` : ''}`.slice(
          0,
          500
        ),
      })
      .where(eq(schema.aiReleaseRuns.id, BigInt(runId)));

    logger.info(
      { invoiceId, milestoneId, runId, code: gate.code, detail: gate.detail },
      'auto-release deferred (guardrail)'
    );
    return;
  }

  // Decrypt only after all policy checks pass
  let secretHex: string | null = null;
  try {
    secretHex = await getDecryptedClaimSecret(db, invoiceId);
  } catch (e: any) {
    await db
      .update(schema.aiReleaseRuns)
      .set({
        guardrailResult: 'error',
        error: `decrypt_failed: ${String(e?.message || e)}`.slice(0, 500),
      })
      .where(eq(schema.aiReleaseRuns.id, BigInt(runId)));
    logger.warn({ invoiceId, milestoneId }, 'auto-release decrypt failed');
    return;
  }

  if (!secretHex) {
    await db
      .update(schema.aiReleaseRuns)
      .set({
        guardrailResult: 'deferred_to_client',
        error: 'no_unused_secret_at_release',
      })
      .where(eq(schema.aiReleaseRuns.id, BigInt(runId)));
    return;
  }

  // On-chain release via existing relayer helper
  let txHash: string;
  try {
    txHash = await callReleaseWithSecret(invoice.id, secretHex);
  } catch (e: any) {
    const msg = String(e?.message || e);
    await db
      .update(schema.aiReleaseRuns)
      .set({
        guardrailResult: 'error',
        error: msg.slice(0, 500),
      })
      .where(eq(schema.aiReleaseRuns.id, BigInt(runId)));
    logger.warn(
      { invoiceId, milestoneId, err: msg },
      'auto-release chain call failed'
    );
    // Do not mark secret used — may retry after transient RPC failure
    // but terminal-ish: mark failed_guardrail if permanent secret errors
    if (/ClaimSecretUsed|#8|ClaimSecretMismatch|#9|AlreadyReleased|#14/i.test(msg)) {
      await db
        .update(schema.aiReleaseRuns)
        .set({ guardrailResult: 'failed_guardrail' })
        .where(eq(schema.aiReleaseRuns.id, BigInt(runId)));
      try {
        await markClaimSecretUsed(db, invoiceId);
      } catch {
        /* ignore */
      }
    }
    return;
  }

  // Success path
  await markClaimSecretUsed(db, invoiceId);

  await db
    .update(schema.milestones)
    .set({
      status: 'auto_released',
      reviewedAt: new Date(),
      reviewNote: 'auto_released_by_policy',
      updatedAt: new Date(),
    })
    .where(eq(schema.milestones.id, milestone.id));

  // Indexer will also set invoice Released; optimistic update helps UI
  await db
    .update(schema.invoices)
    .set({
      status: 'Released',
      releasedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(schema.invoices.id, invoice.id));

  await db
    .update(schema.aiReleaseRuns)
    .set({
      guardrailResult: 'released',
      txHash,
      error: null,
    })
    .where(eq(schema.aiReleaseRuns.id, BigInt(runId)));

  logger.info(
    { invoiceId, milestoneId, runId, txHash },
    'auto-release success'
  );
}

/** One worker tick — safe to call from cron or admin endpoint */
export async function autoReleaseOnce(): Promise<{ processed: number }> {
  if (!config.DATABASE_URL) return { processed: 0 };
  if (!config.RELAYER_SECRET_KEY) {
    logger.warn('auto-release: RELAYER_SECRET_KEY missing');
    return { processed: 0 };
  }
  if (!isClaimSecretCryptoConfigured()) {
    logger.warn('auto-release: CLAIM_SECRET_ENCRYPTION_KEY missing');
    return { processed: 0 };
  }

  const db = getDb();
  const candidates = await findDueCandidates(db);
  let processed = 0;

  for (const row of candidates) {
    try {
      await processOne(db, row);
      processed += 1;
    } catch (err: any) {
      logger.error(
        {
          err: String(err?.message || err),
          milestoneId: row.milestone.id.toString(),
        },
        'auto-release processOne error'
      );
    }
  }

  return { processed };
}

export function startAutoReleaseWorker() {
  if (running) return;
  running = true;
  const ms = config.AUTO_RELEASE_POLL_MS ?? 60_000;
  logger.info({ ms }, 'Starting auto-release worker (C6)');

  const loop = async () => {
    if (!running) return;
    try {
      await autoReleaseOnce();
    } catch (err) {
      logger.error({ err }, 'auto-release loop error');
    } finally {
      if (running) timer = setTimeout(loop, ms);
    }
  };
  void loop();
}

export function stopAutoReleaseWorker() {
  running = false;
  if (timer) clearTimeout(timer);
  timer = null;
}