async function getJson<T>(path: string, query: Record<string, string | undefined>): Promise<T> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v != null && v !== '') q.set(k, v);
  }
  const res = await fetch(`/api/indexer/${path}?${q}`);
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`indexer ${res.status}: ${t.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

async function sendJson<T>(
  method: string,
  path: string,
  body?: unknown,
  query: Record<string, string | undefined> = {}
): Promise<T> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v != null && v !== '') q.set(k, v);
  }
  const qs = q.toString();
  const res = await fetch(`/api/indexer/${path}${qs ? `?${qs}` : ''}`, {
    method,
    headers: body != null ? { 'Content-Type': 'application/json' } : undefined,
    body: body != null ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`indexer ${res.status}: ${t.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

export const indexer = {
  invoices: (freelancer: string, opts?: { status?: string; limit?: number }) =>
    getJson<{ invoices: import('$lib/types').Invoice[] }>('invoices', {
      freelancer,
      status: opts?.status,
      limit: opts?.limit != null ? String(opts.limit) : undefined,
    }),

  invoice: (id: string) =>
    getJson<{ invoice: import('$lib/types').Invoice }>('invoices/' + encodeURIComponent(id), {}),

  savings: (freelancer: string) =>
    getJson<{
      summary: { principal: number; yield: number; lifetimeYield: number };
      movements: {
        id: string;
        kind: 'autosave' | 'withdrawal' | 'yield';
        amount: number;
        at: string;
        invoiceId?: string;
      }[];
    }>('savings', { freelancer }),

  activity: (freelancer: string, limit = 50) =>
    getJson<{ events: import('$lib/components/features/activity/activity.service').ActivityEvent[] }>(
      'activity',
      { freelancer, limit: String(limit) }
    ),

  dashboard: (freelancer: string) =>
    getJson<{
      balances: {
        liquid: number;
        savings: number;
        savingsYield: number;
        lifetimeYield: number;
        escrow?: number;
        released?: number;
      };
      invoices: import('$lib/types').Invoice[];
    }>('dashboard', { freelancer }),

  milestones: (invoiceId: string) =>
    getJson<{ milestones: import('$lib/types').Milestone[] }>(
      `invoices/${encodeURIComponent(invoiceId)}/milestones`,
      {}
    ),

  setMilestones: (
    invoiceId: string,
    milestones: { title: string; description?: string; amount?: number; sortOrder?: number }[]
  ) =>
    sendJson<{ milestones: import('$lib/types').Milestone[] }>(
      'PUT',
      `invoices/${encodeURIComponent(invoiceId)}/milestones`,
      { milestones }
    ),

  submitMilestone: (milestoneId: string, deliverableUrls: string[], note?: string) =>
    sendJson<{ milestone: import('$lib/types').Milestone }>(
      'POST',
      `milestones/${encodeURIComponent(milestoneId)}/submit`,
      { deliverableUrls, note }
    ),

  acceptMilestone: (milestoneId: string, note?: string) =>
    sendJson<{ milestone: import('$lib/types').Milestone }>(
      'POST',
      `milestones/${encodeURIComponent(milestoneId)}/accept`,
      { note }
    ),

  rejectMilestone: (milestoneId: string, note?: string) =>
    sendJson<{ milestone: import('$lib/types').Milestone }>(
      'POST',
      `milestones/${encodeURIComponent(milestoneId)}/reject`,
      { note }
    ),

  setInvoicePolicy: (
    invoiceId: string,
    policy: {
      autoReleaseEnabled?: boolean;
      autoReleaseMaxUsd?: number | null;
      autoReleaseConfidenceMin?: number | null;
      reviewWindowHours?: number;
    }
  ) =>
    sendJson<{ policy: Record<string, unknown> }>(
      'PATCH',
      `invoices/${encodeURIComponent(invoiceId)}/policy`,
      policy
    ),

  /** Opt-in custody. Never log claimSecret. Server does not echo it. */
  storeClaimSecret: (invoiceId: string, claimSecret: string) =>
    sendJson<{ ok: boolean; stored: boolean; deduped?: boolean }>(
      'POST',
      `invoices/${encodeURIComponent(invoiceId)}/claim-secret`,
      { claimSecret }
    ),

  claimSecretMeta: (invoiceId: string) =>
    getJson<{ meta: { hasSecret: boolean; used?: boolean } }>(
      `invoices/${encodeURIComponent(invoiceId)}/claim-secret/meta`,
      {}
    ),

  releaseAssist: (invoiceId: string, milestoneId?: string) =>
    sendJson<{
      ok: boolean;
      runId: string;
      recommendation: 'release' | 'partial' | 'hold';
      releasePercent: number;
      confidence: number;
      reasons: string[];
      risks: string[];
      promptVersion: string;
    }>('POST', 'ai/release-assist', { invoiceId, milestoneId }),

  latestAiAssist: (invoiceId: string) =>
    getJson<{
      latest: {
        runId: string;
        recommendation: string | null;
        confidence: number | null;
        reasons: string[];
        risks: string[];
        guardrailResult: string | null;
        guardrailDetail?: string | null;
        createdAt?: string;
      } | null;
    }>(`invoices/${encodeURIComponent(invoiceId)}/ai/latest`, {}),
};