import assert from 'node:assert/strict';

export const FORBIDDEN_LEGACY_RGBS = new Set([
  // Legacy Indigo / Cyan
  'rgb(79, 70, 229)',   // #4F46E5
  'rgb(67, 56, 202)',   // #4338CA
  'rgb(99, 102, 241)',  // #6366F1
  'rgb(129, 140, 248)', // #818CF8
  'rgb(14, 165, 233)',  // #0EA5E9
  'rgb(56, 189, 248)',  // #38BDF8
  // Legacy Slate / Navy surfaces & text
  'rgb(7, 11, 20)',     // #070B14
  'rgb(14, 21, 37)',    // #0E1525
  'rgb(22, 32, 51)',    // #162033
  'rgb(9, 14, 26)',     // #090E1A
  'rgb(27, 38, 59)',    // #1B263B
  'rgb(244, 247, 251)', // #F4F7FB
  'rgb(241, 245, 249)', // #F1F5F9
  'rgb(15, 23, 42)',    // #0F172A
  'rgb(100, 116, 139)', // #64748B
  'rgb(148, 163, 184)', // #94A3B8
  'rgb(226, 232, 240)', // #E2E8F0
  // Legacy Pastel Sticker Backgrounds (bg-*-100 / bg-emerald-50)
  'rgb(219, 234, 254)', // bg-blue-100
  'rgb(243, 232, 255)', // bg-purple-100
  'rgb(237, 233, 254)', // bg-violet-100
  'rgb(209, 250, 229)', // bg-emerald-100
  'rgb(254, 243, 199)', // bg-amber-100
  'rgb(254, 226, 226)', // bg-red-100
  'rgb(204, 251, 241)', // bg-teal-100
  'rgb(236, 253, 245)', // bg-emerald-50
  'rgb(243, 244, 246)', // bg-gray-100
]);

export function parseRgb(cssColor) {
  const m = String(cssColor || '').match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (!m) return null;
  return {
    r: Number(m[1]),
    g: Number(m[2]),
    b: Number(m[3]),
    a: m[4] !== undefined ? Number(m[4]) : 1,
  };
}

