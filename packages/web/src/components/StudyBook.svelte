<script lang="ts">
  const lines = [39, 47, 55, 63, 71];
</script>

<!-- The open companion to the knight on the main menu. -->
<svg viewBox="0 0 198 142" width="198" height="142" fill="none" aria-hidden="true">
  <ellipse fill="#0c362f" cx="100" cy="119" rx="91" ry="12" />
  <g stroke="#172f29" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" transform="rotate(-8 100 72)">
    <path d="M15 114V32c23-4 54-16 84 4 27-19 54-11 84-4v82c-35-7-58-11-78 1q-6 7-12 0c-18-11-41-8-78-1Z" fill="#ce8538"/>
    <path d="M20 107V25c34-5 54-6 79 8 25-14 46-13 79-8v82c-31-6-55-7-79 6-23-13-46-12-79-6Z" fill="#edbe79"/>
    <path d="M23 101V19c23-7 58-6 76 11v81c-17-15-47-19-76-10Z" fill="#f5dfb3"/>
    <path d="M175 101V19c-23-7-58-6-76 11v81c17-15 47-19 76-10Z" fill="#fff1d4"/>
    <path d="M30 93V23m138 70V23M94 29v71m10-71v71" stroke="#cdad74" stroke-width="1.5" />
    <path d="M40 30q20-4 39 2" stroke="#17634e" stroke-width="3"/>
    {#each lines as y (y)}
      <path d={`M40 ${y} q20 -4 43 2`} stroke="#698776" stroke-width="1.8"/>
    {/each}
    <path d="M40 79q15-3 28 0" stroke="#698776" stroke-width="1.8"/>
    <g stroke-width="1.4">
      <path fill="#17634e" d="m123 70 2-5h3q5-6 5-14h-4v-3h3a9 9 0 1 1 9 0h3v3h-4q0 8 5 14h3l2 5z"/>
      <path d="M124 64h25m-20-14h15" stroke="#fff1d4" />
      <path d="M117 78q21-7 40-3m-40 10q18-5 33-4" stroke="#779284" stroke-width="2" />
    </g>
    <path d="M52 98q8 0 15 2v24l-7-7-8 6Z" fill="#cd7245" stroke-width="2"/>
  </g>
</svg>

<style>
  svg { display: block; width: 100%; height: auto; }
</style>
