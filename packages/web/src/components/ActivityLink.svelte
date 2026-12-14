<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import StudyIcon from './StudyIcon.svelte';

  let { href, title, icon, text }: {
    href: string;
    title: string;
    icon: ComponentProps<typeof StudyIcon>['name'];
    text: string;
  } = $props();
</script>

<a {href}>
  <StudyIcon name={icon} size={22} />
  <div>
    <h2>{title}</h2>
    <span>{text}</span>
  </div>
  <StudyIcon name="right" size={19} />
</a>

<style>
  a {
    display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center;
    gap: 0.8rem; min-height: var(--entry-height, 4.125rem); width: 100%; padding-block: 0.45rem;
    color: var(--text); text-decoration: none; line-height: 1.27;
  }
  h2 { font-size: 1.125rem; font-weight: 710; margin: 0 0 0.1rem; letter-spacing: -0.03em; }
  span { color: var(--muted); display: block; font-size: 0.875rem; }
  a:hover h2 { color: var(--accent); text-decoration: underline; text-underline-offset: 0.18rem; }
  @media (min-width: 58em) {
    a { gap: 1.2rem; min-height: var(--entry-height, 5rem); }
    h2 { font-size: 1.3rem; }
    span { font-size: 1rem; }
  }
</style>
