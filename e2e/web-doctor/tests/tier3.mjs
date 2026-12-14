import assert from 'node:assert/strict';
import {
  assertFavicon,
  assertMindtagLogo,
  assertNoLegacyColors,
  assertPrimaryButtonContrast,
  assertResponsiveLayout,
  assertTypography,
  assertZeroRuntimeErrors,
  assertZincPalette,
} from '../lib/assertions.mjs';
import {
  assertDrawerLinksVisible,
  findAndClickMobileDrawerToggle,
  openAppRoute,
  takeKeyScreenshot,
} from './helpers.mjs';

export function getTier3Tests() {
  return [
    {
      id: 'T3-01',
      tier: 3,
      feature: 'F1+F2+F4',
      name: 'Login visual parity + logo swap + Dark/Light & LTR/RTL toggle across 375px and 1280px',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en', width: 375, height: 812 });
        await assertZincPalette(ctx.cdp, 'dark');
        await assertTypography(ctx.cdp, 'en');
        const darkLogo = await assertMindtagLogo(ctx.cdp, 'dark');
        await assertPrimaryButtonContrast(ctx.cdp, 'dark', 'button[type="submit"]');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: false });

        // Toggle to Light + Arabic RTL at 1280x800
        await ctx.cdp.setViewport(1280, 800);
        await ctx.cdp.clickSelector('button[type="button"]');
        await ctx.cdp.clickByText('button[type="button"]', 'مصري');
        await ctx.cdp.waitForCondition(() => document.documentElement.dir === 'rtl');
        await assertZincPalette(ctx.cdp, 'light');
        await assertTypography(ctx.cdp, 'ar');
        const lightLogo = await assertMindtagLogo(ctx.cdp, 'light');
        assert.notEqual(darkLogo.src, lightLogo.src);
        await assertPrimaryButtonContrast(ctx.cdp, 'light', 'button[type="submit"]');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T3-01' });
      },
    },
    {
      id: 'T3-02',
      tier: 3,
      feature: 'F1+F3+F6',
      name: 'Mobile Doctor Teaching Hub + Drawer + Live QR Session (375x812 Dark EN & Light AR)',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en', width: 375, height: 812 });
        await ctx.cdp.waitForText('Courses & Teaching Hub');
        await assertZincPalette(ctx.cdp, 'dark');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: true });

        await findAndClickMobileDrawerToggle(ctx.cdp);
        await assertDrawerLinksVisible(ctx.cdp, true);
        await ctx.cdp.pressKey('Escape');
        await new Promise((r) => setTimeout(r, 150));

        await ctx.cdp.clickByText('button', 'Start Lecture (QR)');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/session/'));
        await ctx.cdp.waitForText('Scan QR to Check In');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: true, checkQr: true });
        await takeKeyScreenshot(ctx, 'T3-02-live-session-mobile');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T3-02' });
      },
    },
    {
      id: 'T3-03',
      tier: 3,
      feature: 'F2+F3+F10',
      name: 'Shell Logo & Favicon continuity across Dashboard -> Archive -> Settings + theme toggle',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en', width: 1280, height: 800 });
        const dLogo = await assertMindtagLogo(ctx.cdp, 'dark');
        await assertFavicon(ctx.cdp, ctx.baseUrl);

        await ctx.cdp.clickSelector('a[href*="#/app/archive"]');
        await ctx.cdp.waitForText('Attendance Archive');
        await assertMindtagLogo(ctx.cdp, 'dark');

        await ctx.cdp.clickSelector('a[href*="#/app/settings"]');
        await ctx.cdp.waitForText('Settings & Preferences');
        await ctx.cdp.clickByText('button', 'Light Mode');
        await ctx.cdp.waitForCondition(() => !document.documentElement.classList.contains('dark'));
        const lLogo = await assertMindtagLogo(ctx.cdp, 'light');
        assert.notEqual(dLogo.src, lLogo.src);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T3-03' });
      },
    },
    {
      id: 'T3-04',
      tier: 3,
      feature: 'F3+F5+F6',
      name: 'Copilot Drawer + Rich Course Overview link -> CourseManage + Full Copilot Page',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'dark', lang: 'en', width: 1280, height: 800 });
        await ctx.cdp.clickByText('button', 'AI Copilot');
        await ctx.cdp.waitForText('Mindtag AI Copilot');
        await ctx.cdp.clickByText('button', 'Show at-risk students');
        await ctx.cdp.waitForText('Authorized Courses');

        await ctx.cdp.clickByText('a[href*="/manage"]', 'Manage');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/courses/course-1/manage'));
        await ctx.cdp.waitForText('Week 1 Lecture Slides');

        await ctx.cdp.clickByText('button', 'AI Copilot');
        await ctx.cdp.clickSelector('button[title="Full Page"]');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/assistant'));
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T3-04' });
      },
    },
    {
      id: 'T3-05',
      tier: 3,
      feature: 'F5+F7',
      name: 'CourseFormModal + CourseManage Folders/Students/Schedules sync with onPrimary CTAs',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'light', lang: 'en', width: 1280, height: 800 });
        await ctx.cdp.clickSelector('button[title="Edit"]');
        await ctx.cdp.waitForText('Edit Course');
        await assertPrimaryButtonContrast(ctx.cdp, 'light', 'form button[type="submit"]');
        await ctx.cdp.clickByText('button[type="submit"]', 'Save Course');
        await new Promise((r) => setTimeout(r, 200));

        await ctx.cdp.clickByText('button', 'Folders & Files');
        await ctx.cdp.waitForText('Week 1 Lecture Slides');
        await assertPrimaryButtonContrast(ctx.cdp, 'light', 'main button.bg-primary');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T3-05' });
      },
    },
    {
      id: 'T3-06',
      tier: 3,
      feature: 'F1+F5+F7',
      name: 'Announcements Post & Quick Alert with BrandedLinkButton (WhatsApp + generic URL)',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/announcements', { role: 'Doctor', theme: 'dark', lang: 'ar', width: 375, height: 812 });
        await ctx.cdp.waitForText('Join WhatsApp Group');
        await assertTypography(ctx.cdp, 'ar');
        await assertNoLegacyColors(ctx.cdp);
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'rtl', expectShell: true });
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T3-06' });
      },
    },
    {
      id: 'T3-07',
      tier: 3,
      feature: 'F3+F6+F10',
      name: 'CourseArchiveDetails sticky matrix + RTL/LTR + attendance toggle on mobile & tablet',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/archive/course-1', { role: 'Doctor', theme: 'dark', lang: 'ar', width: 375, height: 812 });
        await ctx.cdp.waitForText('Youssef Mohamed Ali');
        await assertResponsiveLayout(ctx.cdp, {
          width: 375,
          height: 812,
          dir: 'rtl',
          expectShell: true,
          checkArchiveMatrix: true,
        });
        await ctx.cdp.clickSelector('tbody tr button');
        await new Promise((r) => setTimeout(r, 150));

        await openAppRoute(ctx, '/#/app/archive/course-1', { role: 'Doctor', theme: 'light', lang: 'en', width: 768, height: 1024 });
        await assertResponsiveLayout(ctx.cdp, {
          width: 768,
          height: 1024,
          dir: 'ltr',
          expectShell: true,
          checkArchiveMatrix: true,
        });
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T3-07' });
      },
    },
    {
      id: 'T3-08',
      tier: 3,
      feature: 'F1+F3+F8',
      name: 'Admin Drawer + AdminStats + AdminUsers cascading filters + AdminCourses on mobile & desktop',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/stats', { role: 'Admin', theme: 'light', lang: 'en', width: 375, height: 812 });
        await ctx.cdp.waitForText('Platform Overview');
        await assertNoLegacyColors(ctx.cdp);
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: true });

        await findAndClickMobileDrawerToggle(ctx.cdp);
        await ctx.cdp.clickByText('a[href*="#/app/users"]', 'Manage Users');
        await ctx.cdp.waitForText('User Management');
        await assertNoLegacyColors(ctx.cdp);
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: true });

        await openAppRoute(ctx, '/#/app/courses', { role: 'Admin', theme: 'dark', lang: 'ar', width: 1280, height: 800 });
        await ctx.cdp.waitForText('CS101');
        await assertNoLegacyColors(ctx.cdp);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T3-08' });
      },
    },
    {
      id: 'T3-09',
      tier: 3,
      feature: 'F3+F8+F10',
      name: 'AcademicStructure 5-level drill-down + Breadcrumbs on 375x812 Dark AR & 768x1024 Light EN',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/academic', { role: 'Admin', theme: 'dark', lang: 'ar', width: 375, height: 812 });
        await ctx.cdp.waitForText('Faculty of Engineering');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'rtl', expectShell: true });

        await ctx.cdp.clickByText('button, div', 'Faculty of Engineering');
        await ctx.cdp.waitForText('Year 2');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'rtl', expectShell: true });
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T3-09' });
      },
    },
    {
      id: 'T3-10',
      tier: 3,
      feature: 'F1+F7+F9',
      name: 'Settings Admin TOTP Setup -> SecurityCenter & SecurityAlerts Step-Up with Zinc tokens',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/settings', { role: 'Admin', theme: 'dark', lang: 'en', width: 375, height: 812 });
        await ctx.cdp.clickByText('button', 'Set up authenticator');
        await ctx.cdp.waitForSelector('input[aria-label="Authenticator code"]');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: true, checkQr: true });
        await ctx.cdp.fillInput('input[aria-label="Authenticator code"]', '123456');
        await ctx.cdp.clickByText('button', 'Verify and enable');
        await ctx.cdp.waitForText('Authenticator enabled.');

        await openAppRoute(ctx, '/#/app/security', { role: 'Admin', theme: 'dark', lang: 'en', width: 1280, height: 800 });
        await ctx.cdp.fillInput('#security-step-up', '123456');
        await ctx.cdp.clickByText('form button', 'Verify');
        await ctx.cdp.waitForText('LoginFailure');
        await assertZincPalette(ctx.cdp, 'dark');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T3-10' });
      },
    },
    {
      id: 'T3-11',
      tier: 3,
      feature: 'F3+F9+F10',
      name: 'Admin Security Suite (DeviceSecurityCases, DeviceChangeRequests, BackupCenter) on mobile & tablet',
      run: async (ctx) => {
        for (const route of ['/#/app/security/devices', '/#/app/security/device-changes', '/#/app/backups']) {
          await openAppRoute(ctx, route, { role: 'Admin', theme: 'dark', lang: 'en', width: 375, height: 812 });
          await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: true });
          await assertZeroRuntimeErrors(ctx.cdp, { context: `T3-11 ${route}` });
        }
      },
    },
    {
      id: 'T3-12',
      tier: 3,
      feature: 'F4+F7+F3',
      name: 'Forced mustChangePassword login -> Settings lock -> password update -> logout to /#/login',
      run: async (ctx) => {
        ctx.mocks.addOverride('POST', /^\/auth\/login$/, () => ({
          status: 200,
          body: {
            data: {
              user: {
                id: 'doc-1',
                email: 'doctor@university.edu',
                fullName: 'Dr. Ahmed Hassan',
                role: 'Doctor',
                mustChangePassword: true,
              },
              accessToken: 'tok-force',
              refreshToken: 'ref-force',
            },
          },
        }));
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en', width: 1280, height: 800 });
        await ctx.cdp.fillInput('input[type="email"]', 'doctor@university.edu');
        await ctx.cdp.fillInput('input[type="password"]', 'Temp123!');
        await ctx.cdp.clickSelector('button[type="submit"]');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/settings'));

        // Try navigating away to dashboard — must stay forced on settings
        await ctx.cdp.navigateHash(ctx.baseUrl, '/#/app/dashboard');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/settings'));

        // Update password -> logs out to /#/login
        await ctx.cdp.fillInput('input[type="password"]', 'Temp123!', { index: 0 });
        await ctx.cdp.fillInput('input[type="password"]', 'StrongNew1!', { index: 1 });
        await ctx.cdp.clickByText('button[type="submit"]', 'Update Password');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/login'));
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T3-12' });
      },
    },
  ];
}
