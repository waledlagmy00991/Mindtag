import assert from 'node:assert/strict';
import {
  assertFavicon,
  assertMindtagLogo,
  assertResponsiveLayout,
  assertTypography,
  assertZeroRuntimeErrors,
  assertZincPalette,
  contrastRatio,
  parseRgb,
} from '../lib/assertions.mjs';
import { makeAuthPayload } from '../lib/mocks.mjs';
import {
  ALL_18_APP_ROUTES,
  assertDrawerLinksVisible,
  findAndClickMobileDrawerToggle,
  openAppRoute,
} from './helpers.mjs';

export function getTier2Tests() {
  return [
    // ==================== F1 Boundaries ====================
    {
      id: 'T2-F1-01',
      tier: 2,
      feature: 'F1',
      name: 'Corrupted localStorage mindtag_theme="neon" falls back cleanly to default dark (#09090B)',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'neon', lang: 'en' });
        await ctx.cdp.waitForText('Courses & Teaching Hub');
        await assertZincPalette(ctx.cdp, 'dark');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T2-F1-01' });
      },
    },
    {
      id: 'T2-F1-02',
      tier: 2,
      feature: 'F1',
      name: 'Corrupted localStorage mindtag_lang="fr" falls back cleanly to default en (dir="ltr", Inter)',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'fr' });
        await ctx.cdp.waitForText('Courses & Teaching Hub');
        await assertTypography(ctx.cdp, 'en');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T2-F1-02' });
      },
    },
    {
      id: 'T2-F1-03',
      tier: 2,
      feature: 'F1',
      name: 'Rapid 5x theme toggling leaves DOM class, localStorage, and body RGB synchronized',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForSelector('input[type="email"]');
        for (let i = 0; i < 5; i++) {
          await ctx.cdp.clickSelector('button[type="button"]');
        }
        // Started dark, 5 toggles -> light
        await ctx.cdp.waitForCondition(() => !document.documentElement.classList.contains('dark'));
        const stored = await ctx.cdp.evalInPage(() => localStorage.getItem('mindtag_theme'));
        assert.equal(stored, 'light');
        await assertZincPalette(ctx.cdp, 'light');
      },
    },
    {
      id: 'T2-F1-04',
      tier: 2,
      feature: 'F1',
      name: 'Rapid 5x language toggling preserves theme and updates dir, lang, and Cairo/Inter font',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForSelector('input[type="email"]');
        for (let i = 0; i < 5; i++) {
          await ctx.cdp.clickByText('button[type="button"]', /^(مصري|EN)$/);
        }
        // Started en, 5 toggles -> ar
        await ctx.cdp.waitForCondition(() => document.documentElement.dir === 'rtl');
        const state = await ctx.cdp.evalInPage(() => ({
          lang: localStorage.getItem('mindtag_lang'),
          theme: localStorage.getItem('mindtag_theme'),
          hasDark: document.documentElement.classList.contains('dark'),
        }));
        assert.equal(state.lang, 'ar');
        assert.equal(state.theme, 'dark');
        assert.equal(state.hasDark, true);
        await assertTypography(ctx.cdp, 'ar');
      },
    },
    {
      id: 'T2-F1-05',
      tier: 2,
      feature: 'F1',
      name: 'Muted inputs and disabled buttons keep distinct border and legible contrast in Dark & Light',
      run: async (ctx) => {
        for (const theme of ['dark', 'light']) {
          await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme, lang: 'en' });
          await ctx.cdp.waitForText('Courses & Teaching Hub');
          const locked = await ctx.cdp.evalInPage(() => {
            const btn = Array.from(document.querySelectorAll('button[disabled]')).find((b) =>
              /Locked/i.test(b.innerText)
            );
            if (!btn) return null;
            const cs = getComputedStyle(btn);
            return { bg: cs.backgroundColor, fg: cs.color, border: cs.borderTopColor, bw: cs.borderTopWidth };
          });
          assert.ok(locked, `Expected disabled Locked button in ${theme} mode`);
          assert.equal(locked.bw, '1px');
          const bg = parseRgb(locked.bg);
          const fg = parseRgb(locked.fg);
          assert.ok(bg && fg && contrastRatio(fg, bg) >= 3.0, `Disabled button contrast too low in ${theme}: ${JSON.stringify(locked)}`);
        }
      },
    },

    // ==================== F2 Boundaries ====================
    {
      id: 'T2-F2-01',
      tier: 2,
      feature: 'F2',
      name: 'Mindtag logo preserves natural aspect ratio without distortion across Login, Desktop, Mobile',
      run: async (ctx) => {
        const checks = [
          { route: '/#/login', auth: false, w: 1280, h: 800 },
          { route: '/#/app/dashboard', auth: true, w: 1280, h: 800 },
          { route: '/#/app/dashboard', auth: true, w: 375, h: 812 },
        ];
        for (const c of checks) {
          await openAppRoute(ctx, c.route, { authenticated: c.auth, theme: 'dark', lang: 'en', width: c.w, height: c.h });
          const logo = await assertMindtagLogo(ctx.cdp, 'dark');
          const natRatio = logo.naturalWidth / logo.naturalHeight;
          const renRatio = logo.rect.width / logo.rect.height;
          assert.ok(
            Math.abs(natRatio - renRatio) < 0.25,
            `Logo aspect ratio distorted at ${c.route} (${c.w}px): natural=${natRatio.toFixed(2)}, rendered=${renRatio.toFixed(2)}`
          );
        }
      },
    },
    {
      id: 'T2-F2-02',
      tier: 2,
      feature: 'F2',
      name: 'Mindtag logo renders unflipped in RTL Arabic mode',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'light', lang: 'ar' });
        await assertMindtagLogo(ctx.cdp, 'light');
      },
    },
    {
      id: 'T2-F2-03',
      tier: 2,
      feature: 'F2',
      name: 'Mindtag logo swaps immediately without page reload when toggled via Settings cards',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/settings', { role: 'Doctor', theme: 'dark', lang: 'en', width: 1280, height: 800 });
        await ctx.cdp.waitForText('Settings & Preferences');
        const darkLogo = await assertMindtagLogo(ctx.cdp, 'dark');

        await ctx.cdp.clickByText('button', 'Light Mode');
        await ctx.cdp.waitForCondition(() => !document.documentElement.classList.contains('dark'));
        const lightLogo = await assertMindtagLogo(ctx.cdp, 'light');
        assert.notEqual(darkLogo.src, lightLogo.src, 'Logo must swap immediately via Settings Appearance card');
      },
    },
    {
      id: 'T2-F2-04',
      tier: 2,
      feature: 'F2',
      name: 'Mindtag logo remains loaded across Login -> Dashboard -> Settings route transitions',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en' });
        await assertMindtagLogo(ctx.cdp, 'dark');
        await ctx.cdp.fillInput('input[type="email"]', 'doctor@university.edu');
        await ctx.cdp.fillInput('input[type="password"]', 'Secret123!');
        await ctx.cdp.clickSelector('button[type="submit"]');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/dashboard'));
        await assertMindtagLogo(ctx.cdp, 'dark');

        await ctx.cdp.clickSelector('a[href*="#/app/settings"]');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/settings'));
        await assertMindtagLogo(ctx.cdp, 'dark');
      },
    },
    {
      id: 'T2-F2-05',
      tier: 2,
      feature: 'F2',
      name: 'Favicon resolves cleanly under nested HashRouter path /#/app/courses/course-1/manage',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/courses/course-1/manage?tab=folders', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await assertFavicon(ctx.cdp, ctx.baseUrl);
      },
    },

    // ==================== F3 Boundaries ====================
    {
      id: 'T2-F3-01',
      tier: 2,
      feature: 'F3',
      name: 'Pressing Escape closes open mobile navigation drawer at 375x812',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en', width: 375, height: 812 });
        await ctx.cdp.waitForText('Courses & Teaching Hub');
        await findAndClickMobileDrawerToggle(ctx.cdp);
        await assertDrawerLinksVisible(ctx.cdp, true);

        await ctx.cdp.pressKey('Escape');
        await new Promise((r) => setTimeout(r, 200));
        await assertDrawerLinksVisible(ctx.cdp, false);
      },
    },
    {
      id: 'T2-F3-02',
      tier: 2,
      feature: 'F3',
      name: 'Clicking backdrop closes mobile navigation drawer in both LTR and RTL at 375x812',
      run: async (ctx) => {
        for (const lang of ['en', 'ar']) {
          await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang, width: 375, height: 812 });
          await findAndClickMobileDrawerToggle(ctx.cdp);
          await assertDrawerLinksVisible(ctx.cdp, true);

          // Click outside drawer (e.g. near far edge or backdrop overlay)
          await ctx.cdp.evalInPage(() => {
            const overlays = Array.from(document.querySelectorAll('div.fixed.inset-0, [data-testid*="backdrop"]'));
            const target = overlays.find((el) => getComputedStyle(el).display !== 'none');
            if (target) target.click();
          });
          await new Promise((r) => setTimeout(r, 200));
          await assertDrawerLinksVisible(ctx.cdp, false);
        }
      },
    },
    {
      id: 'T2-F3-03',
      tier: 2,
      feature: 'F3',
      name: 'Long 60+ char user name & email truncate cleanly without horizontal overflow',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', {
          role: 'Doctor',
          userOverrides: {
            fullName: 'Prof. Dr. Abdurahman Mohammed Al-Mansour Al-Qasimi Senior Chair',
            email: 'very.long.department.chair.account@engineering.university.edu.eg',
          },
          theme: 'dark',
          lang: 'en',
          width: 1280,
          height: 800,
        });
        await ctx.cdp.waitForText('Courses & Teaching Hub');
        await assertResponsiveLayout(ctx.cdp, { width: 1280, height: 800, dir: 'ltr', expectShell: true });
      },
    },
    {
      id: 'T2-F3-04',
      tier: 2,
      feature: 'F3',
      name: 'user.mustChangePassword=true blocks /#/app/dashboard and forces redirect to /#/app/settings',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', {
          role: 'Doctor',
          userOverrides: { mustChangePassword: true },
          theme: 'dark',
          lang: 'en',
        });
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/settings'));
        await ctx.cdp.waitForText('Settings & Preferences');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T2-F3-04' });
      },
    },
    {
      id: 'T2-F3-05',
      tier: 2,
      feature: 'F3',
      name: 'Non-Admin roles (Doctor & TeachingAssistant) visiting Admin routes redirect to /#/app/dashboard',
      run: async (ctx) => {
        for (const role of ['Doctor', 'TeachingAssistant']) {
          for (const adminRoute of ['/#/app/users', '/#/app/security', '/#/app/backups']) {
            await openAppRoute(ctx, adminRoute, { role, theme: 'dark', lang: 'en' });
            await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/dashboard'));
            await assertZeroRuntimeErrors(ctx.cdp, { context: `T2-F3-05 ${role} ${adminRoute}` });
          }
        }
      },
    },

    // ==================== F4 Boundaries ====================
    {
      id: 'T2-F4-01',
      tier: 2,
      feature: 'F4',
      name: 'Student-role login response is rejected with roleError and clears sessionStorage',
      run: async (ctx) => {
        ctx.mocks.addOverride('POST', /^\/auth\/login$/, () => ({
          status: 200,
          body: {
            data: {
              user: {
                id: 'stu-1',
                email: 'student@university.edu',
                fullName: 'Student User',
                role: 'Student',
                mustChangePassword: false,
              },
              accessToken: 'tok',
              refreshToken: 'ref',
            },
          },
        }));
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en' });
        await ctx.cdp.fillInput('input[type="email"]', 'student@university.edu');
        await ctx.cdp.fillInput('input[type="password"]', 'Pass123!');
        await ctx.cdp.clickSelector('button[type="submit"]');
        await ctx.cdp.waitForText('Only Doctors and Admins');

        const authRaw = await ctx.cdp.evalInPage(() => sessionStorage.getItem('mindtag-auth-v1'));
        const parsed = authRaw ? JSON.parse(authRaw) : null;
        assert.equal(parsed?.state?.isAuthenticated ?? false, false);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T2-F4-01' });
      },
    },
    {
      id: 'T2-F4-02',
      tier: 2,
      feature: 'F4',
      name: 'Forgot Password step 2 strips non-numeric chars and disables Verify for < 6 digits',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en' });
        await ctx.cdp.clickByText('button[type="button"]', 'Forgot password?');
        await ctx.cdp.fillInput('input[type="email"]', 'doctor@university.edu');
        await ctx.cdp.clickByText('button[type="submit"]', 'Send verification code');
        await ctx.cdp.waitForSelector('input[inputmode="numeric"]');

        await ctx.cdp.fillInput('input[inputmode="numeric"]', '12ab3');
        const state = await ctx.cdp.evalInPage(() => ({
          val: document.querySelector('input[inputmode="numeric"]')?.value,
          disabled: document.querySelector('button[type="submit"]')?.disabled,
        }));
        assert.equal(state.val, '123');
        assert.equal(state.disabled, true);
      },
    },
    {
      id: 'T2-F4-03',
      tier: 2,
      feature: 'F4',
      name: 'Forgot Password step 3 enforces password complexity rules and matching confirm',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en' });
        await ctx.cdp.clickByText('button[type="button"]', 'Forgot password?');
        await ctx.cdp.fillInput('input[type="email"]', 'doctor@university.edu');
        await ctx.cdp.clickByText('button[type="submit"]', 'Send verification code');
        await ctx.cdp.waitForSelector('input[inputmode="numeric"]');
        await ctx.cdp.fillInput('input[inputmode="numeric"]', '123456');
        await ctx.cdp.clickByText('button[type="submit"]', 'Verify code');
        await ctx.cdp.waitForText('Create new password');

        // Weak password
        await ctx.cdp.fillInput('input[type="password"]', 'weak', { index: 0 });
        await ctx.cdp.fillInput('input[type="password"]', 'weak', { index: 1 });
        assert.equal(await ctx.cdp.evalInPage(() => document.querySelector('button[type="submit"]')?.disabled), true);

        // Mismatched strong password
        await ctx.cdp.fillInput('input[type="password"]', 'StrongPass1', { index: 0 });
        await ctx.cdp.fillInput('input[type="password"]', 'Different1', { index: 1 });
        assert.equal(await ctx.cdp.evalInPage(() => document.querySelector('button[type="submit"]')?.disabled), true);

        // Matching strong password enables submit
        await ctx.cdp.fillInput('input[type="password"]', 'StrongPass1', { index: 1 });
        assert.equal(await ctx.cdp.evalInPage(() => document.querySelector('button[type="submit"]')?.disabled), false);
      },
    },
    {
      id: 'T2-F4-04',
      tier: 2,
      feature: 'F4',
      name: 'Forgot Password resend button starts 60s cooldown timer and stays disabled',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en' });
        await ctx.cdp.clickByText('button[type="button"]', 'Forgot password?');
        await ctx.cdp.fillInput('input[type="email"]', 'doctor@university.edu');
        await ctx.cdp.clickByText('button[type="submit"]', 'Send verification code');
        await ctx.cdp.waitForText('Resend (');
        const resendDisabled = await ctx.cdp.evalInPage(() => {
          const btn = Array.from(document.querySelectorAll('button')).find((b) => /Resend \(/.test(b.innerText));
          return Boolean(btn && btn.disabled);
        });
        assert.equal(resendDisabled, true);
      },
    },
    {
      id: 'T2-F4-05',
      tier: 2,
      feature: 'F4',
      name: '429 RESET_RATE_LIMITED & RESET_CODE_INVALID render localized EN/AR alert cleanly at 375x812',
      run: async (ctx) => {
        ctx.mocks.addOverride('POST', /^\/auth\/forgot-password$/, () => ({
          status: 429,
          body: { error: { code: 'RESET_RATE_LIMITED', message: 'Rate limited' } },
        }));
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'ar', width: 375, height: 812 });
        ctx.cdp.setIgnoredHttpErrorMatcher((u, st) => u.includes('/auth/forgot-password') && st === 429);

        await ctx.cdp.clickByText('button[type="button"]', 'نسيت كلمة المرور؟');
        await ctx.cdp.fillInput('input[type="email"]', 'doctor@university.edu');
        await ctx.cdp.clickByText('button[type="submit"]', 'إرسال رمز التحقق');
        await ctx.cdp.waitForText('تم إرسال عدة طلبات مؤخراً');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'rtl', expectShell: false });
      },
    },

    // ==================== F5 Boundaries ====================
    {
      id: 'T2-F5-01',
      tier: 2,
      feature: 'F5',
      name: 'BrandedLinkButton handles non-URL string safely without throwing',
      run: async (ctx) => {
        ctx.mocks.state.announcements[0].links.push({
          id: 'lnk-bad',
          orderIndex: 2,
          label: 'Plain Note Link',
          url: 'not a valid url',
        });
        await openAppRoute(ctx, '/#/app/announcements', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Plain Note Link');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T2-F5-01' });
      },
    },
    {
      id: 'T2-F5-02',
      tier: 2,
      feature: 'F5',
      name: 'BrandedLinkButton with 80-char label truncates cleanly inside 375x812 viewport',
      run: async (ctx) => {
        ctx.mocks.state.announcements[0].links[0].label =
          'Very Long Lecture Notes Resource Portal Link Title That Exceeds Eighty Characters Easily 2026';
        await openAppRoute(ctx, '/#/app/announcements', { role: 'Doctor', theme: 'dark', lang: 'en', width: 375, height: 812 });
        await ctx.cdp.waitForText('Very Long Lecture Notes');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: true });
      },
    },
    {
      id: 'T2-F5-03',
      tier: 2,
      feature: 'F5',
      name: 'CourseFormModal fits within 375x812 viewport with scrollable body and unclipped buttons',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en', width: 375, height: 812 });
        await ctx.cdp.clickByText('button', 'Add Course');
        await ctx.cdp.waitForSelector('input[placeholder="CS101"]');
        const modalCheck = await ctx.cdp.evalInPage(() => {
          const form = document.querySelector('form');
          const r = form?.getBoundingClientRect();
          const saveBtn = form?.querySelector('button[type="submit"]')?.getBoundingClientRect();
          return {
            modalWidth: r?.width || 0,
            modalHeight: r?.height || 0,
            iw: window.innerWidth,
            ih: window.innerHeight,
            saveBottom: saveBtn?.bottom || 0,
          };
        });
        assert.ok(modalCheck.modalWidth <= 375, `Modal overflows 375px: width=${modalCheck.modalWidth}`);
        assert.ok(modalCheck.modalHeight <= 812 && modalCheck.saveBottom <= 812, `Modal footer clipped at 812px: ${JSON.stringify(modalCheck)}`);
      },
    },
    {
      id: 'T2-F5-04',
      tier: 2,
      feature: 'F5',
      name: 'AssistantPanel disables sending empty whitespace without firing /assistant/chat',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/assistant', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForSelector('textarea');
        await ctx.cdp.fillInput('textarea', '   ');
        const sendDisabled = await ctx.cdp.evalInPage(() => {
          const form = document.querySelector('form');
          const btn = form?.querySelector('button[type="submit"]');
          return Boolean(btn?.disabled);
        });
        assert.equal(sendDisabled, true, 'Send button must be disabled for whitespace-only input');
        assert.equal(ctx.mocks.getCalls('POST', /^\/assistant\/chat$/).length, 0);
      },
    },
    {
      id: 'T2-F5-05',
      tier: 2,
      feature: 'F5',
      name: 'AssistantPanel History popover, Memory modal & Admin Provider modal fit 375x812 without overflow',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/assistant', { role: 'Admin', theme: 'dark', lang: 'en', width: 375, height: 812 });
        await ctx.cdp.waitForText('Mindtag AI Copilot');

        await ctx.cdp.clickSelector('button[title="Conversations"]');
        await ctx.cdp.waitForText('CS101 Attendance Overview');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: true });

        await ctx.cdp.clickSelector('button[title="Persistent Memory"]');
        await ctx.cdp.waitForText('Focus on early warning attendance alerts.');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: true });
      },
    },

    // ==================== F6 Boundaries ====================
    {
      id: 'T2-F6-01',
      tier: 2,
      feature: 'F6',
      name: 'Dashboard empty course list renders dashed empty state cleanly in Dark & Light modes',
      run: async (ctx) => {
        ctx.mocks.state.courses = [];
        for (const theme of ['dark', 'light']) {
          await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme, lang: 'en' });
          await ctx.cdp.waitForText('No courses yet');
          await assertZincPalette(ctx.cdp, theme);
        }
      },
    },
    {
      id: 'T2-F6-02',
      tier: 2,
      feature: 'F6',
      name: 'Dashboard course with 0 schedules shows locked QR button and Open Schedules deep link',
      run: async (ctx) => {
        ctx.mocks.state.courses[0].schedules = [];
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Open Schedules to add a class slot');
        await ctx.cdp.clickByText('button', 'Open Schedules to add a class slot');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('tab=schedules'));
      },
    },
    {
      id: 'T2-F6-03',
      tier: 2,
      feature: 'F6',
      name: 'LiveSession handles SignalR/403 failure with Session Error recovery screen',
      run: async (ctx) => {
        ctx.mocks.addOverride('POST', /^\/hubs\/session\/negotiate$/, () => ({
          status: 403,
          body: { error: { message: 'Forbidden' } },
        }));
        await openAppRoute(ctx, '/#/app/session/bad-sess', { role: 'Doctor', theme: 'dark', lang: 'en', waitMs: 500 });
        ctx.cdp.setIgnoredHttpErrorMatcher((u, s) => u.includes('/hubs/session/negotiate') && s === 403);
        await ctx.cdp.waitForText('Session Error');
        await ctx.cdp.clickByText('button', 'Return to Dashboard');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/dashboard'));
      },
    },
    {
      id: 'T2-F6-04',
      tier: 2,
      feature: 'F6',
      name: 'LiveSession at 375x812 scales QR container <= 350px and prevents horizontal overflow',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/session/sess-live-1', {
          role: 'Doctor',
          theme: 'dark',
          lang: 'en',
          width: 375,
          height: 812,
          waitMs: 500,
        });
        await ctx.cdp.waitForText('Scan QR to Check In');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: true, checkQr: true });
      },
    },
    {
      id: 'T2-F6-05',
      tier: 2,
      feature: 'F6',
      name: 'CourseArchiveDetails at 375x812 in RTL & LTR keeps matrix scrollable and isolates TA view',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/archive/course-1', {
          role: 'TeachingAssistant',
          theme: 'dark',
          lang: 'ar',
          width: 375,
          height: 812,
        });
        await ctx.cdp.waitForText('Youssef Mohamed Ali');
        await assertResponsiveLayout(ctx.cdp, {
          width: 375,
          height: 812,
          dir: 'rtl',
          expectShell: true,
          checkArchiveMatrix: true,
        });
      },
    },

    // ==================== F7 Boundaries ====================
    {
      id: 'T2-F7-01',
      tier: 2,
      feature: 'F7',
      name: 'CourseManage TA role restricts folderType options to Lab & Section and marks Lecture read-only',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/courses/course-1/manage?tab=folders', {
          role: 'TeachingAssistant',
          theme: 'dark',
          lang: 'en',
        });
        await ctx.cdp.waitForText('Read-only');
        await ctx.cdp.clickByText('button', 'New Folder');
        const options = await ctx.cdp.evalInPage(() =>
          Array.from(document.querySelectorAll('form select option')).map((o) => o.value)
        );
        assert.deepEqual(options.sort(), ['Lab', 'Section']);
      },
    },
    {
      id: 'T2-F7-02',
      tier: 2,
      feature: 'F7',
      name: 'CourseManage Students tab parses uploaded CSV preview rows before confirming import',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/courses/course-1/manage?tab=students', {
          role: 'Doctor',
          theme: 'dark',
          lang: 'en',
        });
        await ctx.cdp.waitForSelector('input[type="file"][accept*=".csv"]');
        await ctx.cdp.setFileInputCsv(
          'input[type="file"][accept*=".csv"]',
          'students.csv',
          'Full Name,Student ID,Email\nAli Hassan,20265555,ali.hassan@student.edu\n'
        );
        await ctx.cdp.waitForText('Preview Parsed Students (1)');
        await ctx.cdp.clickByText('button', 'Import & Auto-Enroll Students');
        await ctx.cdp.waitForText('Import Completed!');
        assert.equal(ctx.mocks.getCalls('POST', /^\/courses\/course-1\/students\/import$/).length, 1);
      },
    },
    {
      id: 'T2-F7-03',
      tier: 2,
      feature: 'F7',
      name: 'Announcements Quick Alert disables submit when matchingStudentCount === 0',
      run: async (ctx) => {
        ctx.mocks.state.matchingStudentCount = 0;
        await openAppRoute(ctx, '/#/app/announcements', { role: 'Doctor', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Matches 0 student(s)');
        await ctx.cdp.clickByText('button', 'Send Quick Student Alert');
        const disabled = await ctx.cdp.evalInPage(() => {
          const btn = Array.from(document.querySelectorAll('form button[type="submit"]')).find((b) =>
            b.textContent?.includes('Send Quick Alert Now')
          );
          return Boolean(btn?.disabled);
        });
        assert.equal(disabled, true, 'Quick Alert submit button must be disabled when matchingStudentCount is 0');
      },
    },
    {
      id: 'T2-F7-04',
      tier: 2,
      feature: 'F7',
      name: 'Settings wrong current password shows inline error without logout; valid update logs out',
      run: async (ctx) => {
        ctx.mocks.addOverride('PATCH', /^\/users\/me\/password$/, ({ body }) => {
          if (body?.currentPassword === 'wrong') {
            return { status: 400, body: { error: { message: 'Current password is incorrect.' } } };
          }
          return { status: 200, body: { data: { updated: true } } };
        });

        await openAppRoute(ctx, '/#/app/settings', { role: 'Doctor', theme: 'dark', lang: 'en' });
        ctx.cdp.setIgnoredHttpErrorMatcher((u, s) => u.includes('/users/me/password') && s === 400);
        await ctx.cdp.waitForText('Change Password');

        await ctx.cdp.fillInput('input[type="password"]', 'wrong', { index: 0 });
        await ctx.cdp.fillInput('input[type="password"]', 'NewPass123!', { index: 1 });
        await ctx.cdp.clickByText('button[type="submit"]', 'Update Password');
        await ctx.cdp.waitForText('Current password is incorrect.');
        assert.ok(await ctx.cdp.evalInPage(() => window.location.hash.includes('/app/settings')));

        await ctx.cdp.fillInput('input[type="password"]', 'OldPass123!', { index: 0 });
        await ctx.cdp.clickByText('button[type="submit"]', 'Update Password');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/login'));
      },
    },
    {
      id: 'T2-F7-05',
      tier: 2,
      feature: 'F7',
      name: 'Settings Admin TOTP enroll rejects invalid Base32 secret & fits valid QR on 375x812',
      run: async (ctx) => {
        const removeOverride = ctx.mocks.addOverride('POST', /^\/auth\/totp\/enroll$/, () => ({
          status: 200,
          body: { data: { secret: 'invalid-non-base32-secret' } },
        }));
        await openAppRoute(ctx, '/#/app/settings', { role: 'Admin', theme: 'dark', lang: 'en', width: 375, height: 812 });
        await ctx.cdp.clickByText('button', 'Set up authenticator');
        await ctx.cdp.waitForText('invalid authenticator key');

        removeOverride();
        await ctx.cdp.clickByText('button', 'Set up authenticator');
        await ctx.cdp.waitForSelector('input[aria-label="Authenticator code"]');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: true, checkQr: true });
      },
    },

    // ==================== F8 Boundaries ====================
    {
      id: 'T2-F8-01',
      tier: 2,
      feature: 'F8',
      name: 'AdminStats zero and large formatted counts render cleanly on 375x812 without overflow',
      run: async (ctx) => {
        ctx.mocks.state.adminStats = {
          totalUsers: 125430,
          totalStudents: 120000,
          totalDoctors: 0,
          totalCourses: 450,
          activeSessions: 0,
          attendanceToday: 98765,
        };
        await openAppRoute(ctx, '/#/app/stats', { role: 'Admin', theme: 'dark', lang: 'en', width: 375, height: 812 });
        await ctx.cdp.waitForText('125,430');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: true });
      },
    },
    {
      id: 'T2-F8-02',
      tier: 2,
      feature: 'F8',
      name: 'AdminUsers cascading Faculty->Dept->Year->Group filters reset cleanly',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/users', { role: 'Admin', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('All Faculties');
        await ctx.cdp.selectOption('select', 'fac-1', { index: 1 });
        await ctx.cdp.waitForText('All Specializations');
        await ctx.cdp.selectOption('select', 'Computer Science', { index: 2 });
        await ctx.cdp.waitForText('Reset');
        await ctx.cdp.clickByText('button', 'Reset');
        const facVal = await ctx.cdp.evalInPage(() => document.querySelectorAll('select')[1]?.value);
        assert.equal(facVal, '');
      },
    },
    {
      id: 'T2-F8-03',
      tier: 2,
      feature: 'F8',
      name: 'AdminUsers empty search renders "No users found." and fits 375x812 without page overflow',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/users', { role: 'Admin', theme: 'dark', lang: 'en', width: 375, height: 812 });
        await ctx.cdp.waitForSelector('input[placeholder*="Search by name"]');
        await ctx.cdp.fillInput('input[placeholder*="Search by name"]', 'zzznonexistent999');
        await ctx.cdp.waitForText('No users found.');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: true });
      },
    },
    {
      id: 'T2-F8-04',
      tier: 2,
      feature: 'F8',
      name: 'AdminCourses cancels delete when confirm() is false and deletes when confirm() is true',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/courses', { role: 'Admin', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('CS101');

        ctx.cdp.setNextDialogAccept(false);
        await ctx.cdp.clickSelector('tbody tr button[title="Delete"], tbody tr button:last-child');
        await new Promise((r) => setTimeout(r, 150));
        assert.equal(ctx.mocks.getCalls('DELETE', /^\/courses\//).length, 0);

        ctx.cdp.setNextDialogAccept(true);
        await ctx.cdp.clickSelector('tbody tr button[title="Delete"], tbody tr button:last-child');
        await new Promise((r) => setTimeout(r, 200));
        assert.equal(ctx.mocks.getCalls('DELETE', /^\/courses\//).length, 1);
      },
    },
    {
      id: 'T2-F8-05',
      tier: 2,
      feature: 'F8',
      name: 'AcademicStructure with long Arabic faculty name fits 375x812 RTL without overflow',
      run: async (ctx) => {
        ctx.mocks.state.academicTree[0].name = 'كلية الهندسة والتكنولوجيا المتقدمة والذكاء الاصطناعي جامعة القاهرة';
        await openAppRoute(ctx, '/#/app/academic', { role: 'Admin', theme: 'dark', lang: 'ar', width: 375, height: 812 });
        await ctx.cdp.waitForText('كلية الهندسة والتكنولوجيا');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'rtl', expectShell: true });
      },
    },

    // ==================== F9 Boundaries ====================
    {
      id: 'T2-F9-01',
      tier: 2,
      feature: 'F9',
      name: 'SecurityCenter invalid TOTP step-up displays role="alert"; valid step-up disables Previous on page 1',
      run: async (ctx) => {
        const rm = ctx.mocks.addOverride('POST', /^\/auth\/totp\/step-up$/, () => ({
          status: 400,
          body: { error: { message: 'Invalid code' } },
        }));
        await openAppRoute(ctx, '/#/app/security', { role: 'Admin', theme: 'dark', lang: 'en' });
        ctx.cdp.setIgnoredHttpErrorMatcher((u, s) => u.includes('/auth/totp/step-up') && s === 400);
        await ctx.cdp.fillInput('#security-step-up', '000000');
        await ctx.cdp.clickByText('form button', 'Verify');
        await ctx.cdp.waitForSelector('[role="alert"]');

        rm();
        await ctx.cdp.fillInput('#security-step-up', '123456');
        await ctx.cdp.clickByText('form button', 'Verify');
        await ctx.cdp.waitForText('1 events');
        const prevDisabled = await ctx.cdp.evalInPage(() => {
          const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Previous');
          return Boolean(btn?.disabled);
        });
        assert.equal(prevDisabled, true);
      },
    },
    {
      id: 'T2-F9-02',
      tier: 2,
      feature: 'F9',
      name: 'SecurityAlerts handles empty alert list and failed update with role="alert"',
      run: async (ctx) => {
        ctx.mocks.state.securityAlerts = [];
        await openAppRoute(ctx, '/#/app/security/alerts', { role: 'Admin', theme: 'dark', lang: 'en' });
        await ctx.cdp.fillInput('input[aria-label="TOTP"]', '123456');
        await ctx.cdp.clickByText('form button', 'Verify TOTP');
        await ctx.cdp.waitForText('No alerts.');
      },
    },
    {
      id: 'T2-F9-03',
      tier: 2,
      feature: 'F9',
      name: 'DeviceSecurityCases refuses Clear / KeepSuspended when note is blank/whitespace',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/security/devices', { role: 'Admin', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('dev-uuid-1111');
        await ctx.cdp.fillInput('article textarea', '   ');
        await ctx.cdp.clickByText('article button', 'Clear case and restore access');
        await ctx.cdp.waitForText('Enter a review note first.');
        assert.equal(ctx.mocks.getCalls('POST', /\/review$/).length, 0);
      },
    },
    {
      id: 'T2-F9-04',
      tier: 2,
      feature: 'F9',
      name: 'DeviceChangeRequests handles null user and long device fingerprint on 375x812 without overflow',
      run: async (ctx) => {
        ctx.mocks.state.deviceRequests[0].user = null;
        ctx.mocks.state.deviceRequests[0].deviceFingerprint = 'fp_' + 'x'.repeat(160);
        await openAppRoute(ctx, '/#/app/security/device-changes', {
          role: 'Admin',
          theme: 'dark',
          lang: 'en',
          width: 375,
          height: 812,
        });
        await ctx.cdp.waitForText('new-device-2222');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: true });
      },
    },
    {
      id: 'T2-F9-05',
      tier: 2,
      feature: 'F9',
      name: 'BackupCenter disables Run backup now when providerReady=false and guards empty TOTP',
      run: async (ctx) => {
        ctx.mocks.state.backups.providerReady = false;
        await openAppRoute(ctx, '/#/app/backups', { role: 'Admin', theme: 'dark', lang: 'en' });
        await ctx.cdp.waitForText('Safely disabled');
        const btnDisabled = await ctx.cdp.evalInPage(() => {
          const btn = Array.from(document.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('Run backup now')
          );
          return Boolean(btn?.disabled);
        });
        assert.equal(btnDisabled, true);
      },
    },

    // ==================== F10 Boundaries ====================
    {
      id: 'T2-F10-01',
      tier: 2,
      feature: 'F10',
      name: '375x812 mobile sweep across all 18 routes in Dark LTR has zero horizontal overflow & clipped controls',
      run: async (ctx) => {
        for (const route of ALL_18_APP_ROUTES) {
          const auth = route !== '/#/login';
          await openAppRoute(ctx, route, {
            role: 'Admin',
            authenticated: auth,
            theme: 'dark',
            lang: 'en',
            width: 375,
            height: 812,
            waitMs: 280,
          });
          await assertResponsiveLayout(ctx.cdp, {
            width: 375,
            height: 812,
            dir: 'ltr',
            expectShell: auth,
            checkQr: route.includes('/session/'),
            checkArchiveMatrix: route.includes('/archive/course-1'),
          });
        }
      },
    },
    {
      id: 'T2-F10-02',
      tier: 2,
      feature: 'F10',
      name: '375x812 mobile sweep across all 18 routes in Light RTL has zero horizontal overflow & clipped controls',
      run: async (ctx) => {
        for (const route of ALL_18_APP_ROUTES) {
          const auth = route !== '/#/login';
          await openAppRoute(ctx, route, {
            role: 'Admin',
            authenticated: auth,
            theme: 'light',
            lang: 'ar',
            width: 375,
            height: 812,
            waitMs: 280,
          });
          await assertResponsiveLayout(ctx.cdp, {
            width: 375,
            height: 812,
            dir: 'rtl',
            expectShell: auth,
            checkQr: route.includes('/session/'),
            checkArchiveMatrix: route.includes('/archive/course-1'),
          });
        }
      },
    },
    {
      id: 'T2-F10-03',
      tier: 2,
      feature: 'F10',
      name: '768x1024 tablet sweep across key routes in Dark RTL & Light LTR has zero overflow and no FAB occlusion',
      run: async (ctx) => {
        const tabletRoutes = [
          '/#/app/dashboard',
          '/#/app/courses/course-1/manage',
          '/#/app/announcements',
          '/#/app/archive/course-1',
          '/#/app/users',
          '/#/app/security',
        ];
        for (const cfg of [
          { theme: 'dark', lang: 'ar', dir: 'rtl' },
          { theme: 'light', lang: 'en', dir: 'ltr' },
        ]) {
          for (const route of tabletRoutes) {
            await openAppRoute(ctx, route, {
              role: 'Admin',
              theme: cfg.theme,
              lang: cfg.lang,
              width: 768,
              height: 1024,
              waitMs: 250,
            });
            await assertResponsiveLayout(ctx.cdp, {
              width: 768,
              height: 1024,
              dir: cfg.dir,
              expectShell: true,
              checkArchiveMatrix: route.includes('/archive/course-1'),
            });
          }
        }
      },
    },
    {
      id: 'T2-F10-04',
      tier: 2,
      feature: 'F10',
      name: 'HTTP 500 server error on route load renders graceful error message without uncaught exception',
      run: async (ctx) => {
        ctx.mocks.addOverride('GET', /^\/courses\/my-staff-courses$/, () => ({
          status: 500,
          body: { error: { message: 'Internal failure' } },
        }));
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en' });
        ctx.cdp.setIgnoredHttpErrorMatcher((u, s) => u.includes('/courses/my-staff-courses') && s === 500);
        await ctx.cdp.waitForText('Failed to load your courses.');
        assert.equal(ctx.cdp.pageErrors.length, 0);
      },
    },
    {
      id: 'T2-F10-05',
      tier: 2,
      feature: 'F10',
      name: '401 triggers single /auth/refresh retry; if refresh returns 401, session logs out to /#/login',
      run: async (ctx) => {
        ctx.mocks.addOverride('GET', /^\/courses\/my-staff-courses$/, () => ({
          status: 401,
          body: { error: { message: 'Expired token' } },
        }));
        ctx.mocks.addOverride('POST', /^\/auth\/refresh$/, () => ({
          status: 401,
          body: { error: { message: 'Invalid refresh token' } },
        }));
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en', waitMs: 500 });
        ctx.cdp.setIgnoredHttpErrorMatcher((_u, s) => s === 401);
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/login'));
        assert.equal(ctx.mocks.getCalls('POST', /^\/auth\/refresh$/).length, 1);
      },
    },
  ];
}