export function relativeLuminance({ r, g, b }) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(c1, c2) {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export async function assertZeroRuntimeErrors(cdp, { context = '' } = {}) {
  const prefix = context ? `[${context}] ` : '';
  assert.equal(
    cdp.pageErrors.length,
    0,
    `${prefix}Uncaught page errors detected: ${cdp.pageErrors.join(' | ')}`
  );
  assert.equal(
    cdp.consoleErrors.length,
    0,
    `${prefix}Console errors detected: ${cdp.consoleErrors.join(' | ')}`
  );
  assert.equal(
    cdp.httpErrors.length,
    0,
    `${prefix}Local HTTP >=400 errors detected: ${JSON.stringify(cdp.httpErrors)}`
  );
}

export async function assertZincPalette(cdp, mode = 'dark') {
  const expectedBg = mode === 'dark' ? 'rgb(9, 9, 11)' : 'rgb(250, 250, 250)';
  // Wait briefly if CSS 200ms theme transition on body is still settling
  await cdp
    .waitForCondition((targetBg) => getComputedStyle(document.body).backgroundColor === targetBg, expectedBg, 800, 50)
    .catch(() => {});

  const snapshot = await cdp.evalInPage(() => {
    const html = document.documentElement;
    const body = document.body;
    const main = document.querySelector('main');
    const bodyCs = getComputedStyle(body);
    const mainCs = main ? getComputedStyle(main) : null;

    const surfaceCandidates = Array.from(
      document.querySelectorAll('aside, form, article, section, [class*="bg-surface"], [class*="rounded-2xl"], [class*="rounded-xl"]')
    )
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 80 && r.height > 40 && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent';
      })
      .slice(0, 12)
      .map((el) => ({
        tag: el.tagName,
        bg: getComputedStyle(el).backgroundColor,
        borderColor: getComputedStyle(el).borderTopColor,
        borderWidth: getComputedStyle(el).borderTopWidth,
        radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0,
      }));

    return {
      hasDarkClass: html.classList.contains('dark'),
      bodyBg: bodyCs.backgroundColor,
      bodyBgImage: bodyCs.backgroundImage,
      bodyColor: bodyCs.color,
      mainBgImage: mainCs ? mainCs.backgroundImage : 'none',
      surfaces: surfaceCandidates,
    };
  });

  if (mode === 'dark') {
    assert.equal(snapshot.hasDarkClass, true, 'Expected <html> to have class "dark" in dark mode');
    assert.equal(snapshot.bodyBg, 'rgb(9, 9, 11)', `Dark mode body bg expected rgb(9, 9, 11) (#09090B), got ${snapshot.bodyBg}`);
    assert.equal(snapshot.bodyColor, 'rgb(250, 250, 250)', `Dark mode body text expected rgb(250, 250, 250) (#FAFAFA), got ${snapshot.bodyColor}`);
    assert.equal(snapshot.bodyBgImage, 'none', `Dark mode body backgroundImage must be 'none' (no indigo radial gradient), got ${snapshot.bodyBgImage}`);
    assert.equal(snapshot.mainBgImage, 'none', `Dark mode main backgroundImage must be 'none', got ${snapshot.mainBgImage}`);
    const hasZincSurface = snapshot.surfaces.some((s) => s.bg === 'rgb(18, 18, 21)' || s.bg === 'rgb(24, 24, 27)');
    assert.ok(hasZincSurface, `Expected at least one Zinc surface (#121215 rgb(18, 18, 21) or #18181B), found: ${JSON.stringify(snapshot.surfaces.map((s) => s.bg))}`);
  } else {
    assert.equal(snapshot.hasDarkClass, false, 'Expected <html> NOT to have class "dark" in light mode');
    assert.equal(snapshot.bodyBg, 'rgb(250, 250, 250)', `Light mode body bg expected rgb(250, 250, 250) (#FAFAFA), got ${snapshot.bodyBg}`);
    assert.equal(snapshot.bodyColor, 'rgb(9, 9, 11)', `Light mode body text expected rgb(9, 9, 11) (#09090B), got ${snapshot.bodyColor}`);
    assert.equal(snapshot.bodyBgImage, 'none', `Light mode body backgroundImage must be 'none', got ${snapshot.bodyBgImage}`);
    const hasLightSurface = snapshot.surfaces.some((s) => s.bg === 'rgb(255, 255, 255)');
    assert.ok(hasLightSurface, `Expected at least one Light surface rgb(255, 255, 255), found: ${JSON.stringify(snapshot.surfaces.map((s) => s.bg))}`);
  }

  return snapshot;
}

export async function assertPrimaryButtonContrast(cdp, mode = 'dark', selector = 'button[type="submit"], button.bg-primary, a.bg-primary') {
  const buttons = await cdp.evalInPage((sel) => {
    const candidates = Array.from(document.querySelectorAll(sel));
    return candidates
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden';
      })
      .map((el) => {
        const cs = getComputedStyle(el);
        return {
          text: (el.innerText || el.textContent || '').trim().slice(0, 40),
          bg: cs.backgroundColor,
          color: cs.color,
          className: typeof el.className === 'string' ? el.className : '',
        };
      });
  }, selector);

  assert.ok(buttons.length > 0, `No visible primary buttons found matching "${selector}"`);

  for (const btn of buttons) {
    const bgRgb = parseRgb(btn.bg);
    const fgRgb = parseRgb(btn.color);
    assert.ok(bgRgb && fgRgb, `Could not parse colors for button "${btn.text}": bg=${btn.bg}, fg=${btn.color}`);
    const ratio = contrastRatio(fgRgb, bgRgb);
    assert.ok(
      ratio >= 4.5,
      `WCAG AA contrast failure on primary button "${btn.text}" (${mode}): ${btn.color} on ${btn.bg} = ${ratio.toFixed(2)}:1 (< 4.5:1)`
    );

    if (mode === 'dark') {
      assert.equal(
        btn.bg,
        'rgb(244, 244, 245)',
        `Dark mode primary button "${btn.text}" bg expected rgb(244, 244, 245) (#F4F4F5), got ${btn.bg}`
      );
      assert.equal(
        btn.color,
        'rgb(9, 9, 11)',
        `Dark mode primary button "${btn.text}" text expected rgb(9, 9, 11) (#09090B), got ${btn.color}`
      );
    } else {
      assert.equal(
        btn.bg,
        'rgb(24, 24, 27)',
        `Light mode primary button "${btn.text}" bg expected rgb(24, 24, 27) (#18181B), got ${btn.bg}`
      );
      assert.equal(
        btn.color,
        'rgb(255, 255, 255)',
        `Light mode primary button "${btn.text}" text expected rgb(255, 255, 255) (#FFFFFF), got ${btn.color}`
      );
    }
  }

  return buttons;
}

