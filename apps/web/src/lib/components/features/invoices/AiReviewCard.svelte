<script lang="ts">
  import { onMount } from 'svelte';
  import { Button, Card, toast } from '$lib/components/ui';
  import { indexer } from '$lib/indexer/client';
  import type { Invoice, Milestone } from '$lib/types';
  import { useClock } from '$lib/utils/clock.svelte';
  import { formatDateTime } from '$lib/utils/format';

  /** Auto-release timeline and latest AI review. Asking for a review here never moves money. */
  type Props = { invoiceId: string; canAsk: boolean; milestones: Milestone[]; onreleased?: () => void };
  let { invoiceId, canAsk, milestones, onreleased }: Props = $props();

  type Run = NonNullable<Awaited<ReturnType<typeof indexer.latestAiAssist>>['latest']> & { milestoneId?: string | null };
  let run = $state<Run | null>(null);
  let busy = $state(false);

  const HEADLINE: Record<string, string> = {
    release: 'Suggests releasing', partial: 'Suggests the work is partly done', hold: 'Suggests holding'
  };
  const WHY: Record<string, string> = {
    recommendation_not_release: 'the review didn’t recommend a full release',
    confidence_below_min: 'the review wasn’t confident enough',
    amount_above_cap: 'the amount is above the auto-release limit',
    no_unused_secret: 'Amana has no unused claim secret for this invoice',
    status_not_funded: 'the invoice isn’t funded',
    milestone_not_submitted: 'the milestone is no longer awaiting review'
  };
  const deferred = $derived(run?.guardrailResult === 'deferred_to_client');
  const why = $derived(WHY[run?.guardrailDetail?.split(':')[0] ?? ''] ?? 'a safety check didn’t pass');

  let policy = $state<Invoice | null>(null);
  const clock = useClock();

  // The first delivery still awaiting review, otherwise the most recent delivery.
  const target = $derived.by(() => {
    const sent = milestones
      .filter((m) => m.submittedAt)
      .sort((a, b) => a.submittedAt!.localeCompare(b.submittedAt!));
    return sent.find((m) => m.status === 'submitted') ?? sent.at(-1);
  });
  const windowMs = $derived((policy?.reviewWindowHours ?? 24) * 3_600_000);
  const due = $derived(target?.submittedAt ? Date.parse(target.submittedAt) + windowMs : 0);
  const left = $derived(Math.max(0, due - clock.now));
  const elapsed = $derived(Math.min(1, Math.max(0, 1 - left / windowMs)));
  const own = $derived(run && target && run.milestoneId === target.id ? run : null);
  const needed = $derived(Math.round((policy?.autoReleaseConfidenceMin ?? 0.85) * 100));
  const outcome = $derived(
    target?.status === 'auto_released' ? 'Released automatically'
    : target?.status === 'accepted' ? 'The client accepted, so this milestone won’t auto-release'
    : target?.status === 'rejected' ? 'The client asked for changes, so auto-release is stopped'
    : own?.guardrailResult === 'deferred_to_client' ? `Left to the client: ${why}`
    : own?.guardrailResult === 'failed_guardrail' || own?.guardrailResult === 'error'
      ? 'The automatic check failed. The client can release manually'
    : ''
  );

  function duration(ms: number) {
    const mins = Math.ceil(ms / 60_000);
    const h = Math.floor(mins / 60);
    return h ? `${h} h ${mins % 60} min` : `${mins} min`;
  }

  async function load() {
    try { run = (await indexer.latestAiAssist(invoiceId)).latest; } catch { /* keep the last result */ }
    try { policy = (await indexer.invoice(invoiceId)).invoice; } catch { /* keep the last result */ }
  }

  // Refresh while an automatic decision is still possible.
  async function poll() {
    if (document.hidden || !policy?.autoReleaseEnabled || target?.status !== 'submitted') return;
    await load();
    if (run?.guardrailResult === 'released') onreleased?.();
  }
  async function ask() {
    busy = true;
    try {
      await indexer.releaseAssist(invoiceId);
      await load();
    } catch {
      toast.error('The AI review isn’t available right now. You can still release manually.');
    } finally { busy = false; }
  }
  onMount(() => {
    void load();
    const timer = setInterval(poll, 10_000);
    return () => clearInterval(timer);
  });
</script>

