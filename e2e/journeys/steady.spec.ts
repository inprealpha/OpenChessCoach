// The app stands still while it is used: nothing blinks, jumps or shows for an instant between one
// state and the next (everyFrame).
import { expect, play, test } from '../fixtures/app.ts';
import { everyFrame } from '../fixtures/frames.ts';

test.describe('on a phone', { tag: '@browsers' }, () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  test.skip(({ browserName }) => browserName === 'firefox', 'Playwright’s Firefox can’t act as a phone');

  test('Safari adds nothing of its own to a tap', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/settings`);
    await expect(paired.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await paired.evaluate(() => {
      const hovers = (rules: CSSRuleList): string[] => [...rules].flatMap((rule) =>
        rule instanceof CSSMediaRule && rule.conditionText === '(hover: hover)' ? []
          : rule instanceof CSSStyleRule ? (rule.selectorText.includes(':hover') ? [rule.selectorText] : [])
            : 'cssRules' in rule ? hovers(rule.cssRules as CSSRuleList) : []);
      return {
        turnsGreyWhenTapped: [...document.querySelectorAll('button, a[href], summary, label')].map((el) => getComputedStyle(el).getPropertyValue('-webkit-tap-highlight-color')).filter((colour) => colour !== 'rgba(0, 0, 0, 0)'),
        zoomsOnTwoQuickTaps: getComputedStyle(document.documentElement).touchAction !== 'manipulation',
        staysHoveredAfterATap: [...document.styleSheets].flatMap((sheet) => hovers(sheet.cssRules)),
      };
    })).toEqual({ turnsGreyWhenTapped: [], zoomsOnTwoQuickTaps: false, staysHoveredAfterATap: [] });
  });

  test('the Winning Chances bar keeps its numbers while the Engine thinks', async ({ paired, app }) => {
    await paired.goto(`${app.url}/#/board`);
    const numbers = paired.getByTestId('bar-percent');
    await expect(numbers).toHaveText(['47%', '53%']);
    const seen = await everyFrame(paired, () => [...document.querySelectorAll('[data-testid="bar-percent"]')].length, async () => {
      await play(paired, 'e2e4');
      await play(paired, 'g7g5');
      await expect(numbers).not.toHaveText(['47%', '53%']);
    });
    expect(seen).toEqual([2]);
  });
});
