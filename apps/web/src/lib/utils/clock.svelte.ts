import { onMount } from 'svelte';

/** A clock that advances every 5 s and pauses while the tab is hidden. Call during component setup. */
export function useClock() {
  let now = $state(Date.now());
  onMount(() => {
    const update = () => { if (!document.hidden) now = Date.now(); };
    const timer = setInterval(update, 5000);
    document.addEventListener('visibilitychange', update);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  });
  return { get now() { return now; } };
}