{#if run || canAsk || target}
  <Card padding="md">
    <h3 class="h">Auto-release and AI review</h3>
    {#if policy && !policy.autoReleaseEnabled}
      <p class="sub">Auto-release is off for this invoice. The client releases manually.</p>
    {/if}
    {#if target?.submittedAt}
      <ol class="steps">
        <li class="done">
          <b>Delivered</b>
          <span>{target.title} · {formatDateTime(target.submittedAt)}</span>
        </li>
        {#if policy?.autoReleaseEnabled}
          {@const waiting = target.status === 'submitted' && left > 0}
          <li class:done={!waiting}>
            <b>Review window ({policy.reviewWindowHours ?? 24} h)</b>
            {#if waiting}
              <span>{duration(left)} left. AI check due {formatDateTime(new Date(due).toISOString())}</span>
              <progress max="1" value={elapsed} aria-label="Review window elapsed"></progress>
            {:else if target.status === 'submitted' || target.status === 'auto_released'}
              <span>Ended {formatDateTime(new Date(due).toISOString())}</span>
            {:else}
              <span>Closed by the client’s review</span>
            {/if}
          </li>
          <li class:done={!!own?.recommendation}>
            <b>AI decision</b>
            {#if own?.recommendation}
              <span class={own.recommendation === 'release' ? 'yes' : 'no'}>
                {own.recommendation === 'release' ? 'Approved for release' : 'Not approved'}
                {#if own.guardrailResult === 'pending'}(advice only){/if}
              </span>
              {#if own.confidence != null}
                <span>Confidence {Math.round(own.confidence * 100)}% (auto-release needs {needed}%)</span>
                <progress max="1" value={own.confidence} aria-label="AI confidence"></progress>
              {/if}
            {:else if target.status === 'submitted'}
              <span>{left > 0 ? 'Runs when the review window ends' : 'Due now. Waiting for the next check'}</span>
            {:else}
              <span>No AI decision</span>
            {/if}
          </li>
          <li class:done={!!outcome}>
            <b>Outcome</b>
            <span role="status">{outcome || 'Pending'}</span>
          </li>
        {/if}
      </ol>
      {#if policy?.autoReleaseEnabled && policy.autoReleaseMaxUsd && policy.amount > policy.autoReleaseMaxUsd}
        <p class="note">This invoice is above the {policy.autoReleaseMaxUsd} USDC auto-release limit, so the client will decide.</p>
      {/if}
    {/if}
    {#if deferred && !own}<p class="note" role="status">Not released automatically: {why}. The client decides.</p>{/if}
    {#if run?.recommendation}
      <p class="sub">Latest review</p>
      <p><strong>{HEADLINE[run.recommendation] ?? run.recommendation}</strong>
        {#if run.confidence != null}· {Math.round(run.confidence * 100)}% confidence{/if}</p>
      {#if run.reasons.length}<ul>{#each run.reasons as reason}<li>{reason}</li>{/each}</ul>{/if}
      {#if run.risks.length}<p class="sub">Risks</p><ul>{#each run.risks as risk}<li>{risk}</li>{/each}</ul>{/if}
    {/if}
    <p class="sub">The AI reads the delivery note and any public text it can get from the links. It can’t see images, designs or pages behind a sign-in, so check the work yourself.</p>
    {#if canAsk}<Button size="sm" variant="secondary" loading={busy} onclick={ask}>{run ? 'Review again' : 'Ask for AI review'}</Button>{/if}
  </Card>
{/if}

<style>
  .h { margin: 0 0 8px; font-size: 16px; font-weight: 600; }
  p { margin: 0 0 8px; font-size: 14px; }
  ul { margin: 0 0 8px; padding-left: 18px; font-size: 14px; overflow-wrap: anywhere; }
  .steps { list-style: none; margin: 0 0 12px; padding: 0; }
  .steps li { display: flex; flex-direction: column; gap: 2px; padding: 0 0 12px 12px; font-size: 14px; border-left: 2px solid var(--border-subtle); }
  .steps li.done { border-left-color: var(--color-money-text, currentColor); }
  progress { width: 100%; height: 8px; }
  .yes { font-weight: 600; }
  .no { font-weight: 600; color: var(--color-warning-700); }
  .sub { color: var(--text-secondary); font-size: 13px; }
  .note { padding: 8px 12px; background: var(--color-warning-50); color: var(--color-warning-700); border-radius: var(--radius-btn); }
</style>