export async function assertTypography(cdp, lang = 'en') {
  const info = await cdp.evalInPage(async () => {
    try {
      await document.fonts.ready;
    } catch {
      // ignore
    }
    const html = document.documentElement;
    const bodyCs = getComputedStyle(document.body);
    const loadedFonts = Array.from(document.fonts || []).map((f) => ({
      family: f.family,
      status: f.status,
    }));
    return {
      dir: html.dir,
      lang: html.lang,
      fontFamily: bodyCs.fontFamily,
      loadedFonts,
    };
  });

  const ff = info.fontFamily.toLowerCase();
  assert.ok(
    !ff.includes('plus jakarta sans'),
    `Legacy font "Plus Jakarta Sans" still active in body fontFamily: ${info.fontFamily}`
  );
  const hasPlusJakartaLoaded = info.loadedFonts.some((f) =>
    f.family.toLowerCase().includes('plus jakarta sans')
  );
  assert.equal(
    hasPlusJakartaLoaded,
    false,
    `Legacy font-face "Plus Jakarta Sans" should not be loaded: ${JSON.stringify(info.loadedFonts)}`
  );

  if (lang === 'ar') {
    assert.equal(info.dir, 'rtl', `Expected dir="rtl" for Arabic, got "${info.dir}"`);
    assert.ok(ff.includes('cairo'), `Expected Cairo font-family for Arabic RTL, got "${info.fontFamily}"`);
  } else {
    assert.equal(info.dir, 'ltr', `Expected dir="ltr" for English, got "${info.dir}"`);
    assert.ok(ff.includes('inter'), `Expected Inter font-family for English LTR, got "${info.fontFamily}"`);
  }

  return info;
}

export async function assertNoLegacyColors(cdp, { allowThirdPartyBrandLinks = true } = {}) {
  const violations = await cdp.evalInPage(
    ({ forbiddenList, allowBrand }) => {
      const forbidden = new Set(forbiddenList);
      const brandHosts = [
        'whatsapp.com', 'wa.me', 'youtube.com', 'youtu.be', 'docs.google.com',
        'drive.google.com', 'forms.gle', 't.me', 'telegram.', 'zoom.us',
        'meet.google.com', 'teams.microsoft.com', 'github.com', 'facebook.com', 'fb.com',
      ];
      const isRecognizedBrandAnchor = (el) => {
        const anchor = el.closest('a[target="_blank"]');
        if (!anchor) return false;
        const href = (anchor.getAttribute('href') || '').toLowerCase();
        return brandHosts.some((h) => href.includes(h)) || href.endsWith('.pdf');
      };

      const found = [];
      const els = document.querySelectorAll('body, main, aside, header, nav, div, section, article, span, p, a, button, input, select, textarea, th, td');
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        if (allowBrand && isRecognizedBrandAnchor(el)) continue;

        const checks = [
          ['backgroundColor', cs.backgroundColor],
          ['color', cs.color],
          ['borderTopColor', cs.borderTopColor],
        ];
        for (const [prop, val] of checks) {
          if (forbidden.has(val)) {
            found.push({
              tag: el.tagName,
              prop,
              val,
              text: (el.innerText || '').trim().slice(0, 30),
              className: typeof el.className === 'string' ? el.className.slice(0, 80) : '',
            });
          }
        }
        if (cs.backgroundImage && cs.backgroundImage.includes('radial-gradient')) {
          found.push({
            tag: el.tagName,
            prop: 'backgroundImage',
            val: cs.backgroundImage.slice(0, 80),
            text: '',
            className: '',
          });
        }
        if (found.length >= 15) break;
      }
      return found;
    },
    { forbiddenList: Array.from(FORBIDDEN_LEGACY_RGBS), allowBrand: allowThirdPartyBrandLinks }
  );

  assert.equal(
    violations.length,
    0,
    `Legacy non-Zinc colors/gradients detected: ${JSON.stringify(violations, null, 2)}`
  );
}

