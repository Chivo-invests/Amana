<script lang="ts">
  import { Button, Illustration } from '$lib/components/ui';
  import { routes } from '$lib/config/navigation';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
</script>

<section class="hero">
  <div class="wrap">
    <div class="copy">
      <span class="eyebrow">Built for Nigerian freelancers</span>
      <h1 class="text-display">Escrow for Nigerian freelancers. Get paid when the work is done.</h1>
      <p>Send an invoice and your client pays in USDC, even from another chain. Amana holds the money safely on Stellar until you deliver. Your client releases it, or opt-in AI-assisted auto-release can. Part of every payment goes to savings.</p>
      <p class="soon"><strong>Coming very soon:</strong> Amana for artisans, such as plumbers, tailors and electricians.</p>
      <div class="actions">
        <Button size="lg" href={routes.welcome} iconLeft={ShieldCheck}>Start with Passkey</Button>
        <Button size="lg" variant="secondary" href="#how-it-works">How it works</Button>
      </div>
    </div>
    <div class="art"><Illustration name="landing-hero" /></div>
  </div>
</section>

<style>
  .hero { background: var(--bg-surface); padding-block: var(--space-8, 32px); }
  .wrap { display: grid; gap: var(--space-8, 32px); align-items: center; max-width: var(--content-max); margin-inline: auto; padding-inline: var(--space-4); }
  .copy { display: flex; flex-direction: column; gap: var(--space-4); }
  h1 { font-size: 32px; }
  .eyebrow { align-self: flex-start; padding: 6px 12px; font-size: 14px; font-weight: 600; color: var(--color-primary-700); background: var(--color-primary-50); border-radius: var(--radius-full); }
  .soon { font-size: 15px; }
  p { max-width: 520px; font-size: 18px; color: var(--text-secondary); }
  .actions { display: flex; flex-direction: column; gap: var(--space-3); margin-top: var(--space-2); }
  .art { display: flex; justify-content: center; padding: var(--space-6); background: var(--color-primary-50); border-radius: var(--radius-modal); }
  @media (min-width: 640px) { .wrap { padding-inline: var(--space-6); } .actions { flex-direction: row; } .hero { padding-block: var(--space-12, 48px); } h1 { font-size: 40px; } }
  @media (min-width: 1024px) { .wrap { grid-template-columns: 1.2fr 1fr; padding-inline: var(--space-8, 32px); } .hero { padding-block: 80px; } h1 { font-size: 48px; } }
</style>
