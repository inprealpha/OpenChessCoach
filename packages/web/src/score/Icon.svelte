<script module lang="ts">
  const symbols = {
    left: 'M15 5l-7 7 7 7',
    right: 'M9 5l7 7-7 7',
    close: 'M5 5l14 14M19 5L5 19',
    down: 'M5 9l7 7 7-7',
    arrow: 'M3 12h18M14 5l7 7-7 7',
    sliders: 'M3 6h9m4 0h5M3 12h4m4 0h10M3 18h11m4 0h3M12 4h4v4h-4ZM7 10h4v4H7ZM14 16h4v4h-4Z',
    flip: 'M2 7h19m-14-5L2 7l5 5M22 17H3m14-5l5 5-5 5',
    book: 'M12 6C8 4 6 4 2 4v14c4 0 7 0 10 2 3-2 6-2 10-2V4c-4 0-6 0-10 2Zm0 0v14',
    retry: 'M4 4v6h6M5 9a8 8 0 1 1 .25 7',
    skip: 'M5 6v12l9.7-6ZM19 5v14',
    bulb: 'M9 18h6m-5 3h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3Z',
    check: 'M4 12.5l5.5 5.5L20.5 6.5',
    star: 'M12 3.4l2.6 5.6 6.1.8-4.5 4.2 1.2 6.1L12 17.1l-5.4 3 1.2-6.1L3.3 9.8 9.4 9Z',
    sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11',
    more: 'M4.2 12a.8.8 0 1 0 1.6 0a.8.8 0 1 0-1.6 0M11.2 12a.8.8 0 1 0 1.6 0a.8.8 0 1 0-1.6 0M18.2 12a.8.8 0 1 0 1.6 0a.8.8 0 1 0-1.6 0',
    person: 'M12 4a4 4 0 1 1-.01 0ZM4 20.5c.5-4 3.8-6.5 8-6.5s7.5 2.5 8 6.5',
  };
  const FILLED: readonly string[] = ['skip', 'star', 'more'];
  export type IconName = keyof typeof symbols;
</script>
<script lang="ts">
  let { name, reverse = false, size = 18 }: { name: IconName; reverse?: boolean; size?: number } = $props();
</script>
<svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} fill={FILLED.includes(name) ? 'currentColor' : 'none'}
  stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
  <path transform={reverse ? 'translate(24 0) scale(-1 1)' : undefined} d={symbols[name]} />
</svg>
<style>
  svg { flex: none; display: block; }
</style>
