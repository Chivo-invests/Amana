<script lang="ts">
  import { Button, Card, Input, toast } from '$lib/components/ui';
  import type { Milestone } from '$lib/types';
  import { indexer } from '$lib/indexer/client';

  type Props = {
    invoiceId: string;
    /** Freelancer sees Mark delivered; public pay page / client sees Accept/Reject */
    role: 'freelancer' | 'client' | 'viewer';
  };
  let { invoiceId, role }: Props = $props();

  let milestones = $state<Milestone[]>([]);
  let loading = $state(true);
  let busyId = $state<string | null>(null);
  let urlDraft = $state<Record<string, string>>({});

  async function load() {
    loading = true;
    try {
      const res = await indexer.milestones(invoiceId);
      milestones = res.milestones;
    } catch {
      milestones = [];
    } finally {
      loading = false;
    }
  }
  $effect(() => {
    void invoiceId;
    load();
  });

  async function submit(m: Milestone) {
    const raw = urlDraft[m.id] ?? '';
    const urls = raw
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    busyId = m.id;
    try {
      const { milestone } = await indexer.submitMilestone(m.id, urls);
      milestones = milestones.map((x) => (x.id === m.id ? milestone : x));
      toast.success('Marked as delivered');
    } catch {
      toast.error('Could not submit deliverable');
    } finally {
      busyId = null;
    }
  }

  async function accept(m: Milestone) {
    busyId = m.id;
    try {
      const { milestone } = await indexer.acceptMilestone(m.id);
      milestones = milestones.map((x) => (x.id === m.id ? milestone : x));
      toast.success('Milestone accepted — release funds when ready');
    } catch {
      toast.error('Could not accept');
    } finally {
      busyId = null;
    }
  }

  async function reject(m: Milestone) {
    busyId = m.id;
    try {
      const { milestone } = await indexer.rejectMilestone(m.id);
      milestones = milestones.map((x) => (x.id === m.id ? milestone : x));
      toast.success('Milestone rejected');
    } catch {
      toast.error('Could not reject');
    } finally {
      busyId = null;
    }
  }
</script>

{#if !loading && milestones.length > 0}
  <Card padding="md">
    <h3 class="h">Milestones</h3>
    <ul class="list">
      {#each milestones as m}
        <li class="item">
          <div class="top">
            <span class="title">{m.title}</span>
            <span class="badge">{m.status}</span>
          </div>
          {#if m.description}<p class="desc">{m.description}</p>{/if}
          {#if m.deliverableUrls?.length}
            <ul class="urls">
              {#each m.deliverableUrls as u}
                <li><a href={u} target="_blank" rel="noopener noreferrer">{u}</a></li>
              {/each}
            </ul>
          {/if}

          {#if role === 'freelancer' && (m.status === 'pending' || m.status === 'rejected')}
            <Input
              label="Deliverable links (one per line)"
              bind:value={urlDraft[m.id]}
              placeholder="https://…"
            />
            <Button size="sm" loading={busyId === m.id} onclick={() => submit(m)}>
              Mark delivered
            </Button>
          {/if}

          {#if role === 'client' && m.status === 'submitted'}
            <div class="row">
              <Button size="sm" loading={busyId === m.id} onclick={() => accept(m)}>Accept</Button>
              <Button size="sm" variant="secondary" loading={busyId === m.id} onclick={() => reject(m)}>
                Reject
              </Button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  </Card>
{/if}

<style>
  .h { margin: 0 0 12px; font-size: 16px; font-weight: 600; }
  .list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 16px; }
  .item { display: flex; flex-direction: column; gap: 8px; padding-bottom: 12px; border-bottom: 1px solid var(--border-subtle); }
  .top { display: flex; justify-content: space-between; gap: 8px; align-items: center; }
  .title { font-weight: 500; }
  .badge { font-size: 12px; text-transform: capitalize; color: var(--text-secondary); }
  .desc { margin: 0; font-size: 14px; color: var(--text-secondary); }
  .urls { margin: 0; padding-left: 18px; font-size: 13px; }
  .row { display: flex; gap: 8px; }
</style>