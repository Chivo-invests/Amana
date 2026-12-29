<script lang="ts">
  import type { InvoiceStatus, Milestone } from '$lib/types';
  import MilestonePanel from './MilestonePanel.svelte';
  import AiReviewCard from './AiReviewCard.svelte';

  type Props = { invoiceId: string; status: InvoiceStatus; role: 'freelancer' | 'client' };
  let { invoiceId, status, role }: Props = $props();
  let milestones = $state<Milestone[]>([]);
  let version = $state(0); // bump to reload the list after an automatic release
  const byPolicy = $derived(milestones.some((m) => m.status === 'auto_released'));
  const awaiting = $derived(status === 'Funded' && milestones.some((m) => m.status === 'submitted'));
</script>

{#if byPolicy}
  <p class="banner" role="status">Released by policy after the review window.</p>
{/if}
{#key version}
  <MilestonePanel {invoiceId} {role} onchange={(m) => (milestones = m)} />
{/key}
{#if milestones.length > 0}<AiReviewCard {invoiceId} canAsk={awaiting} {milestones} onreleased={() => version++} />{/if}

<style>
  .banner { margin: 0; padding: 12px 14px; font-size: 14px; font-weight: 500; background: var(--color-money-bg); border-radius: var(--radius-btn); }
</style>
