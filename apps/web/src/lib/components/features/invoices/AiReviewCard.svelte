<script lang="ts">
  import { onMount } from 'svelte';
  import { Button, Card, toast } from '$lib/components/ui';
  import { indexer } from '$lib/indexer/client';

  /** Latest AI review for an invoice, plus on-request assist. Advisory only: it never moves money. */
  type Props = { invoiceId: string; canAsk: boolean };
  let { invoiceId, canAsk }: Props = $props();

  type Run = NonNullable<Awaited<ReturnType<typeof indexer.latestAiAssist>>['latest']>;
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

  async function load() {
    try { run = (await indexer.latestAiAssist(invoiceId)).latest; } catch { run = null; }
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
  onMount(load);
</script>

{#if run || canAsk}
  <Card padding="md">
    <h3 class="h">AI review</h3>
    {#if deferred}<p class="note" role="status">Not released automatically: {why}. The client decides.</p>{/if}
    {#if run?.recommendation}
      <p><strong>{HEADLINE[run.recommendation] ?? run.recommendation}</strong>
        {#if run.confidence != null}· {Math.round(run.confidence * 100)}% confidence{/if}</p>
      {#if run.reasons.length}<ul>{#each run.reasons as reason}<li>{reason}</li>{/each}</ul>{/if}
      {#if run.risks.length}<p class="sub">Risks</p><ul>{#each run.risks as risk}<li>{risk}</li>{/each}</ul>{/if}
    {/if}
    <p class="sub">The AI reads the submitted text and link addresses. It doesn’t open the links, so check the work yourself.</p>
    {#if canAsk}<Button size="sm" variant="secondary" loading={busy} onclick={ask}>{run ? 'Review again' : 'Ask for AI review'}</Button>{/if}
  </Card>
{/if}

<style>
  .h { margin: 0 0 8px; font-size: 16px; font-weight: 600; }
  p { margin: 0 0 8px; font-size: 14px; }
  ul { margin: 0 0 8px; padding-left: 18px; font-size: 14px; overflow-wrap: anywhere; }
  .sub { color: var(--text-secondary); font-size: 13px; }
  .note { padding: 8px 12px; background: var(--color-warning-50); color: var(--color-warning-700); border-radius: var(--radius-btn); }
</style>
