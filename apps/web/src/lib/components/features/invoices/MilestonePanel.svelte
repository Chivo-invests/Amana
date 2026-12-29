<script lang="ts">
  import { untrack } from "svelte";
  import { Button, Card, Input, toast } from "$lib/components/ui";
  import type { Milestone } from "$lib/types";
  import { indexer } from "$lib/indexer/client";

  type Props = {
    invoiceId: string;
    /** Freelancer sees Mark delivered; public pay page / client sees Accept/Reject */
    role: "freelancer" | "client" | "viewer";
    /** Called whenever the list changes, so pages can react to submissions and auto-release. */
    onchange?: (milestones: Milestone[]) => void;
  };
  let { invoiceId, role, onchange }: Props = $props();

  const LABELS: Record<Milestone["status"], string> = {
    pending: "Not delivered",
    submitted: "Delivered, awaiting review",
    accepted: "Accepted",
    rejected: "Changes requested",
    auto_released: "Released by policy",
  };
  // Links are user-supplied: never turn javascript: or data: URLs into anchors.
  const isWebLink = (u: string) => /^https?:\/\//i.test(u);
  let failed = $state(false);

  let milestones = $state<Milestone[]>([]);
  let loading = $state(true);
  let busyId = $state<string | null>(null);
  let urlDraft = $state<Record<string, string>>({});
  let noteDraft = $state<Record<string, string>>({});

  async function load() {
    loading = true;
    failed = false;
    try {
      const res = await indexer.milestones(invoiceId);
      milestones = res.milestones;
      // Ensure bind targets are never undefined (Input uses $bindable(''))
      const next: Record<string, string> = { ...urlDraft };
      for (const m of res.milestones) {
        if (next[m.id] === undefined) next[m.id] = "";
      }
      urlDraft = next;
      onchange?.(milestones);
    } catch {
      milestones = [];
      failed = true;
    } finally {
      loading = false;
    }
  }
  $effect(() => {
    void invoiceId;
    untrack(load);
  });

  async function submit(m: Milestone) {
    const raw = urlDraft[m.id] ?? "";
    const urls = raw
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (urls.some((u) => !isWebLink(u))) {
      toast.error("Links must start with https:// or http://");
      return;
    }
    busyId = m.id;
    try {
      const { milestone } = await indexer.submitMilestone(m.id, urls, noteDraft[m.id]?.trim() || undefined);
      milestones = milestones.map((x) => (x.id === m.id ? milestone : x));
      onchange?.(milestones);
      toast.success("Marked as delivered");
    } catch {
      toast.error("Could not submit deliverable");
    } finally {
      busyId = null;
    }
  }

  async function accept(m: Milestone) {
    busyId = m.id;
    try {
      const { milestone } = await indexer.acceptMilestone(m.id);
      milestones = milestones.map((x) => (x.id === m.id ? milestone : x));
      onchange?.(milestones);
      toast.success("Milestone accepted — release funds when ready");
    } catch {
      toast.error("Could not accept");
    } finally {
      busyId = null;
    }
  }

  async function reject(m: Milestone) {
    busyId = m.id;
    try {
      const { milestone } = await indexer.rejectMilestone(m.id);
      milestones = milestones.map((x) => (x.id === m.id ? milestone : x));
      onchange?.(milestones);
      toast.success("Milestone rejected");
    } catch {
      toast.error("Could not reject");
    } finally {
      busyId = null;
    }
  }
</script>

{#if failed}
  <Card padding="md">
    <p class="desc" role="alert">We couldn’t load the milestones.</p>
    <Button size="sm" variant="secondary" onclick={load}>Try again</Button>
  </Card>
{:else if !loading && milestones.length > 0}
  <Card padding="md">
    <h3 class="h">Milestones</h3>
    <ul class="list">
      {#each milestones as m}
        <li class="item">
          <div class="top">
            <span class="title">{m.title}</span>
            <span class="badge">{LABELS[m.status]}</span>
          </div>
          {#if m.description}<p class="desc">{m.description}</p>{/if}
          {#if m.deliverableUrls?.length}
            <ul class="urls">
              {#each m.deliverableUrls as u}
                <li>
                  {#if isWebLink(u)}<a
                      href={u}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {u}
                    </a>{:else}{u}{/if}
                </li>
              {/each}
            </ul>
          {/if}

          {#if role === "freelancer" && (m.status === "pending" || m.status === "rejected")}
            <Input
              label="Deliverable links (one per line)"
              value={urlDraft[m.id] ?? ""}
              oninput={(e) => {
                urlDraft[m.id] = (e.currentTarget as HTMLInputElement).value;
              }}
              placeholder="https://…"
            />
            <label class="note">
              What did you deliver? (optional)
              <textarea
                rows="3"
                maxlength="1000"
                value={noteDraft[m.id] ?? ""}
                oninput={(e) => (noteDraft[m.id] = e.currentTarget.value)}
              ></textarea>
            </label>
            <Button
              size="sm"
              loading={busyId === m.id}
              onclick={() => submit(m)}
            >
              Mark delivered
            </Button>
          {/if}

          {#if m.status === "submitted" && m.reviewNote}
            <p class="desc">Delivery note: {m.reviewNote}</p>
          {/if}

          {#if role === "client" && m.status === "submitted"}
            <div class="row">
              <Button
                size="sm"
                loading={busyId === m.id}
                onclick={() => accept(m)}
              >
                Accept
              </Button>
              <Button
                size="sm"
                variant="secondary"
                loading={busyId === m.id}
                onclick={() => reject(m)}
              >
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
  .h {
    margin: 0 0 12px;
    font-size: 16px;
    font-weight: 600;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .item {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--border-subtle);
  }
  .top {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    align-items: center;
  }
  .title {
    font-weight: 500;
  }
  .badge {
    font-size: 12px;
    color: var(--text-secondary);
  }
  .desc {
    margin: 0;
    font-size: 14px;
    color: var(--text-secondary);
  }
  .urls {
    margin: 0;
    padding-left: 18px;
    font-size: 13px;
    word-break: break-all;
  }
  .note {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 14px;
  }
  .note textarea {
    font: inherit;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-radius: var(--radius-input);
    resize: vertical;
  }
  .row {
    display: flex;
    gap: 8px;
  }
</style>
