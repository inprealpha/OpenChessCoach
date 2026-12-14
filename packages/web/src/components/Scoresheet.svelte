<script lang="ts">
  const rings = [44, 55, 66, 77, 88];
</script>

<!-- A blank scoresheet, for the empty Moves tab. -->
<svg viewBox="0 0 148 112" width="148" height="112" fill="none" aria-hidden="true">
  <ellipse fill="var(--soft)" cx="74" cy="95" rx="65" ry="10" />
  <g transform="rotate(-7 70 49)" stroke="#134a3d" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">
    <rect x="34" y="11" width="68" height="87" rx="5" fill="#28705c" />
    <path fill="#f7e4b5" d="M39 11h54a5 5 0 0 1 5 5v73a5 5 0 0 1-5 5H39a5 5 0 0 1-5-5V16a5 5 0 0 1 5-5Z" />
    <rect x="34" y="10" width="64" height="80" rx="5" fill="#fff9e9" />
    {#each rings as x (x)}
      <path d={`M${x} 6v10`} stroke-width="4"/><path d={`M${x - 0.5} 7v7`} stroke="#e4b873" stroke-width="1.5" />
    {/each}
    <path d="M43 42h45m-45 9h45m-45 9h45m-45 9h45m-45 9h45M66 42v36" stroke="#8dab9e" stroke-width="1.3" />
    <path d="M43 25h27m-27 6h14" />
    <path d="M78 35q3-2 3-5h-.7v-1h1a3 3 0 1 1 3.5 0h1v1h-.7q0 3 3 5Z" fill="#14483b" stroke-width="1.3" />
  </g>
  <g transform="rotate(31 106 67)" stroke="#134a3d" stroke-width="2" stroke-linejoin="round">
    <path d="M100 19a5.5 5.5 0 0 1 11 0v63l-5.5 12L100 82Z" fill="#ffe5b8" />
    <path d="M100 82V25h11v57" fill="#e3b15e" />
    <path d="M104 81V27" stroke="#fff0c7" />
    <path d="M100 21h11v5h-11zM100 82h11m-8 6h5l-2.5 6Z" fill="#17634e" />
  </g>
</svg>