export async function assertSurfaceRadiiAndBadges(cdp) {
  const data = await cdp.evalInPage(() => {
    const cards = Array.from(document.querySelectorAll('form, article, section, [class*="rounded-2xl"], [class*="rounded-xl"]'))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 180 && r.height > 80 && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && parseFloat(cs.borderTopWidth) > 0;
      })
      .slice(0, 10)
      .map((el) => ({
        radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0,
        borderWidth: getComputedStyle(el).borderTopWidth,
      }));

    const badges = Array.from(document.querySelectorAll('span.rounded-full, div.rounded-full'))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 12 && r.height > 10 && r.height < 48 && cs.backgroundColor !== 'rgba(0, 0, 0, 0)';
      })
      .slice(0, 10)
      .map((el) => ({
        text: (el.innerText || '').trim().slice(0, 25),
        bg: getComputedStyle(el).backgroundColor,
        borderWidth: parseFloat(getComputedStyle(el).borderTopWidth) || 0,
        radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0,
      }));

    return { cards, badges };
  });

  assert.ok(data.cards.length > 0, 'Expected at least 1 bordered surface card/container');
  for (const c of data.cards) {
    assert.ok(c.radius >= 12, `Card borderRadius expected >= 12px, got ${c.radius}px`);
    assert.equal(c.borderWidth, '1px', `Card borderWidth expected 1px, got ${c.borderWidth}`);
  }
  return data;
}

export async function inspectMindtagLogo(cdp) {
  return cdp.evalInPage(() => {
    const imgs = Array.from(document.querySelectorAll('img[alt*="Mindtag" i]')).filter((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    });
    if (imgs.length === 0) {
      return { found: false, count: 0 };
    }
    const img = imgs[0];
    const r = img.getBoundingClientRect();
    const cs = getComputedStyle(img);

    // Find effective opaque parent background
    let parentBg = 'rgb(9, 9, 11)';
    let cur = img.parentElement;
    while (cur) {
      const bg = getComputedStyle(cur).backgroundColor;
      if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
        parentBg = bg;
        break;
      }
      cur = cur.parentElement;
    }

    let canvasCheck = { ok: false, reason: 'not-sampled' };
    try {
      if (img.complete && img.naturalWidth > 0) {
        const w = Math.min(img.naturalWidth, 128);
        const h = Math.min(img.naturalHeight, 128);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const corners = [
          ctx.getImageData(0, 0, 1, 1).data,
          ctx.getImageData(w - 1, 0, 1, 1).data,
          ctx.getImageData(0, h - 1, 1, 1).data,
          ctx.getImageData(w - 1, h - 1, 1, 1).data,
          ctx.getImageData(Math.floor(w / 2), Math.floor(h / 2), 1, 1).data,
        ];
        canvasCheck = {
          ok: true,
          corners: corners.map((d) => [d[0], d[1], d[2], d[3]]),
        };
      }
    } catch (err) {
      canvasCheck = { ok: false, reason: String(err) };
    }

    return {
      found: true,
      count: imgs.length,
      src: img.currentSrc || img.getAttribute('src') || '',
      complete: img.complete,
      naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
      rect: { width: r.width, height: r.height, left: r.left, right: r.right, top: r.top, bottom: r.bottom },
      imgBg: cs.backgroundColor,
      transform: cs.transform,
      parentBg,
      canvasCheck,
    };
  });
}

