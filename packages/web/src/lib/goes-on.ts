/** Marks a panel whose words go on under the bar at its foot, which fades them (app.css). A line only cut in two looked like a fault. */
export function watchWhatGoesOn(): void {
  let asked = false;
  const look = () => {
    asked = false;
    for (const panel of document.querySelectorAll<HTMLElement>('.board-screen .panel-body, .ask-panel .log')) {
      panel.toggleAttribute('data-goes-on', panel.scrollHeight - panel.clientHeight - panel.scrollTop > 4);
    }
  };
  const soon = () => {
    if (!asked) requestAnimationFrame(look);
    asked = true;
  };
  new MutationObserver(soon).observe(document.body, { subtree: true, childList: true, characterData: true, attributeFilter: ['hidden', 'open'] });
  addEventListener('scroll', soon, { capture: true, passive: true });
  addEventListener('resize', soon);
}
