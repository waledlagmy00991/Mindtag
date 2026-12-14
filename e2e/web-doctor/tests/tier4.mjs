import assert from 'node:assert/strict';
import {
  assertMindtagLogo,
  assertNoLegacyColors,
  assertPrimaryButtonContrast,
  assertResponsiveLayout,
  assertTypography,
  assertZeroRuntimeErrors,
  assertZincPalette,
} from '../lib/assertions.mjs';
import { getActiveScheduleSlot } from '../lib/mocks.mjs';
import { openAppRoute, takeKeyScreenshot } from './helpers.mjs';

export function getTier4Tests() {
  return [
    {
      id: 'T4-01',
      tier: 4,
      feature: 'F1+F2+F3+F4+F5+F6+F7',
      name: 'Doctor End-to-End Teaching Day Journey (Login -> Create Course -> Manage -> Live QR Mobile -> Archive -> Sign Out)',
      run: async (ctx) => {
        // 1. Unauthenticated Login in Dark Mode + EN
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en', width: 1280, height: 800 });
        await assertZincPalette(ctx.cdp, 'dark');
        await assertMindtagLogo(ctx.cdp, 'dark');
        await assertPrimaryButtonContrast(ctx.cdp, 'dark', 'button[type="submit"]');

        // 2. Sign in as Doctor
        await ctx.cdp.fillInput('input[type="email"]', 'doctor@university.edu');
        await ctx.cdp.fillInput('input[type="password"]', 'Secret123!');
        await ctx.cdp.clickSelector('button[type="submit"]');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/dashboard'));
        await ctx.cdp.waitForText('Courses & Teaching Hub');
        await takeKeyScreenshot(ctx, 'T4-01-dashboard-dark');

        // 3. Create new course via CourseFormModal
        await ctx.cdp.clickByText('button', 'Add Course');
        await ctx.cdp.fillInput('input[placeholder="CS101"]', 'CS401');
        await ctx.cdp.fillInput('input[placeholder*="Introduction"]', 'Distributed Systems');
        await ctx.cdp.clickByText('button', 'Add Slot');
        await ctx.cdp.clickByText('button[type="submit"]', 'Save Course');
        await ctx.cdp.waitForText('Distributed Systems');

        // 4. Open CourseManage Folders tab -> create folder -> switch to Students -> enroll from directory
        await ctx.cdp.clickByText('button', 'Folders & Files');
        await ctx.cdp.waitForText('Week 1 Lecture Slides');
        await ctx.cdp.clickByText('button', 'New Folder');
        await ctx.cdp.fillInput('form input', 'Week 2 Lecture', { index: 0 });
        await ctx.cdp.clickByText('form button[type="submit"]', 'Create Folder');
        await ctx.cdp.waitForText('Week 2 Lecture');

        await ctx.cdp.clickByText('button', 'Students & CSV Import');
        await ctx.cdp.waitForText('Karim Tarek Samir');
        await ctx.cdp.clickByText('tbody button', 'Add');
        await ctx.cdp.waitForText('Enrolled Students (3)');

        // 5. Return to Dashboard -> Start Live QR -> resize to 375x812 -> verify QR fits -> End Session
        await ctx.cdp.clickSelector('a[href*="#/app/dashboard"]');
        await ctx.cdp.waitForText('Start Lecture (QR)');
        await ctx.cdp.clickByText('button', 'Start Lecture (QR)');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/session/'));
        await ctx.cdp.waitForText('Scan QR to Check In');

        await ctx.cdp.setViewport(375, 812);
        await new Promise((r) => setTimeout(r, 250));
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: true, checkQr: true });
        await takeKeyScreenshot(ctx, 'T4-01-live-qr-375');

        await ctx.cdp.clickByText('button', 'End Session');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/dashboard'));

        // 6. Open Archive Matrix -> toggle attendance -> Sign out
        await ctx.cdp.setViewport(1280, 800);
        await ctx.cdp.clickByText('button', 'Archive');
        await ctx.cdp.waitForText('Youssef Mohamed Ali');
        await ctx.cdp.clickSelector('tbody tr button');
        await new Promise((r) => setTimeout(r, 150));

        await ctx.cdp.clickByText('aside button', 'Sign Out');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/login'));
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T4-01' });
      },
    },
    {
      id: 'T4-02',
      tier: 4,
      feature: 'F1+F2+F3+F5+F7',
      name: 'Doctor Bilingual Copilot, Official Post & Quick Alert Journey (Light Mode + Arabic RTL)',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/dashboard', { role: 'Doctor', theme: 'light', lang: 'ar', width: 1280, height: 800 });
        await ctx.cdp.waitForText('المواد واللوحة الرئيسية');
        await assertZincPalette(ctx.cdp, 'light');
        await assertTypography(ctx.cdp, 'ar');
        await assertMindtagLogo(ctx.cdp, 'light');
        await takeKeyScreenshot(ctx, 'T4-02-dashboard-light-ar');

        // 1. Open Copilot FAB -> send prompt -> inspect rich blocks -> confirm action -> close drawer
        await ctx.cdp.clickByText('button', 'المساعد الذكي');
        await ctx.cdp.waitForText('مساعد Mindtag الذكي');
        await ctx.cdp.clickByText('button', 'عرض الطلاب المعرضين للخطر');
        await ctx.cdp.waitForText('Mariam Khaled Ibrahim');
        await ctx.cdp.clickByText('button', 'تأكيد وتنفيذ');
        await ctx.cdp.waitForText('Confirmed');
        await ctx.cdp.clickSelector('button[title="إغلاق"]');

        // 2. Open Announcements -> publish Feed Post -> switch to Quick Alert -> send alert -> check 768x1024
        await ctx.cdp.clickSelector('a[href*="#/app/announcements"]');
        await ctx.cdp.waitForText('إدارة المنشورات والإعلانات الرسمية');
        await ctx.cdp.fillInput('form input[required]', 'تنبيه هام للمحاضرة');
        await ctx.cdp.fillInput('form textarea[required]', 'يرجى مراجعة الشيت قبل السكشن.');
        await ctx.cdp.clickSelector('form button[type="submit"]');
        await ctx.cdp.waitForText('تنبيه هام للمحاضرة');

        await ctx.cdp.clickByText('button', 'إرسال إشعار سريع للطلبة');
        await ctx.cdp.fillInput('form input[required]', 'تغيير القاعة');
        await ctx.cdp.fillInput('form textarea[required]', 'تم نقل السكشن لقاعة C2.');
        await ctx.cdp.clickByText('form button[type="submit"]', 'إرسال الإشعار الفوري الآن');

        await ctx.cdp.setViewport(768, 1024);
        await new Promise((r) => setTimeout(r, 200));
        await assertResponsiveLayout(ctx.cdp, { width: 768, height: 1024, dir: 'rtl', expectShell: true });
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T4-02' });
      },
    },
    {
      id: 'T4-03',
      tier: 4,
      feature: 'F1+F3+F5+F8+F10',
      name: 'Admin University Onboarding & Academic Structure Journey (Desktop -> Mobile 375px)',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/app/stats', { role: 'Admin', theme: 'dark', lang: 'en', width: 1280, height: 800 });
        await ctx.cdp.waitForText('Platform Overview');
        await assertNoLegacyColors(ctx.cdp);

        // 1. Academic Structure -> create Faculty -> drill down
        await ctx.cdp.clickSelector('a[href*="#/app/academic"]');
        await ctx.cdp.waitForText('Faculty of Engineering');
        await ctx.cdp.clickByText('button, div', 'Faculty of Engineering');
        await ctx.cdp.waitForText('Year 2');
        await ctx.cdp.clickByText('button, div', 'Year 2');
        await ctx.cdp.waitForText('Computer Science');
        await ctx.cdp.clickByText('button, div', 'Computer Science');
        await ctx.cdp.waitForText('Group A');

        // 2. AdminUsers -> filter -> toggle status
        await ctx.cdp.clickSelector('a[href*="#/app/users"]');
        await ctx.cdp.waitForText('User Management');
        await assertNoLegacyColors(ctx.cdp);
        await ctx.cdp.selectOption('select', 'Student', { index: 0 });
        await new Promise((r) => setTimeout(r, 200));

        // 3. AdminCourses -> verify mobile drawer & zero overflow at 375x812
        await ctx.cdp.clickSelector('a[href*="#/app/courses"]');
        await ctx.cdp.waitForText('CS101');
        await assertNoLegacyColors(ctx.cdp);
        await ctx.cdp.setViewport(375, 812);
        await new Promise((r) => setTimeout(r, 200));
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'ltr', expectShell: true });
        await takeKeyScreenshot(ctx, 'T4-03-admin-courses-375');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T4-03' });
      },
    },
    {
      id: 'T4-04',
      tier: 4,
      feature: 'F1+F7+F9',
      name: 'Admin Security Incident Response, TOTP Enrollment & Backup Readiness Journey',
      run: async (ctx) => {
        // 1. Settings TOTP enrollment
        await openAppRoute(ctx, '/#/app/settings', { role: 'Admin', theme: 'light', lang: 'en', width: 1280, height: 800 });
        await assertZincPalette(ctx.cdp, 'light');
        await ctx.cdp.clickByText('button', 'Set up authenticator');
        await ctx.cdp.waitForSelector('input[aria-label="Authenticator code"]');
        await ctx.cdp.fillInput('input[aria-label="Authenticator code"]', '123456');
        await ctx.cdp.clickByText('button', 'Verify and enable');
        await ctx.cdp.waitForText('REC-1111-AAAA');
        await ctx.cdp.clickByText('button', 'I saved them');

        // 2. SecurityCenter step-up -> filter -> expand details
        await ctx.cdp.clickSelector('a[href="#/app/security"]');
        await ctx.cdp.fillInput('#security-step-up', '123456');
        await ctx.cdp.clickByText('form button', 'Verify');
        await ctx.cdp.waitForText('LoginFailure');
        await ctx.cdp.clickByText('tbody button', 'View details');
        await ctx.cdp.waitForText('MindtagStudent/2.0');

        // 3. SecurityAlerts step-up -> resolve
        await ctx.cdp.clickSelector('a[href="#/app/security/alerts"]');
        await ctx.cdp.fillInput('input[aria-label="TOTP"]', '123456');
        await ctx.cdp.clickByText('form button', 'Verify TOTP');
        await ctx.cdp.waitForText('RepeatedLoginFailure');
        await ctx.cdp.clickByText('article button', 'Resolve');
        await ctx.cdp.waitForText('Resolved');

        // 4. DeviceSecurityCases -> clear case
        await ctx.cdp.clickSelector('a[href="#/app/security/devices"]');
        await ctx.cdp.waitForText('dev-uuid-1111');
        await ctx.cdp.fillInput('article textarea', 'Cleared by security review');
        await ctx.cdp.clickByText('article button', 'Clear case and restore access');
        await ctx.cdp.waitForText('No pending cases.');

        // 5. DeviceChangeRequests -> approve request
        await ctx.cdp.clickSelector('a[href="#/app/security/device-changes"]');
        await ctx.cdp.waitForText('new-device-2222');
        await ctx.cdp.fillInput('article textarea', 'Approved device binding');
        await ctx.cdp.clickByText('article button', 'Approve and move binding');
        await ctx.cdp.waitForText('No pending requests.');

        // 6. BackupCenter -> run backup
        await ctx.cdp.clickSelector('a[href="#/app/backups"]');
        await ctx.cdp.waitForText('LocalEncrypted');
        await ctx.cdp.fillInput('#step-up-code', '123456');
        await ctx.cdp.clickByText('button', 'Run backup now');
        await new Promise((r) => setTimeout(r, 200));
        assert.equal(ctx.mocks.getCalls('POST', /^\/admin\/backups\/run$/).length, 1);
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T4-04' });
      },
    },
    {
      id: 'T4-05',
      tier: 4,
      feature: 'F3+F6+F7',
      name: 'Teaching Assistant (TA) Scoped Lab/Section & Archive Isolation Journey (375x812 Dark RTL)',
      run: async (ctx) => {
        ctx.mocks.state.courses[0].schedules = [getActiveScheduleSlot()];
        await openAppRoute(ctx, '/#/app/users', { role: 'TeachingAssistant', theme: 'dark', lang: 'ar', width: 375, height: 812 });
        // Non-admin redirected to dashboard
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/dashboard'));
        await ctx.cdp.waitForText('ابدأ سيشن سكشن / لاب (QR)');
        await assertResponsiveLayout(ctx.cdp, { width: 375, height: 812, dir: 'rtl', expectShell: true });

        // Open CourseManage -> verify TA can only create Lab/Section and Lectures are read-only
        await ctx.cdp.clickByText('button', 'المجلدات والملفات');
        await ctx.cdp.waitForText('للعرض فقط');
        await ctx.cdp.clickByText('button', 'مجلد جديد');
        const folderOpts = await ctx.cdp.evalInPage(() =>
          Array.from(document.querySelectorAll('form select option')).map((o) => o.value)
        );
        assert.deepEqual(folderOpts.sort(), ['Lab', 'Section']);
        await ctx.cdp.clickByText('form button', 'إلغاء');

        // Open Archive Matrix -> verify TA isolation notice and RTL-safe scrolling
        await ctx.cdp.navigateHash(ctx.baseUrl, '/#/app/archive/course-1');
        await ctx.cdp.waitForText('سيشنات السكاشن واللابات الخاصة بيك فقط');
        await assertResponsiveLayout(ctx.cdp, {
          width: 375,
          height: 812,
          dir: 'rtl',
          expectShell: true,
          checkArchiveMatrix: true,
        });
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T4-05' });
      },
    },
    {
      id: 'T4-06',
      tier: 4,
      feature: 'F1+F2+F3+F4+F7',
      name: 'Password Recovery, Forced Password Change & Cross-Theme Persistence Journey (375x812)',
      run: async (ctx) => {
        await openAppRoute(ctx, '/#/login', { authenticated: false, theme: 'dark', lang: 'en', width: 375, height: 812 });
        // Toggle to Light & Arabic
        await ctx.cdp.clickSelector('button[type="button"]');
        await ctx.cdp.clickByText('button[type="button"]', 'مصري');
        await ctx.cdp.waitForCondition(() => document.documentElement.dir === 'rtl');
        await assertZincPalette(ctx.cdp, 'light');
        await assertTypography(ctx.cdp, 'ar');
        await assertMindtagLogo(ctx.cdp, 'light');

        // Forgot password flow in Arabic
        await ctx.cdp.clickByText('button[type="button"]', 'نسيت كلمة المرور؟');
        await ctx.cdp.fillInput('input[type="email"]', 'doctor@university.edu');
        await ctx.cdp.clickByText('button[type="submit"]', 'إرسال رمز التحقق');
        await ctx.cdp.fillInput('input[inputmode="numeric"]', '654321');
        await ctx.cdp.clickByText('button[type="submit"]', 'تأكيد الرمز');
        await ctx.cdp.fillInput('input[type="password"]', 'NewStrong1!', { index: 0 });
        await ctx.cdp.fillInput('input[type="password"]', 'NewStrong1!', { index: 1 });
        await ctx.cdp.clickByText('button[type="submit"]', 'حفظ كلمة المرور الجديدة');
        await ctx.cdp.waitForText('تم تحديث كلمة المرور بنجاح!');
        await ctx.cdp.clickByText('button[type="button"]', 'تسجيل الدخول');

        // Sign in with mustChangePassword: true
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
              accessToken: 'tok-tmp',
              refreshToken: 'ref-tmp',
            },
          },
        }));
        await ctx.cdp.fillInput('input[type="email"]', 'doctor@university.edu');
        await ctx.cdp.fillInput('input[type="password"]', 'NewStrong1!');
        await ctx.cdp.clickSelector('button[type="submit"]');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/app/settings'));

        // Change password -> logs out to /#/login while keeping theme=light & lang=ar
        await ctx.cdp.fillInput('input[type="password"]', 'NewStrong1!', { index: 0 });
        await ctx.cdp.fillInput('input[type="password"]', 'FinalPass9!', { index: 1 });
        await ctx.cdp.clickByText('button[type="submit"]', 'تغيير كلمة السر');
        await ctx.cdp.waitForCondition(() => window.location.hash.includes('/login'));

        const persistedPrefs = await ctx.cdp.evalInPage(() => ({
          theme: localStorage.getItem('mindtag_theme'),
          lang: localStorage.getItem('mindtag_lang'),
        }));
        assert.equal(persistedPrefs.theme, 'light');
        assert.equal(persistedPrefs.lang, 'ar');
        await assertZeroRuntimeErrors(ctx.cdp, { context: 'T4-06' });
      },
    },
  ];
}