export async function assertMindtagLogo(cdp, mode = 'dark') {
  const res = await inspectMindtagLogo(cdp);
  assert.equal(res.found, true, `LOGO-1: Expected visible <img alt*="Mindtag"> in ${mode} mode, found 0`);
  assert.ok(res.rect.width >= 20 && res.rect.height >= 20, `LOGO-1: Logo rect too small: ${JSON.stringify(res.rect)}`);
  assert.equal(res.complete, true, 'LOGO-2: Logo img.complete must be true');
  assert.ok(res.naturalWidth > 0 && res.naturalHeight > 0, `LOGO-2: Broken logo naturalWidth=${res.naturalWidth}, naturalHeight=${res.naturalHeight}`);
  assert.ok(
    res.imgBg === 'rgba(0, 0, 0, 0)' || res.imgBg === 'transparent',
    `LOGO-4: Logo <img> element itself should have transparent background, got ${res.imgBg}`
  );
  assert.ok(!res.transform.startsWith('matrix(-1'), `Logo must not be horizontally flipped in RTL: ${res.transform}`);

  // LOGO-4: check corner pixel transparency or luminance parity with parent surface
  if (res.canvasCheck?.ok && Array.isArray(res.canvasCheck.corners)) {
    const parentRgb = parseRgb(res.parentBg) || (mode === 'dark' ? { r: 18, g: 18, b: 21 } : { r: 255, g: 255, b: 255 });
    const parentLum = relativeLuminance(parentRgb);
    const outerCorners = res.canvasCheck.corners.slice(0, 4);
    for (const [r, g, b, a] of outerCorners) {
      if (a > 15) {
        const cornerLum = relativeLuminance({ r, g, b });
        assert.ok(
          Math.abs(cornerLum - parentLum) < 0.08,
          `LOGO-4: Opaque mismatched logo corner pixel rgba(${r},${g},${b},${a}) against parent ${res.parentBg} in ${mode} mode`
        );
      }
    }
  }

  return res;
}

export async function assertFavicon(cdp, baseUrl) {
  const linkInfo = await cdp.evalInPage(() => {
    const el = document.querySelector('link[rel*="icon"]');
    return el ? { href: el.getAttribute('href'), resolved: el.href } : null;
  });
  assert.ok(linkInfo && linkInfo.resolved, 'FAV-1: Expected <link rel*="icon"> in document head');

  const fetchUrl = linkInfo.resolved.startsWith('http') ? linkInfo.resolved : `${baseUrl}/${linkInfo.href.replace(/^\//, '')}`;
  const resp = await fetch(fetchUrl);
  assert.equal(resp.status, 200, `FAV-1: Expected favicon HTTP 200 at ${fetchUrl}, got ${resp.status}`);
  const ct = resp.headers.get('content-type') || '';
  assert.ok(ct.includes('svg') || ct.includes('image/'), `FAV-1: Unexpected favicon content-type: ${ct}`);
  const text = await resp.text();
  assert.ok(text.includes('<svg'), 'FAV-1: Expected valid <svg> markup in favicon');
  for (const legacyHex of ['#863bff', '#7e14ff', '#47bfff']) {
    assert.ok(
      !text.toLowerCase().includes(legacyHex),
      `FAV-1: Favicon still contains legacy purple/cyan color ${legacyHex}`
    );
  }
}

