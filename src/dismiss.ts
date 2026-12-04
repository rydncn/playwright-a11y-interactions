/**
 * Closing what sits over the page before it is checked: cookie notices, and
 * anything else the caller names. Opt-in, and everything closed is reported.
 */

export interface Dismissed {
  /** The notice that was found, or the selector the caller gave. */
  notice: string
  /** The label of the button that was clicked, or null when none was. */
  clicked: string | null
}

/**
 * Clicks the caller's selectors, then the refusing (or failing that, the
 * accepting or closing) button of each cookie notice in view. Returns what
 * it found, in order. Run again after the page settles to catch a second layer.
 */
export function dismissInPage(args: { extra: string[]; notices: boolean }): Dismissed[] {
  const all = (root: Document | ShadowRoot, selector: string): HTMLElement[] => {
    const out = Array.from(root.querySelectorAll<HTMLElement>(selector))
    for (const host of Array.from(root.querySelectorAll('*'))) {
      if (host.shadowRoot) out.push(...all(host.shadowRoot, selector))
    }
    return out
  }
  const seen = (el: HTMLElement): boolean => {
    const box = el.getBoundingClientRect()
    return (
      box.width > 0 &&
      box.height > 0 &&
      el.checkVisibility({ visibilityProperty: true, opacityProperty: true })
    )
  }
  const name = (el: HTMLElement): string =>
    (el.getAttribute('aria-label') ?? el.innerText).replace(/\s+/g, ' ').trim().slice(0, 60)
  const describe = (el: HTMLElement): string => {
    if (el.id) return `#${el.id}`
    const classes = Array.from(el.classList)
      .slice(0, 2)
      .map((c) => `.${c}`)
      .join('')
    return `${el.tagName.toLowerCase()}${classes}`
  }

  const done: Dismissed[] = []
  for (const selector of args.extra) {
    const target = all(document, selector).find(seen)
    if (target) {
      const label = name(target)
      target.click()
      done.push({ notice: selector, clicked: label })
    } else done.push({ notice: selector, clicked: null })
  }
  if (!args.notices) return done

  // Only wording that is about cookies: "consent" alone is also what a
  // dialog about terms of sale says. The ids and classes are those of the
  // common consent tools, whose own text may not say "cookie" at first.
  const ABOUT = /\b(cookies?|gdpr|tracking technologies)\b/i
  const TOOLS =
    '#onetrust-banner-sdk, #onetrust-consent-sdk, #CybotCookiebotDialog, #didomi-notice, ' +
    '#usercentrics-root, #truste-consent-track, .qc-cmp2-container, .cc-window, .cky-consent-container, ' +
    '[id*="cookie" i], [class*="cookie" i]'
  // In order of preference: refuse, then accept, then just close.
  const CHOICES = [
    /\b(reject|decline|deny|refuse|necessary|essential|no,? thanks)\b/i,
    /\b(accept|agree|allow|ok(ay)?|got it|understood|continue|i understand)\b/i,
    /\b(close|dismiss)\b|^[×✕x]$/i,
  ]
  const AVOID = /\b(settings|preferences|manage|customi[sz]e|options|policy|more|learn)\b/i
  // A button that does something else as well is never pressed, whatever
  // the notice around it says.
  const ACTS =
    /\b(order|pay|buy|purchas|checkout|subscri|sign|regist|submit|send|delet|remov|book|donat|download|install|upgrad|join|charg)/i
  // A notice that is also about money or an order is not only a cookie
  // notice, whatever else it mentions.
  const MORE =
    /\b(terms of sale|your card|charged?|payments?|your order|place (an |your |this )?order|checkout|basket|subscription)\b/i
  // A link is pressed only when it goes nowhere: one that would leave the
  // page is not a way to close a notice.
  const stays = (b: HTMLElement): boolean => {
    if (!(b instanceof HTMLAnchorElement)) return true
    const href = b.getAttribute('href') ?? ''
    return href === '' || href.startsWith('#') || href.startsWith('javascript:')
  }

  const notices: HTMLElement[] = []
  // Found and left alone, but still listed: it is over the page all the same.
  const left = new Set<HTMLElement>()
  for (const el of all(document, '*')) {
    const s = getComputedStyle(el)
    const over =
      s.position === 'fixed' ||
      s.position === 'sticky' ||
      el.matches('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]')
    if (!over || !seen(el)) continue
    if (notices.some((n) => n.contains(el))) continue
    const text = el.innerText.slice(0, 4000)
    if (!ABOUT.test(text) && !el.matches(TOOLS)) continue
    const more = MORE.test(text)
    // Something to fill in (a sign-in, a checkout) is not a notice.
    if (
      el.querySelector(
        'input:not([type="checkbox"], [type="radio"], [type="hidden"], [type="button"], [type="submit"]), textarea, select',
      )
    )
      continue
    // The page's own header or footer may mention cookies; a notice is small.
    const box = el.getBoundingClientRect()
    if (el.matches('header, footer, nav, main, body, html')) continue
    if (box.width * box.height > 0.9 * innerWidth * innerHeight && text.length > 3000) continue
    notices.push(el)
    if (more) left.add(el)
  }
  for (const notice of notices) {
    const buttons = Array.from(
      notice.querySelectorAll<HTMLElement>(
        'button, [role="button"], a[href], input[type="button"], input[type="submit"]',
      ),
    ).filter(seen)
    for (const host of Array.from(notice.querySelectorAll('*'))) {
      if (host.shadowRoot)
        buttons.push(...all(host.shadowRoot, 'button, [role="button"], a[href]').filter(seen))
    }
    const safe = left.has(notice) ? [] : buttons.filter(stays)
    let pick: HTMLElement | undefined
    for (const choice of CHOICES) {
      pick = safe.find((b) => {
        const label = name(b) || (b instanceof HTMLInputElement ? b.value : '')
        return choice.test(label) && !AVOID.test(label) && !ACTS.test(label)
      })
      if (pick) break
    }
    if (pick) {
      const label = name(pick) || (pick instanceof HTMLInputElement ? pick.value : '')
      pick.click()
      done.push({ notice: describe(notice), clicked: label })
    } else done.push({ notice: describe(notice), clicked: null })
  }
  return done
}
