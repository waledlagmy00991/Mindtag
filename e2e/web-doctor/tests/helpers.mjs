import assert from 'node:assert/strict';
import { makeAuthPayload } from '../lib/mocks.mjs';

export const ALL_18_APP_ROUTES = [
  '/#/login',
  '/#/app/dashboard',
  '/#/app/session/sess-live-1',
  '/#/app/courses/course-1/manage',
  '/#/app/announcements',
  '/#/app/archive',
  '/#/app/archive/course-1',
  '/#/app/assistant',
  '/#/app/settings',
  '/#/app/stats',
  '/#/app/users',
  '/#/app/courses',
  '/#/app/academic',
  '/#/app/security',
  '/#/app/security/alerts',
  '/#/app/security/devices',
  '/#/app/security/device-changes',
  '/#/app/backups',
];

export async function openAppRoute(
  ctx,
  hashPath,
  {
    role = 'Doctor',
    userOverrides = {},
    authenticated = true,
    theme = 'dark',
    lang = 'en',
    width = 1280,
    height = 800,
    waitMs = 350,
  } = {}
) {
  const { cdp, mocks, baseUrl } = ctx;
  cdp.clearDiagnostics();
  await cdp.setViewport(width, height);
  const auth = authenticated ? makeAuthPayload(role, userOverrides) : null;
  if (auth) {
    mocks.state.currentUser = { ...auth.state.user };
  }
  await cdp.seedStorage({ auth, theme, lang });
  await cdp.navigateHash(baseUrl, hashPath, { waitMs });
}

export async function findAndClickMobileDrawerToggle(cdp) {
  const clicked = await cdp.evalInPage(() => {
    const aside = document.querySelector('aside');
    const btns = Array.from(document.querySelectorAll('header button, [data-testid*="menu"], button[aria-label]')).filter(
      (b) => {
        if (aside && aside.contains(b)) return false;
        const r = b.getBoundingClientRect();
        const cs = getComputedStyle(b);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0 && r.top < 100;
      }
    );
    // Prefer button with menu/nav/drawer aria-label/title, else first topbar button on start edge
    const preferred =
      btns.find((b) => /menu|nav|drawer|sidebar|القائمة/i.test(`${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''}`)) ||
      btns[0];
    if (!preferred) return false;
    preferred.click();
    return true;
  });
  assert.equal(clicked, true, 'Could not find visible mobile navigation drawer toggle button');
  await new Promise((r) => setTimeout(r, 200));
}

export async function assertDrawerLinksVisible(cdp, expectedVisible = true) {
  const res = await cdp.evalInPage(() => {
    const iw = window.innerWidth;
    const aside = document.querySelector('aside');
    const drawerNavLinks = Array.from(document.querySelectorAll('a[href*="#/app/"]')).filter((a) => {
      const r = a.getBoundingClientRect();
      const cs = getComputedStyle(a);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 20 && r.height > 15 && r.right > 0 && r.left < iw;
    });
    return {
      count: drawerNavLinks.length,
      asideRect: aside ? aside.getBoundingClientRect().toJSON() : null,
    };
  });

  if (expectedVisible) {
    assert.ok(res.count >= 4, `Expected >= 4 visible navigation links when mobile drawer is open, got ${res.count}`);
  } else {
    assert.ok(
      res.count <= 2,
      `Expected mobile drawer nav links to be hidden/closed, but ${res.count} links remain visible in viewport`
    );
  }
}

export async function takeKeyScreenshot(ctx, name) {
  if (!ctx.screenshotsDir) return;
  const safe = name.replace(/[^a-zA-Z0-9_-]+/g, '_');
  await ctx.cdp.captureScreenshot(`${ctx.screenshotsDir}/${safe}.png`);
}