export async function assertResponsiveLayout(
  cdp,
  { width, height, dir = 'ltr', expectShell = true, checkQr = false, checkArchiveMatrix = false } = {}
) {
  const metrics = await cdp.evalInPage(
    ({ doQr, doArchive }) => {
      const iw = window.innerWidth;
      const ih = window.innerHeight;
      const docSw = document.documentElement.scrollWidth;
      const bodySw = document.body.scrollWidth;
      const aside = document.querySelector('aside');
      const main = document.querySelector('main');

      const asideRect = aside ? aside.getBoundingClientRect() : null;
      const asideCs = aside ? getComputedStyle(aside) : null;
      const mainRect = main ? main.getBoundingClientRect() : null;

      // Mobile drawer toggle candidate: visible button inside header or topbar on <1024
      const topbarButtons = Array.from(document.querySelectorAll('header button, [data-testid*="menu"], button[aria-label]'))
        .filter((b) => {
          if (aside && aside.contains(b)) return false;
          const r = b.getBoundingClientRect();
          const cs = getComputedStyle(b);
          return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0 && r.top < 100;
        })
        .map((b) => ({
          ariaLabel: b.getAttribute('aria-label') || '',
          title: b.getAttribute('title') || '',
          rect: b.getBoundingClientRect().toJSON(),
        }));

      // Clipped interactive controls outside scroll containers
      const clippedControls = [];
      const controls = document.querySelectorAll('button, a, input, select, textarea');
      for (const el of controls) {
        if (aside && aside.contains(el) && asideRect && (asideRect.right <= 0 || asideRect.left >= iw || asideCs?.display === 'none')) {
          continue;
        }
        const inScrollTableOrStrip = Boolean(el.closest('.overflow-x-auto, [data-scroll-container], table'));
        if (inScrollTableOrStrip) continue;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || r.width === 0 || r.height === 0) continue;
        if (r.left < -2 || r.right > iw + 2) {
          clippedControls.push({
            tag: el.tagName,
            text: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 30),
            left: Math.round(r.left),
            right: Math.round(r.right),
            iw,
          });
          if (clippedControls.length >= 10) break;
        }
      }

      // Check FAB occlusion on bottom buttons after scrolling to bottom
      const fab = Array.from(document.querySelectorAll('button')).find((b) => {
        const cs = getComputedStyle(b);
        return cs.position === 'fixed' && b.getBoundingClientRect().bottom > ih - 120;
      });
      let fabOcclusion = null;
      if (fab) {
        const scroller = main || document.documentElement;
        scroller.scrollTop = scroller.scrollHeight;
        const fabRect = fab.getBoundingClientRect();
        const actionBtns = Array.from(document.querySelectorAll('main button, main a'))
          .filter((b) => b !== fab && !b.contains(fab))
          .filter((b) => {
            const r = b.getBoundingClientRect();
            return r.width > 40 && r.height > 20 && r.top >= 0 && r.bottom <= ih;
          });
        for (const target of actionBtns) {
          const tr = target.getBoundingClientRect();
          const cx = Math.min(iw - 2, Math.max(2, tr.left + tr.width / 2));
          const cy = Math.min(ih - 2, Math.max(2, tr.top + tr.height / 2));
          const overlaps =
            cx >= fabRect.left && cx <= fabRect.right && cy >= fabRect.top && cy <= fabRect.bottom;
          if (overlaps) {
            const hit = document.elementFromPoint(cx, cy);
            if (hit && (hit === fab || fab.contains(hit))) {
              fabOcclusion = {
                targetText: (target.innerText || '').trim().slice(0, 40),
                fabRect: fabRect.toJSON(),
                targetRect: tr.toJSON(),
              };
              break;
            }
          }
        }
      }

      let qrCheck = null;
      if (doQr) {
        const svgs = Array.from(document.querySelectorAll('svg')).filter((s) => {
          const r = s.getBoundingClientRect();
          return r.width >= 100 && r.height >= 100;
        });
        if (svgs.length > 0) {
          const svg = svgs[0];
          const sr = svg.getBoundingClientRect();
          const card = svg.parentElement?.getBoundingClientRect() || sr;
          qrCheck = {
            svgWidth: sr.width,
            cardWidth: card.width,
            cardLeft: card.left,
            cardRight: card.right,
          };
        } else {
          qrCheck = { missing: true };
        }
      }

      let archiveCheck = null;
      if (doArchive) {
        const ths = Array.from(document.querySelectorAll('table thead th'));
        const stickyThs = ths.filter((th) => getComputedStyle(th).position === 'sticky');
        const stickyWidth = stickyThs.reduce((sum, th) => sum + th.getBoundingClientRect().width, 0);
        const badRtlLeft = stickyThs.some((th) => {
          const leftVal = getComputedStyle(th).left;
          return leftVal !== 'auto' && parseFloat(leftVal) >= 0;
        });
        const tableWrapper = document.querySelector('.overflow-x-auto');
        const wrapperRect = tableWrapper ? tableWrapper.getBoundingClientRect() : null;
        archiveCheck = {
          stickyCount: stickyThs.length,
          stickyWidth,
          badRtlLeft,
          wrapperWidth: wrapperRect ? wrapperRect.width : 0,
        };
      }

      return {
        iw,
        ih,
        docSw,
        bodySw,
        asideExists: Boolean(aside),
        asideDisplay: asideCs?.display || null,
        asideVisibility: asideCs?.visibility || null,
        asideRect: asideRect ? asideRect.toJSON() : null,
        mainRect: mainRect ? mainRect.toJSON() : null,
        topbarButtons,
        clippedControls,
        fabOcclusion,
        qrCheck,
        archiveCheck,
      };
    },
    { doQr: checkQr, doArchive: checkArchiveMatrix }
  );

  // RESP-1: Zero horizontal overflow
  assert.ok(
    metrics.docSw <= metrics.iw,
    `RESP-1: Horizontal overflow at ${width}x${height} (${dir}): documentElement.scrollWidth=${metrics.docSw} > innerWidth=${metrics.iw}`
  );
  assert.ok(
    metrics.bodySw <= metrics.iw,
    `RESP-1: Body horizontal overflow at ${width}x${height} (${dir}): body.scrollWidth=${metrics.bodySw} > innerWidth=${metrics.iw}`
  );

  if (expectShell) {
    if (width < 1024) {
      // RESP-2: Sidebar hidden/off-screen + mobile toggle visible
      const sidebarHiddenOrOffscreen =
        !metrics.asideExists ||
        metrics.asideDisplay === 'none' ||
        metrics.asideVisibility === 'hidden' ||
        (metrics.asideRect && (metrics.asideRect.width === 0 || metrics.asideRect.right <= 1 || metrics.asideRect.left >= metrics.iw - 1));
      assert.ok(
        sidebarHiddenOrOffscreen,
        `RESP-2: Sidebar must be hidden or off-screen at ${width}px (<1024px), got rect=${JSON.stringify(metrics.asideRect)}, display=${metrics.asideDisplay}`
      );
      assert.ok(
        metrics.topbarButtons.length > 0,
        `RESP-2: Expected accessible mobile topbar/drawer toggle button visible at ${width}px`
      );
      if (width === 375 && metrics.mainRect) {
        // RESP-4
        assert.ok(
          metrics.mainRect.width >= 320,
          `RESP-4: Main content width at 375px expected >= 320px, got ${metrics.mainRect.width}px`
        );
      }
    } else {
      // RESP-3: Persistent desktop sidebar
      assert.ok(
        metrics.asideExists && metrics.asideDisplay !== 'none' && metrics.asideRect && metrics.asideRect.width >= 220 && metrics.asideRect.width <= 300,
        `RESP-3: Expected visible desktop sidebar (220..300px) at ${width}px, got ${JSON.stringify(metrics.asideRect)}`
      );
    }
  }

  // RESP-5: No clipped interactive controls
  assert.equal(
    metrics.clippedControls.length,
    0,
    `RESP-5: Clipped interactive controls at ${width}x${height}: ${JSON.stringify(metrics.clippedControls)}`
  );

  // RESP-6: No FAB occlusion
  assert.equal(
    metrics.fabOcclusion,
    null,
    `RESP-6: Floating Copilot FAB occludes bottom button: ${JSON.stringify(metrics.fabOcclusion)}`
  );

  // RESP-7: QR fit on 375px
  if (checkQr && metrics.qrCheck) {
    assert.ok(!metrics.qrCheck.missing, 'RESP-7: Expected QR SVG >= 100px');
    assert.ok(
      metrics.qrCheck.cardWidth <= 350 && metrics.qrCheck.cardLeft >= 0 && metrics.qrCheck.cardRight <= width,
      `RESP-7: QR container overflows ${width}px viewport: ${JSON.stringify(metrics.qrCheck)}`
    );
  }

  // RESP-8: Archive matrix sticky columns
  if (checkArchiveMatrix && metrics.archiveCheck) {
    if (width <= 375) {
      assert.ok(
        metrics.archiveCheck.stickyWidth <= 220,
        `RESP-8: Sticky columns consume ${metrics.archiveCheck.stickyWidth}px (> 220px) on ${width}px mobile viewport, starving session columns`
      );
    }
    if (dir === 'rtl' && metrics.archiveCheck.stickyCount > 0) {
      assert.equal(
        metrics.archiveCheck.badRtlLeft,
        false,
        `RESP-8: Sticky archive columns in dir="rtl" pin to physical left instead of logical start`
      );
    }
  }

  return metrics;
}
