<script module lang="ts">
  const symbols = {
    left: 'M15 5l-7 7 7 7',
    right: 'M9 5l7 7-7 7',
    close: 'M5 5l14 14M19 5L5 19',
    down: 'M5 9l7 7 7-7',
    arrow: 'M3 12h18M14 5l7 7-7 7',
    clock: 'M12 3a9 9 0 1 1-.1 0ZM12 7v5l3 2',
    board: 'M3.5 3.5h17v17h-17zM3.5 9h17m-17 6h17M9 3.5v17m6-17v17',
    sliders: 'M3 6h9m4 0h5M3 12h4m4 0h10M3 18h11m4 0h3M12 4h4v4h-4ZM7 10h4v4H7ZM14 16h4v4h-4Z',
    flip: 'M2 7h19m-14-5L2 7l5 5M22 17H3m14-5l5 5-5 5',
    target: 'M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M12 8a4 4 0 1 1-.01 0Z',
    book: 'M12 6C8 4 6 4 2 4v14c4 0 7 0 10 2 3-2 6-2 10-2V4c-4 0-6 0-10 2Zm0 0v14',
    retry: 'M4 4v6h6M5 9a8 8 0 1 1 .25 7',
    ask: 'M21 11a9 9 0 0 1-12.4 8.3L3 21l1.8-5A9 9 0 1 1 21 11Z M9.6 8.2a2.4 2.4 0 1 1 4.8.1c0 1.9-2.4 1.8-2.4 4.1m0 2.7v.1',
    skip: 'M5 6v12l9.7-6ZM19 5v14',
    play: 'M6 5v14l12-7Z',
    pause: 'M7 5h3v14H7ZM14 5h3v14h-3Z',
    dots: 'M4 12h.1M12 12h.1M20 12h.1',
  };
</script>
<script lang="ts">
  let { name, reverse = false, size = 18 }: { name: keyof typeof symbols; reverse?: boolean; size?: number } = $props();
</script>
<svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} fill={['play', 'skip', 'pause'].includes(name) ? 'currentColor' : 'none'}
  stroke="currentColor" stroke-width={name === 'dots' ? 3.5 : 1.8} stroke-linecap="round" stroke-linejoin="round">
  <path transform={reverse ? 'translate(24 0) scale(-1 1)' : undefined} d={symbols[name]} />
</svg>
<style>
  svg { flex: none; display: block; }
</style>
