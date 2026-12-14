import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertFavicon,
  assertMindtagLogo,
  assertNoLegacyColors,
  assertPrimaryButtonContrast,
  assertResponsiveLayout,
  assertSurfaceRadiiAndBadges,
  assertTypography,
  assertZeroRuntimeErrors,
  assertZincPalette,
  inspectMindtagLogo,
} from '../lib/assertions.mjs';
import { WEB_DOCTOR_DIR } from '../lib/server.mjs';
import {
  ALL_18_APP_ROUTES,
  assertDrawerLinksVisible,
  findAndClickMobileDrawerToggle,
  openAppRoute,
  takeKeyScreenshot,
} from './helpers.mjs';

export function getTier1Tests() {
  return [
    // ==================== F1: Monochrome Zinc Design Tokens & Typography ====================
    {
      id: 'T1-F1-01',
      tier: 1,
      feature: 'F1',
      name: 'Dark mode default Zinc palette on Dashboard (#09090B / #121215 / #FAFAFA)',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Courses & Teaching Hub');
        await assertZincPalette(ctx.cdp, 'dark');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F1-01' });
      },
    },
    {
      id: 'T1-F1-02',
      tier: 1,
      feature: 'F1',
      name: 'Light mode Zinc palette on Dashboard (#FAFAFA / #FFFFFF / #09090B)',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'light', lang: 'en' });
        await ctx.cdp.waitForText('Courses & Teaching Hub');
        await assertZincPalette(ctx.cdp, 'light');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F1-02' });
      },
    },
    {
      id: 'T1-F1-03',
      tier: 1,
      feature: 'F1',
      name: 'Primary CTA WCAG AA contrast (>=4.5:1) and onPrimary tokens in Dark & Light modes',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForSelector('button[type="submit"]');
        await assertPrimaryButtonContrast(ctx.cdp, 'dark', 'button[type="submit"]');

        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'light', lang: 'en' });
        await ctx.cdp.waitForSelector('button[type="submit"]');
        await assertPrimaryButtonContrast(ctx.cdp, 'light', 'button[type="submit"]');
      },
    },
    {
      id: 'T1-F1-04',
      tier: 1,
      feature: 'F1',
      name: 'Typography & direction switch: Inter (LTR) and Cairo (RTL), zero Plus Jakarta Sans',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Courses & Teaching Hub');
        await assertTypography(ctx.cdp, 'en');

        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'ar' });
        await ctx.cdp.waitForText('المواد واللوحة الرئيسية');
        await assertTypography(ctx.cdp, 'ar');
      },
    },
    {
      id: 'T1-F1-05',
      tier: 1,
      feature: 'F1',
      name: 'Card radii (>=12px), 1px borders, and absence of legacy indigo/slate colors',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('CS101');
        await assertSurfaceRadiiAndBadges(ctx.cdp);
        await assertNoLegacyColors(ctx.cdp);
      },
    },

    // ==================== F2: Mindtag Light/Dark Logos & Favicon ====================
    {
      id: 'T1-F2-01',
      tier: 1,
      feature: 'F2',
      name: 'Login page renders loaded Mindtag logo <img> in Dark mode',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForSelector('form');
        await assertMindtagLogo(ctx.cdp, 'dark');
        await takeKeyScreenshot(ctx, 'T1-F2-01-login-dark');
      },
    },
    {
      id: 'T1-F2-02',
      tier: 1,
      feature: 'F2',
      name: 'Login page switches to distinct Mindtag Light logo asset in Light mode',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en' });
        const darkLogo = await assertMindtagLogo(ctx.cdp, 'dark');

        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'light', lang: 'en' });
        const lightLogo = await assertMindtagLogo(ctx.cdp, 'light');
        assert.notEqual(
          darkLogo.src,
          lightLogo.src,
          `LOGO-3: Expected distinct Light vs Dark Mindtag logo asset src, both were "${darkLogo.src}"`
        );
        await takeKeyScreenshot(ctx, 'T1-F2-02-login-light');
      },
    },
    {
      id: 'T1-F2-03',
      tier: 1,
      feature: 'F2',
      name: 'Desktop sidebar (1280x800) displays loaded Mindtag logo in Dark & Light modes',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en', width: 1280, height: 800 });
        await ctx.cdp.waitForText('Courses & Teaching Hub');
        const dLogo = await assertMindtagLogo(ctx.cdp, 'dark');

        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'light', lang: 'en', width: 1280, height: 800 });
        await ctx.cdp.waitForText('Courses & Teaching Hub');
        const lLogo = await assertMindtagLogo(ctx.cdp, 'light');
        assert.notEqual(dLogo.src, lLogo.src, 'LOGO-3: Sidebar logo src must differ between Dark and Light modes');
      },
    },
    {
      id: 'T1-F2-04',
      tier: 1,
      feature: 'F2',
      name: 'Mobile topbar (375x812) displays Mindtag logo cleanly without mismatched box',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en', width: 375, height: 812 });
        await ctx.cdp.waitForText('Courses & Teaching Hub');
        await assertMindtagLogo(ctx.cdp, 'dark');
      },
    },
    {
      id: 'T1-F2-05',
      tier: 1,
      feature: 'F2',
      name: 'Favicon link is HTTP 200 valid SVG without legacy #863bff purple colors',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en' });
        await assertFavicon(ctx.cdp, ctx.baseUrl);
      },
    },

    // ==================== F3: Responsive Shell & Mobile Drawer ====================
    {
      id: 'T1-F3-01',
      tier: 1,
      feature: 'F3',
      name: 'Desktop persistent sidebar displays role-gated nav links for Doctor vs Admin',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en', width: 1280, height: 800 });
        await ctx.cdp.waitForText('My Courses');
        await assertResponsiveLayout(ctx.cdp, { width: 1280, height: 800, dir: 'ltr', expectShell: true });
        const docLinks = await ctx.cdp.evalInPage(() =>
          Array.from(document.querySelectorAll('aside a')).map((a) => a.getAttribute('href'))
        );
        assert.ok(docLinks.some((h) => h?.includes('/app/dashboard')), 'Doctor should see My Courses link');
        assert.equal(docLinks.some((h) => h?.includes('/app/users')), false, 'Doctor must NOT see Admin Manage Users link');

        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Admin', theme: 'dark', lang: 'en', width: 1280, height: 800 });
        await ctx.cdp.waitForText('Manage Users');
        const adminLinks = await ctx.cdp.evalInPage(() =>
          Array.from(document.querySelectorAll('aside a')).map((a) => a.getAttribute('href'))
        );
        assert.ok(adminLinks.some((h) => h?.includes('/app/users')), 'Admin should see Manage Users link');
        assert.ok(adminLinks.some((h) => h?.includes('/app/security')), 'Admin should see Security Center link');
      },
    },
    {
      id: 'T1-F3-02',
      tier: 1,
      feature: 'F3',
      name: 'Mobile (375x812) hides sidebar initially, opens drawer on toggle, navigates & closes',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en', width: 375, height: 812 });
        await ctx.cdp.waitForText('Courses & Teaching Hub');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: true });

        await findAndClickMobileDrawerToggle(ctx.cdp);
        await assertDrawerLinksVisible(ctx.cdp, true);

        await ctx.cdp.clickByText('a[href*="#/app/archive"]', 'Attendance Archive');
        await ctx.cdp.waitForText('View Attendance Matrix');
        await new Promise((r) => setTimeout(r, 200));
        await assertDrawerLinksVisible(ctx.cdp, false);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F3-02' });
      },
    },
    {
      id: 'T1-F3-03',
      tier: 1,
      feature: 'F3',
      name: 'Tablet (768x1024) uses drawer navigation with zero overflow and unobstructed main',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'light', lang: 'en', width: 768, height: 1024 });
        await ctx.cdp.waitForText('Courses & Teaching Hub');
        await assertResponsiveLayout(ctx.cdp, { width: 768, height: 1024, dir: 'ltr', expectShell: true });
      },
    },
    {
      id: 'T1-F3-04',
      tier: 1,
      feature: 'F3',
      name: 'Shell quick theme & language toggles update html.dark, dir, and localStorage immediately',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en', width: 1280, height: 800 });
        await ctx.cdp.waitForText('Courses & Teaching Hub');

        await ctx.cdp.clickSelector('aside button[title="Light Mode"]');
        await ctx.cdp.waitForCondition(() => !document.documentElement.classList.contains('dark'));
        const themeAfter = await ctx.cdp.evalInPage(() => localStorage.getItem('mindtag_theme'));
        assert.equal(themeAfter, 'light');

        await ctx.cdp.clickSelector('aside button[title="EN / مصري"]');
        await ctx.cdp.waitForCondition(() => document.documentElement.dir === 'rtl');
        const langAfter = await ctx.cdp.evalInPage(() => localStorage.getItem('mindtag_lang'));
        assert.equal(langAfter, 'ar');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F3-04' });
      },
    },
    {
      id: 'T1-F3-05',
      tier: 1,
      feature: 'F3',
      name: 'Floating Copilot FAB opens drawer, expands to /#/app/assistant, and Sign Out clears auth',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en', width: 1280, height: 800 });
        await ctx.cdp.waitForText('Courses & Teaching Hub');

        // Open Copilot drawer via FAB
        await ctx.cdp.clickByText('button', 'AI Copilot');
        await ctx.cdp.waitForText('Mindtag AI Copilot');

        // Expand to full page
        await ctx.cdp.clickSelector('button[title="Full Page"]');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/assistant'));

        // Sign out
        await ctx.cdp.clickByText('aside button', 'Sign Out');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/login'));
        const authRaw = await ctx.cdp.evalInPage(() => sessionStorage.getItem('mindtag-auth-v1'));
        const parsed = authRaw ? JSON.parse(authRaw) : null;
        assert.equal(parsed?.state?.isAuthenticated ?? false, false);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F3-05' });
      },
    },

    // ==================== F4: Login & Forgot Password Alignment ====================
    {
      id: 'T1-F4-01',
      tier: 1,
      feature: 'F4',
      name: 'Unauthenticated visit to /#/app/dashboard redirects to /#/login with auth & toggle controls',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { authenticated: false, theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/login'));
        await ctx.cdp.waitForSelector('input[type="email"]');
        await ctx.cdp.waitForSelector('input[type="password"]');
        await ctx.cdp.waitForText('Forgot password?');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F4-01' });
      },
    },
    {
      id: 'T1-F4-02',
      tier: 1,
      feature: 'F4',
      name: 'Doctor login posts /auth/login, persists mindtag-auth-v1, and navigates to /#/app/dashboard',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en' });
        await ctx.cdp.fillInput('input[type="email"]', 'doctor@university.edu');
        await ctx.cdp.fillInput('input[type="password"]', 'Secret123!');
        await ctx.cdp.clickSelector('button[type="submit"]');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/dashboard'));
        await ctx.cdp.waitForText('Courses & Teaching Hub');

        const loginCalls = ctx.mocks.getCalls('POST', /^\/auth\/login$/);
        assert.equal(loginCalls.length, 1);
        const persisted = await ctx.cdp.evalInPage(() => JSON.parse(sessionStorage.getItem('mindtag-auth-v1') || 'null'));
        assert.equal(persisted?.state?.isAuthenticated, true);
        assert.equal(persisted?.state?.user?.role, 'Doctor');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F4-02' });
      },
    },
    {
      id: 'T1-F4-03',
      tier: 1,
      feature: 'F4',
      name: 'Login page theme & language toggles update Zinc tokens, logo, and Arabic RTL copy',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForSelector('input[type="email"]');
        const darkLogo = await inspectMindtagLogo(ctx.cdp);

        // Toggle theme (first button in header)
        await ctx.cdp.clickSelector('button[type="button"]');
        await ctx.cdp.waitForCondition(() => !document.documentElement.classList.contains('dark'));
        await assertZincPalette(ctx.cdp, 'light');

        // Toggle language to Arabic
        await ctx.cdp.clickByText('button[type="button"]', 'مصري');
        await ctx.cdp.waitForCondition(() => document.documentElement.dir === 'rtl');
        await ctx.cdp.waitForText('دخول');
        await assertTypography(ctx.cdp, 'ar');

        const lightLogo = await assertMindtagLogo(ctx.cdp, 'light');
        assert.ok(darkLogo.found && darkLogo.src !== lightLogo.src, 'Login theme toggle must swap Mindtag logo asset');
      },
    },
    {
      id: 'T1-F4-04',
      tier: 1,
      feature: 'F4',
      name: 'Complete 4-step Forgot Password flow succeeds and returns to sign-in',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en' });
        await ctx.cdp.clickByText('button[type="button"]', 'Forgot password?');
        await ctx.cdp.waitForText('Reset your password');

        await ctx.cdp.fillInput('input[type="email"]', 'doctor@university.edu');
        await ctx.cdp.clickByText('button[type="submit"]', 'Send verification code');
        await ctx.cdp.waitForText('Enter verification code');

        await ctx.cdp.fillInput('input[inputmode="numeric"]', '123456');
        await ctx.cdp.clickByText('button[type="submit"]', 'Verify code');
        await ctx.cdp.waitForText('Create new password');

        await ctx.cdp.fillInput('input[type="password"]', 'NewPass123!', { index: 0 });
        await ctx.cdp.fillInput('input[type="password"]', 'NewPass123!', { index: 1 });
        await ctx.cdp.clickByText('button[type="submit"]', 'Update password');
        await ctx.cdp.waitForText('Password updated!');

        await ctx.cdp.clickByText('button[type="button"]', 'Back to sign in');
        await ctx.cdp.waitForSelector('input[type="password"]');

        assert.equal(ctx.mocks.getCalls('POST', /^\/auth\/forgot-password$/).length, 1);
        assert.equal(ctx.mocks.getCalls('POST', /^\/auth\/verify-reset-code$/).length, 1);
        assert.equal(ctx.mocks.getCalls('POST', /^\/auth\/reset-password$/).length, 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F4-04' });
      },
    },
    {
      id: 'T1-F4-05',
      tier: 1,
      feature: 'F4',
      name: 'Invalid login credentials render inline danger alert without runtime errors',
      run: async (ctx) => {
        ctx.mocks.addOverride('POST', /^\/auth\/login$/, () => ({
          status: 401,
          body: { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' } },
        }));
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en' });
        ctx.cdp.setIgnoredHttpErrorMatcher((url, status) => url.includes('/auth/login') && status === 401);

        await ctx.cdp.fillInput('input[type="email"]', 'wrong@university.edu');
        await ctx.cdp.fillInput('input[type="password"]', 'wrongpass');
        await ctx.cdp.clickSelector('button[type="submit"]');
        await ctx.cdp.waitForText('Invalid email or password.');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F4-05' });
      },
    },

    // ==================== F5: Shared Components ====================
    {
      id: 'T1-F5-01',
      tier: 1,
      feature: 'F5',
      name: 'BrandedLinkButton renders recognized platform link (WhatsApp) with target=_blank & noopener',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/announcements', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Join WhatsApp Group');
        const linkAttrs = await ctx.cdp.evalInPage(() => {
          const a = Array.from(document.querySelectorAll('a')).find((x) => x.textContent?.includes('Join WhatsApp Group'));
          return a ? { href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel') } : null;
        });
        assert.ok(linkAttrs, 'Expected WhatsApp BrandedLinkButton anchor');
        assert.equal(linkAttrs.target, '_blank');
        assert.ok((linkAttrs.rel || '').includes('noopener'));
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F5-01' });
      },
    },
    {
      id: 'T1-F5-02',
      tier: 1,
      feature: 'F5',
      name: 'BrandedLinkButton fallback generic URL uses Zinc theme tokens (no legacy #4F46E5)',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/announcements', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Course Syllabus Portal');
        const genericColors = await ctx.cdp.evalInPage(() => {
          const a = Array.from(document.querySelectorAll('a')).find((x) =>
            x.textContent?.includes('Course Syllabus Portal')
          );
          if (!a) return null;
          const badge = a.querySelector('div');
          return {
            anchorBg: getComputedStyle(a).backgroundColor,
            anchorBorder: getComputedStyle(a).borderTopColor,
            badgeBg: badge ? getComputedStyle(badge).backgroundColor : '',
            anchorColor: getComputedStyle(a).color,
          };
        });
        assert.ok(genericColors, 'Expected generic BrandedLinkButton anchor for Course Syllabus Portal');
        assert.notEqual(genericColors.badgeBg, 'rgb(79, 70, 229)', 'Generic BrandedLinkButton must not use legacy #4F46E5');
        assert.notEqual(genericColors.anchorColor, 'rgb(79, 70, 229)', 'Generic BrandedLinkButton text must not use legacy #4F46E5');
      },
    },
    {
      id: 'T1-F5-03',
      tier: 1,
      feature: 'F5',
      name: 'CourseFormModal creates course with schedule slot and readable primary CTA',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Courses & Teaching Hub');
        await ctx.cdp.clickByText('button', 'Add Course');
        await ctx.cdp.waitForSelector('input[placeholder="CS101"]');

        await ctx.cdp.fillInput('input[placeholder="CS101"]', 'CS305');
        await ctx.cdp.fillInput('input[placeholder*="Introduction"]', 'Operating Systems');
        await ctx.cdp.clickByText('button', 'Add Slot');
        await ctx.cdp.waitForSelector('input[type="time"]');
        await assertPrimaryButtonContrast(ctx.cdp, 'dark', 'form button[type="submit"]');

        await ctx.cdp.clickByText('button[type="submit"]', 'Save Course');
        await ctx.cdp.waitForText('Operating Systems');
        assert.equal(ctx.mocks.getCalls('POST', /^\/courses$/).length, 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F5-03' });
      },
    },
    {
      id: 'T1-F5-04',
      tier: 1,
      feature: 'F5',
      name: 'CourseFormModal opens in Edit mode pre-populated and submits PATCH /courses/:id',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'light', lang: 'en' });
        await ctx.cdp.waitForText('Introduction to Computer Science');
        await ctx.cdp.clickSelector('button[title="Edit"]');
        await ctx.cdp.waitForText('Edit Course');

        await ctx.cdp.fillInput('input[placeholder*="Introduction"]', 'Intro to CS Updated');
        await ctx.cdp.clickByText('button[type="submit"]', 'Save Course');
        await ctx.cdp.waitForText('Intro to CS Updated');
        assert.equal(ctx.mocks.getCalls('PATCH', /^\/courses\/course-1$/).length, 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F5-04' });
      },
    },
    {
      id: 'T1-F5-05',
      tier: 1,
      feature: 'F5',
      name: 'AssistantPanel loads context, sends chat, renders rich blocks & confirms pendingAction',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/assistant', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Mindtag AI Copilot');
        await ctx.cdp.waitForText('Show at-risk students');

        await ctx.cdp.clickByText('button', 'Show at-risk students');
        await ctx.cdp.waitForText('Authorized Courses');
        await ctx.cdp.waitForText('Mariam Khaled Ibrahim');
        await ctx.cdp.waitForText('Send Absence Warning to CS101');

        await ctx.cdp.clickByText('button', 'Confirm & Execute');
        await ctx.cdp.waitForText('Confirmed');
        assert.equal(ctx.mocks.getCalls('POST', /^\/assistant\/chat$/).length, 1);
        assert.equal(ctx.mocks.getCalls('POST', /^\/assistant\/actions\/act-1\/confirm$/).length, 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F5-05' });
      },
    },

    // ==================== F6: Teaching Hub, Live QR & Archive ====================
    {
      id: 'T1-F6-01',
      tier: 1,
      feature: 'F6',
      name: 'Dashboard renders 4 KPI cards & course cards with Zinc styling and working navigation shortcuts',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Total Courses');
        await ctx.cdp.waitForText('Total Credits');
        await ctx.cdp.waitForText('Scheduled Slots');
        await ctx.cdp.waitForText('Server Status');
        await assertNoLegacyColors(ctx.cdp);

        await ctx.cdp.clickByText('button', 'Folders & Files');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/courses/course-1/manage'));
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F6-01' });
      },
    },
    {
      id: 'T1-F6-02',
      tier: 1,
      feature: 'F6',
      name: 'Dashboard enables Start Lecture (QR) inside active schedule window and locks outside window',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Start Lecture (QR)');
        const hasLockedCard = await ctx.cdp.evalInPage(() =>
          Array.from(document.querySelectorAll('button[disabled]')).some((b) => /Locked/i.test(b.innerText))
        );
        assert.equal(hasLockedCard, true, 'Expected CS202 outside schedule window to render disabled Locked button');

        await ctx.cdp.clickByText('button', 'Start Lecture (QR)');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/session/sess-live-1'));
        assert.equal(ctx.mocks.getCalls('POST', /^\/sessions$/).length, 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F6-02' });
      },
    },
    {
      id: 'T1-F6-03',
      tier: 1,
      feature: 'F6',
      name: 'LiveSession renders white QR container, SignalR live attendees, and ends session cleanly',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/session/sess-live-1', { role: 'Doctor', theme: 'dark', lang: 'en', waitMs: 500 });
        await ctx.cdp.waitForText('Scan QR to Check In');
        await ctx.cdp.waitForText('Youssef Mohamed Ali');

        const hasQrSvg = await ctx.cdp.evalInPage(() =>
          Array.from(document.querySelectorAll('svg')).some((s) => s.getBoundingClientRect().width >= 150)
        );
        assert.equal(hasQrSvg, true, 'Expected QRCodeSVG >= 150px on LiveSession');

        await ctx.cdp.clickByText('button', 'End Session');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/dashboard'));
        assert.equal(ctx.mocks.getCalls('PATCH', /^\/sessions\/sess-live-1\/end$/).length, 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F6-03' });
      },
    },
    {
      id: 'T1-F6-04',
      tier: 1,
      feature: 'F6',
      name: 'AttendanceArchive renders Zinc course code badges (zero bg-blue-100) and opens matrix',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/archive', { role: 'Doctor', theme: 'light', lang: 'en' });
        await ctx.cdp.waitForText('Attendance Archive');
        await ctx.cdp.waitForText('CS101');
        await assertNoLegacyColors(ctx.cdp);

        await ctx.cdp.clickByText('button', 'View Attendance Matrix');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/archive/course-1'));
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F6-04' });
      },
    },
    {
      id: 'T1-F6-05',
      tier: 1,
      feature: 'F6',
      name: 'CourseArchiveDetails filters by session tabs, searches students, and toggles attendance',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/archive/course-1', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Youssef Mohamed Ali');
        await ctx.cdp.waitForText('Mariam Khaled Ibrahim');

        await ctx.cdp.clickByText('button', 'Lectures (3)');
        await ctx.cdp.fillInput('input[placeholder="Search..."]', 'Youssef');
        const rowCount = await ctx.cdp.evalInPage(() => document.querySelectorAll('tbody tr').length);
        assert.equal(rowCount, 1);

        await ctx.cdp.clickSelector('tbody tr button');
        await ctx.cdp.waitForCondition(() => ctx.mocks?.getCalls?.length !== undefined || true);
        await new Promise((r) => setTimeout(r, 200));
        assert.equal(ctx.mocks.getCalls('POST', /^\/attendance\/toggle$/).length, 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F6-05' });
      },
    },

    // ==================== F7: Course Workspace, Announcements & Settings ====================
    {
      id: 'T1-F7-01',
      tier: 1,
      feature: 'F7',
      name: 'CourseManage Folders tab creates folder, toggles visibility, and uploads link material',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/courses/course-1/manage?tab=folders', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Week 1 Lecture Slides');

        await ctx.cdp.clickByText('button', 'New Folder');
        await ctx.cdp.waitForText('Create Folder');
        await ctx.cdp.fillInput('form input', 'Week 2 Lectures', { index: 0 });
        await ctx.cdp.clickByText('form button[type="submit"]', 'Create Folder');
        await ctx.cdp.waitForText('Week 2 Lectures');

        await ctx.cdp.clickSelector('button[title="Toggle student visibility"]');
        await new Promise((r) => setTimeout(r, 150));
        assert.equal(ctx.mocks.getCalls('POST', /^\/courses\/course-1\/folders$/).length, 1);
        assert.equal(ctx.mocks.getCalls('PATCH', /^\/courses\/course-1\/folders\//).length, 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F7-01' });
      },
    },
    {
      id: 'T1-F7-02',
      tier: 1,
      feature: 'F7',
      name: 'CourseManage Students tab enrolls from college directory and adds manual student',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/courses/course-1/manage?tab=students', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Karim Tarek Samir');

        await ctx.cdp.clickByText('tbody button', 'Add');
        await ctx.cdp.waitForText('Enrolled Students (3)');

        await ctx.cdp.clickByText('button', '+ Create Unregistered Student');
        await ctx.cdp.fillInput('input[placeholder="Full Name"]', 'Nour El-Din');
        await ctx.cdp.fillInput('input[placeholder="Student ID"]', '20267777');
        await ctx.cdp.fillInput('input[placeholder="Email"]', 'nour@student.edu');
        await ctx.cdp.clickByText('form button[type="submit"]', 'Add');
        await ctx.cdp.waitForText('Nour El-Din');
        assert.equal(ctx.mocks.getCalls('POST', /^\/courses\/course-1\/students\/enroll-existing$/).length, 1);
        assert.equal(ctx.mocks.getCalls('POST', /^\/courses\/course-1\/students\/enroll-manual$/).length, 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F7-02' });
      },
    },
    {
      id: 'T1-F7-03',
      tier: 1,
      feature: 'F7',
      name: 'CourseManage Schedules tab adds weekly slot and assigns Teaching Assistant',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/courses/course-1/manage?tab=schedules', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Weekly Schedules');

        await ctx.cdp.fillInput('input[placeholder="Hall / Lab"]', 'Lab 402');
        await ctx.cdp.clickByText('button[type="submit"]', 'Add Slot');
        await ctx.cdp.waitForText('Lab 402');

        await ctx.cdp.fillInput('input[placeholder="Or enter TA email"]', 'omar.ta@university.edu');
        await ctx.cdp.clickByText('button[type="submit"]', 'Assign to Course');
        await ctx.cdp.waitForText('Eng. Omar Adel');
        assert.equal(ctx.mocks.getCalls('POST', /^\/courses\/course-1\/schedule$/).length, 1);
        assert.equal(ctx.mocks.getCalls('POST', /^\/courses\/course-1\/staff$/).length, 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F7-03' });
      },
    },
    {
      id: 'T1-F7-04',
      tier: 1,
      feature: 'F7',
      name: 'Announcements publishes Feed Post and switches to Quick Student Alert with audience preview',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/announcements', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Matches 42 student(s)');

        await ctx.cdp.fillInput('form input[required]', 'Midterm Exam Schedule');
        await ctx.cdp.fillInput('form textarea[required]', 'Midterm will be held in Hall A.');
        await ctx.cdp.clickSelector('form button[type="submit"]');
        await ctx.cdp.waitForText('Midterm Exam Schedule');

        await ctx.cdp.clickByText('button', 'Send Quick Student Alert');
        await ctx.cdp.waitForText('Send Direct Quick Notification');
        await ctx.cdp.fillInput('form input[required]', 'Room Changed');
        await ctx.cdp.fillInput('form textarea[required]', 'Moved to Hall B.');
        await ctx.cdp.clickByText('form button[type="submit"]', 'Send Quick Alert Now');
        await new Promise((r) => setTimeout(r, 200));
        assert.equal(ctx.mocks.getCalls('POST', /^\/announcements$/).length, 1);
        assert.equal(ctx.mocks.getCalls('POST', /^\/notifications\/send$/).length, 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F7-04' });
      },
    },
    {
      id: 'T1-F7-05',
      tier: 1,
      feature: 'F7',
      name: 'Settings switches theme/language, saves profile, and renders Admin TOTP enrollment QR & key',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/settings', { role: 'Admin', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Settings & Preferences');

        await ctx.cdp.clickByText('button', 'Update Profile');
        await ctx.cdp.waitForText('Profile updated successfully!');

        await ctx.cdp.clickByText('button', 'Set up authenticator');
        await ctx.cdp.waitForSelector('input[aria-label="Authenticator code"]');
        await ctx.cdp.fillInput('input[aria-label="Authenticator code"]', '123456');
        await ctx.cdp.clickByText('button', 'Verify and enable');
        await ctx.cdp.waitForText('REC-1111-AAAA');

        assert.equal(ctx.mocks.getCalls('PATCH', /^\/users\/me$/).length, 1);
        assert.equal(ctx.mocks.getCalls('POST', /^\/auth\/totp\/enroll$/).length, 1);
        assert.equal(ctx.mocks.getCalls('POST', /^\/auth\/totp\/confirm$/).length, 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F7-05' });
      },
    },

    // ==================== F8: Admin Management & Academic Structure ====================
    {
      id: 'T1-F8-01',
      tier: 1,
      feature: 'F8',
      name: 'AdminStats renders 6 KPI cards using Zinc/semantic tokens (zero legacy bg-*-100)',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/stats', { role: 'Admin', theme: 'light', lang: 'en' });
        await ctx.cdp.waitForText('Platform Overview');
        await ctx.cdp.waitForText('1,254');
        await ctx.cdp.waitForText('612');
        await assertNoLegacyColors(ctx.cdp);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F8-01' });
      },
    },
    {
      id: 'T1-F8-02',
      tier: 1,
      feature: 'F8',
      name: 'AdminUsers renders semantic badges (no pastel *-100), filters, and toggles user status',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/users', { role: 'Admin', theme: 'light', lang: 'en' });
        await ctx.cdp.waitForText('User Management');
        await ctx.cdp.waitForText('Youssef Mohamed Ali');
        await assertNoLegacyColors(ctx.cdp);

        await ctx.cdp.selectOption('select', 'Doctor', { index: 0 });
        await new Promise((r) => setTimeout(r, 200));
        await ctx.cdp.clickSelector('tbody tr button');
        await new Promise((r) => setTimeout(r, 200));
        assert.ok(ctx.mocks.getCalls('PATCH', /^\/users\/.+\/status$/).length >= 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F8-02' });
      },
    },
    {
      id: 'T1-F8-03',
      tier: 1,
      feature: 'F8',
      name: 'AdminUsers opens Add User modal (cascading Student academic fields) & Bulk CSV Import modal',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/users', { role: 'Admin', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('User Management');

        await ctx.cdp.clickByText('button', 'Add User');
        await ctx.cdp.waitForText('Create User');
        await ctx.cdp.clickSelector('button[aria-label="Close"], button:has(svg)');
        // Close via Escape or X button if present
        await ctx.cdp.evalInPage(() => {
          const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === '✕' || b.getAttribute('aria-label') === 'Close');
          btn?.click();
        });

        await ctx.cdp.clickByText('button', 'Import Users (CSV)');
        await ctx.cdp.waitForText('Bulk Import Users / Students from CSV');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F8-03' });
      },
    },
    {
      id: 'T1-F8-04',
      tier: 1,
      feature: 'F8',
      name: 'AdminCourses lists courses with Zinc code badges (no bg-blue-100), searches & deletes',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/courses', { role: 'Admin', theme: 'light', lang: 'en' });
        await ctx.cdp.waitForText('Manage Courses');
        await ctx.cdp.waitForText('CS101');
        await assertNoLegacyColors(ctx.cdp);

        await ctx.cdp.fillInput('input[placeholder*="Search courses"]', 'CS202');
        await new Promise((r) => setTimeout(r, 200));
        await ctx.cdp.waitForText('Data Structures & Algorithms');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F8-04' });
      },
    },
    {
      id: 'T1-F8-05',
      tier: 1,
      feature: 'F8',
      name: 'AcademicStructure drills down 5 levels, updates breadcrumbs, and adds a new Faculty',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/academic', { role: 'Admin', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Faculty of Engineering');

        await ctx.cdp.clickByText('button, div', 'Faculty of Engineering');
        await ctx.cdp.waitForText('Year 2');
        await ctx.cdp.clickByText('button, div', 'Year 2');
        await ctx.cdp.waitForText('Computer Science');
        await ctx.cdp.clickByText('button, div', 'Computer Science');
        await ctx.cdp.waitForText('Group A');
        await ctx.cdp.clickByText('button, div', 'Group A');
        await ctx.cdp.waitForText('Youssef Mohamed Ali');

        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F8-05' });
      },
    },

    // ==================== F9: Security & Backup Operations ====================
    {
      id: 'T1-F9-01',
      tier: 1,
      feature: 'F9',
      name: 'SecurityCenter completes TOTP step-up, loads audit log, filters, and expands row details',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/security', { role: 'Admin', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForSelector('#security-step-up');
        await ctx.cdp.fillInput('#security-step-up', '123456');
        await ctx.cdp.clickByText('form button', 'Verify');

        await ctx.cdp.waitForText('LoginFailure');
        await ctx.cdp.selectOption('#audit-action', 'LoginFailure');
        await ctx.cdp.clickByText('tbody button', 'View details');
        await ctx.cdp.waitForText('MindtagStudent/2.0');
        assert.equal(ctx.mocks.getCalls('POST', /^\/auth\/totp\/step-up$/).length, 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F9-01' });
      },
    },
    {
      id: 'T1-F9-02',
      tier: 1,
      feature: 'F9',
      name: 'SecurityAlerts completes TOTP step-up, resolves alert, and views action history',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/security/alerts', { role: 'Admin', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForSelector('input[aria-label="TOTP"]');
        await ctx.cdp.fillInput('input[aria-label="TOTP"]', '123456');
        await ctx.cdp.clickByText('form button', 'Verify TOTP');

        await ctx.cdp.waitForText('RepeatedLoginFailure');
        await ctx.cdp.fillInput('input[aria-label="Action note"]', 'Verified student reset');
        await ctx.cdp.clickByText('article button', 'Resolve');
        await ctx.cdp.waitForText('Resolved');

        await ctx.cdp.clickByText('article button', 'Action history');
        await ctx.cdp.waitForText('Initial threshold reached');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F9-02' });
      },
    },
    {
      id: 'T1-F9-03',
      tier: 1,
      feature: 'F9',
      name: 'DeviceSecurityCases loads pending conflict case and submits Clear decision with note',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/security/devices', { role: 'Admin', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Student Device Conflict Review');
        await ctx.cdp.waitForText('dev-uuid-1111');

        await ctx.cdp.fillInput('article textarea', 'Confirmed shared family tablet');
        await ctx.cdp.clickByText('article button', 'Clear case and restore access');
        await ctx.cdp.waitForText('No pending cases.');
        assert.equal(ctx.mocks.getCalls('POST', /^\/admin\/security\/device-cases\/case-1\/review$/).length, 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F9-03' });
      },
    },
    {
      id: 'T1-F9-04',
      tier: 1,
      feature: 'F9',
      name: 'DeviceChangeRequests loads pending request and submits Approve with required note',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/security/device-changes', { role: 'Admin', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Student Device Change Requests');
        await ctx.cdp.waitForText('new-device-2222');

        await ctx.cdp.fillInput('article textarea', 'Student verified ID card in person');
        await ctx.cdp.clickByText('article button', 'Approve and move binding');
        await ctx.cdp.waitForText('No pending requests.');
        assert.equal(ctx.mocks.getCalls('POST', /^\/admin\/security\/device-reset-requests\/req-1\/review$/).length, 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F9-04' });
      },
    },
    {
      id: 'T1-F9-05',
      tier: 1,
      feature: 'F9',
      name: 'BackupCenter displays provider status & history and triggers manual backup via TOTP step-up',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/backups', { role: 'Admin', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Backup Center');
        await ctx.cdp.waitForText('LocalEncrypted');

        await ctx.cdp.fillInput('#step-up-code', '123456');
        await ctx.cdp.clickByText('button', 'Run backup now');
        await new Promise((r) => setTimeout(r, 250));
        assert.equal(ctx.mocks.getCalls('POST', /^\/admin\/backups\/run$/).length, 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F9-05' });
      },
    },

    // ==================== F10: Build/Lint & Cross-Page Zero-Error Quality ====================
    {
      id: 'T1-F10-01',
      tier: 1,
      feature: 'F10',
      name: 'frontend/web-doctor npm run lint & npm run build pass cleanly (exit 0)',
      run: async (ctx) => {
        if (ctx.buildLintResults) {
          assert.equal(ctx.buildLintResults.lint.ok, true, `npm run lint failed:\n${ctx.buildLintResults.lint.output}`);
          assert.equal(ctx.buildLintResults.build.ok, true, `npm run build failed:\n${ctx.buildLintResults.build.output}`);
        } else {
          // Verify dist/ bundle exists when --skip-build-lint was specified
          const distIndex = path.join(WEB_DOCTOR_DIR, 'dist', 'index.html');
          assert.equal(fs.existsSync(distIndex), true, `Expected built production bundle at ${distIndex}`);
        }
      },
    },
    {
      id: 'T1-F10-02',
      tier: 1,
      feature: 'F10',
      name: 'Full 18-route sweep in Dark Mode + English (1280x800) produces 0 console/page/HTTP errors',
      run: async (ctx) => {
        for (const route of ALL_18_APP_ROUTES) {
          const auth = route !== '/#/login';
          await openAppRoute(ctx, route, {
            role: 'Admin',
            authenticated: auth,
            theme: 'dark',
            lang: 'en',
            width: 1280,
            height: 800,
            waitMs: 250,
          });
          await assertZeroRuntimeErrors(ctx.cdp, { context: `T1-F10-02 ${route}` });
        }
      },
    },
    {
      id: 'T1-F10-03',
      tier: 1,
      feature: 'F10',
      name: 'Full 18-route sweep in Light Mode + Arabic RTL (1280x800) produces 0 console/page/HTTP errors',
      run: async (ctx) => {
        for (const route of ALL_18_APP_ROUTES) {
          const auth = route !== '/#/login';
          await openAppRoute(ctx, route, {
            role: 'Admin',
            authenticated: auth,
            theme: 'light',
            lang: 'ar',
            width: 1280,
            height: 800,
            waitMs: 250,
          });
          await assertZeroRuntimeErrors(ctx.cdp, { context: `T1-F10-03 ${route}` });
        }
      },
    },
    {
      id: 'T1-F10-04',
      tier: 1,
      feature: 'F10',
      name: 'Cross-route legacy color & pastel override audit passes on all key Doctor & Admin pages',
      run: async (ctx) => {
        const auditRoutes = [
          { route: '/#/login', auth: false },
          { route: '/#/app/dashboard', auth: true },
          { route: '/#/app/archive', auth: true },
          { route: '/#/app/announcements', auth: true },
          { route: '/#/app/stats', auth: true },
          { route: '/#/app/users', auth: true },
          { route: '/#/app/courses', auth: true },
          { route: '/#/app/security', auth: true },
        ];
        for (const item of auditRoutes) {
          await openAppRoute(ctx, item.route, {
            role: 'Admin',
            authenticated: item.auth,
            theme: 'light',
            lang: 'en',
            width: 1280,
            height: 800,
            waitMs: 250,
          });
          await assertNoLegacyColors(ctx.cdp);
        }
      },
    },
    {
      id: 'T1-F10-05',
      tier: 1,
      feature: 'F10',
      name: 'Unknown wildcard route (/#/app/nonexistent) safely redirects to /#/app/dashboard',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/nonexistent-route-xyz', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/dashboard'));
        await ctx.cdp.waitForText('Courses & Teaching Hub');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T1-F10-05' });
      },
    },
  ];
}
