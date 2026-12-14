/**
 * Stateful CDP Fetch mock router for Mindtag web-doctor E2E tests.
 * Intercepts both `/<endpoint>` (vite preview PROD=true) and `/api/<endpoint>` (vite dev),
 * plus SignalR LongPolling `/hubs/session/*`.
 */

export function getActiveScheduleSlot(now = new Date()) {
  const todayIdx = (now.getDay() + 6) % 7; // Monday=0 .. Sunday=6
  const start = new Date(now.getTime() - 30 * 60 * 1000);
  const startMins = start.getHours() * 60 + start.getMinutes();
  // Ensure slot started today (if near midnight, clamp to 00:00)
  const clampedStartMins = start.getDate() === now.getDate() ? startMins : 0;
  const endMins = Math.min(23 * 60 + 55, clampedStartMins + 120);
  const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00`;
  return {
    id: 'slot-active-1',
    dayOfWeek: todayIdx,
    startTime: fmt(clampedStartMins),
    endTime: fmt(endMins),
    room: 'Hall A1',
  };
}

export function getInactiveScheduleSlot(now = new Date()) {
  const todayIdx = (now.getDay() + 6) % 7;
  const otherDay = (todayIdx + 2) % 7;
  return {
    id: 'slot-inactive-1',
    dayOfWeek: otherDay,
    startTime: '10:00:00',
    endTime: '12:00:00',
    room: 'Hall B2',
  };
}

export function makeAuthPayload(role = 'Doctor', overrides = {}) {
  const presets = {
    Doctor: {
      id: 'doc-1',
      email: 'doctor@university.edu',
      fullName: 'Dr. Ahmed Hassan',
      role: 'Doctor',
      title: 'Dr.',
      department: 'Computer Science',
      avatarUrl: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      mustChangePassword: false,
    },
    TeachingAssistant: {
      id: 'ta-1',
      email: 'ta@university.edu',
      fullName: 'Eng. Sara Mahmoud',
      role: 'TeachingAssistant',
      title: 'Eng.',
      department: 'Computer Science',
      avatarUrl: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      mustChangePassword: false,
    },
    Admin: {
      id: 'admin-1',
      email: 'admin@university.edu',
      fullName: 'System Administrator',
      role: 'Admin',
      title: 'Admin',
      department: 'Administration',
      avatarUrl: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      mustChangePassword: false,
    },
  };

  const user = { ...(presets[role] || presets.Doctor), ...overrides };
  return {
    state: {
      user,
      accessToken: 'e2e-mock-access-token',
      refreshToken: 'e2e-mock-refresh-token',
      isAuthenticated: true,
    },
    version: 0,
  };
}

export function createInitialMockState() {
  const activeSlot = getActiveScheduleSlot();
  const inactiveSlot = getInactiveScheduleSlot();

  return {
    currentUser: {
      id: 'doc-1',
      email: 'doctor@university.edu',
      fullName: 'Dr. Ahmed Hassan',
      role: 'Doctor',
      title: 'Dr.',
      department: 'Computer Science',
    },
    totpEnabled: false,
    matchingStudentCount: 42,
    courses: [
      {
        id: 'course-1',
        code: 'CS101',
        name: 'Introduction to Computer Science',
        description: 'Foundations of algorithms and programming.',
        creditHours: 3,
        isOwner: true,
        doctor: { id: 'doc-1', fullName: 'Dr. Ahmed Hassan', title: 'Dr.' },
        schedules: [activeSlot],
        staffMembers: [
          {
            userId: 'ta-1',
            fullName: 'Eng. Sara Mahmoud',
            email: 'ta@university.edu',
            role: 'TeachingAssistant',
            title: 'Eng.',
          },
        ],
      },
      {
        id: 'course-2',
        code: 'CS202',
        name: 'Data Structures & Algorithms',
        description: 'Trees, graphs, and complexity analysis.',
        creditHours: 4,
        isOwner: true,
        doctor: { id: 'doc-1', fullName: 'Dr. Ahmed Hassan', title: 'Dr.' },
        schedules: [inactiveSlot],
        staffMembers: [],
      },
    ],
    availableTas: [
      {
        id: 'ta-1',
        fullName: 'Eng. Sara Mahmoud',
        email: 'ta@university.edu',
        title: 'Eng.',
        department: 'Computer Science',
      },
      {
        id: 'ta-2',
        fullName: 'Eng. Omar Adel',
        email: 'omar.ta@university.edu',
        title: 'Eng.',
        department: 'Computer Science',
      },
    ],
    foldersByCourse: {
      'course-1': [
        {
          id: 'folder-lec-1',
          courseId: 'course-1',
          name: 'Week 1 Lecture Slides',
          folderType: 'Lecture',
          description: 'Intro slides',
          sortOrder: 1,
          isVisibleToStudents: true,
          createdAt: '2026-02-01T10:00:00Z',
          canManage: true,
          materials: [
            {
              id: 'mat-1',
              folderId: 'folder-lec-1',
              courseId: 'course-1',
              title: 'Course Syllabus Portal',
              description: 'Official syllabus link',
              fileName: null,
              fileUrl: null,
              contentType: 'link',
              fileSizeBytes: 0,
              externalUrl: 'https://example.edu/syllabus',
              isVisibleToStudents: true,
              createdAt: '2026-02-01T10:05:00Z',
            },
          ],
        },
        {
          id: 'folder-lab-1',
          courseId: 'course-1',
          name: 'Lab 1 Exercises',
          folderType: 'Lab',
          description: 'C++ Warmup',
          sortOrder: 2,
          isVisibleToStudents: true,
          createdAt: '2026-02-02T10:00:00Z',
          canManage: false,
          materials: [],
        },
      ],
    },
    courseStudents: [
      {
        id: 'stu-1',
        email: 'youssef@student.edu',
        fullName: 'Youssef Mohamed Ali',
        studentId: '20260001',
        department: 'Computer Science',
        year: 2,
        isActive: true,
      },
      {
        id: 'stu-2',
        email: 'mariam@student.edu',
        fullName: 'Mariam Khaled Ibrahim',
        studentId: '20260002',
        department: 'Computer Science',
        year: 2,
        isActive: true,
      },
    ],
    availableStudents: [
      {
        id: 'stu-3',
        email: 'karim@student.edu',
        fullName: 'Karim Tarek Samir',
        studentId: '20260003',
        facultyId: 'fac-1',
        facultyName: 'Faculty of Engineering',
        department: 'Computer Science',
        year: 2,
        sectionGroup: 'Group A',
      },
    ],
    liveAttendance: [
      {
        id: 'att-live-1',
        studentName: 'Youssef Mohamed Ali',
        studentAcademicId: '20260001',
        distance: 18,
        status: 'Present',
      },
    ],
    archive: {
      courseId: 'course-1',
      courseCode: 'CS101',
      courseName: 'Introduction to Computer Science',
      creditHours: 3,
      doctorName: 'Dr. Ahmed Hassan',
      students: [
        { id: 'stu-1', academicId: '20260001', fullName: 'Youssef Mohamed Ali' },
        { id: 'stu-2', academicId: '20260002', fullName: 'Mariam Khaled Ibrahim' },
      ],
      sessions: [
        { id: 's-1', startedAt: '2026-02-01T09:00:00Z', endedAt: '2026-02-01T11:00:00Z', sessionType: 'Lecture', hostName: 'Dr. Ahmed Hassan', hostUserId: 'doc-1' },
        { id: 's-2', startedAt: '2026-02-03T11:00:00Z', endedAt: '2026-02-03T13:00:00Z', sessionType: 'Section', hostName: 'Eng. Sara Mahmoud', hostUserId: 'ta-1' },
        { id: 's-3', startedAt: '2026-02-08T09:00:00Z', endedAt: '2026-02-08T11:00:00Z', sessionType: 'Lecture', hostName: 'Dr. Ahmed Hassan', hostUserId: 'doc-1' },
        { id: 's-4', startedAt: '2026-02-10T11:00:00Z', endedAt: '2026-02-10T13:00:00Z', sessionType: 'Section', hostName: 'Eng. Omar Adel', hostUserId: 'ta-2' },
        { id: 's-5', startedAt: '2026-02-15T09:00:00Z', endedAt: '2026-02-15T11:00:00Z', sessionType: 'Lecture', hostName: 'Dr. Ahmed Hassan', hostUserId: 'doc-1' },
      ],
      records: [
        { studentId: 'stu-1', sessionId: 's-1', status: 'Present' },
        { studentId: 'stu-1', sessionId: 's-2', status: 'Present' },
        { studentId: 'stu-1', sessionId: 's-3', status: 'Absent' },
        { studentId: 'stu-2', sessionId: 's-1', status: 'Absent' },
        { studentId: 'stu-2', sessionId: 's-2', status: 'Present' },
      ],
    },
    announcements: [
      {
        id: 'ann-1',
        isGlobal: false,
        category: 'Academic',
        showAuthorInfo: true,
        authorId: 'doc-1',
        authorName: 'Dr. Ahmed Hassan',
        authorRoleLabel: 'Doctor',
        targetFaculty: null,
        targetDepartment: null,
        targetYear: null,
        targetGroupLabel: null,
        isPinned: true,
        sortOrder: 1,
        isPublished: true,
        title: 'Welcome to CS101 Spring Term',
        body: 'Please join the official study channels and review the syllabus.',
        createdAt: '2026-02-01T09:00:00Z',
        targetCourses: [{ courseId: 'course-1', code: 'CS101', name: 'Introduction to Computer Science' }],
        mediaItems: [],
        links: [
          { id: 'lnk-1', orderIndex: 0, label: 'Join WhatsApp Group', url: 'https://chat.whatsapp.com/mockgroup' },
          { id: 'lnk-2', orderIndex: 1, label: 'Course Syllabus Portal', url: 'https://example.edu/syllabus' },
        ],
      },
    ],
    users: [
      {
        id: 'doc-1',
        email: 'doctor@university.edu',
        fullName: 'Dr. Ahmed Hassan',
        role: 'Doctor',
        isActive: true,
        department: 'Computer Science',
        title: 'Dr.',
      },
      {
        id: 'ta-1',
        email: 'ta@university.edu',
        fullName: 'Eng. Sara Mahmoud',
        role: 'TeachingAssistant',
        isActive: true,
        department: 'Computer Science',
        title: 'Eng.',
      },
      {
        id: 'stu-1',
        email: 'youssef@student.edu',
        fullName: 'Youssef Mohamed Ali',
        role: 'Student',
        isActive: true,
        department: 'Computer Science',
        year: 2,
        studentId: '20260001',
        facultyName: 'Faculty of Engineering',
        sectionGroup: 'Group A',
      },
      {
        id: 'admin-1',
        email: 'admin@university.edu',
        fullName: 'System Administrator',
        role: 'Admin',
        isActive: true,
        department: 'Administration',
        title: 'Admin',
      },
    ],
    academicTree: [
      {
        id: 'fac-1',
        name: 'Faculty of Engineering',
        code: 'ENG',
        studentCount: 120,
        years: [
          {
            id: 'yr-1',
            facultyId: 'fac-1',
            yearNumber: 2,
            name: 'Year 2',
            studentCount: 60,
            departments: [
              {
                id: 'dept-1',
                academicYearId: 'yr-1',
                name: 'Computer Science',
                code: 'CS',
                studentCount: 40,
                groups: [
                  {
                    id: 'grp-1',
                    academicDepartmentId: 'dept-1',
                    name: 'Group A',
                    studentCount: 20,
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    groupStudents: [
      {
        id: 'stu-1',
        fullName: 'Youssef Mohamed Ali',
        email: 'youssef@student.edu',
        studentId: '20260001',
        facultyName: 'Faculty of Engineering',
        year: 2,
        department: 'Computer Science',
        sectionGroup: 'Group A',
        isActive: true,
      },
    ],
    adminStats: {
      totalUsers: 1254,
      totalStudents: 1180,
      totalDoctors: 48,
      totalCourses: 36,
      activeSessions: 4,
      attendanceToday: 612,
    },
    auditEvents: [
      {
        id: 'aud-1',
        createdAt: '2026-03-01T12:00:00Z',
        action: 'LoginFailure',
        userId: 'stu-1',
        targetId: null,
        ipAddress: '197.50.10.12',
        userAgentReported: 'MindtagStudent/2.0 (Android 14)',
        isSuccess: false,
        correlationId: 'corr-101',
        route: '/auth/login',
        httpMethod: 'POST',
        statusCode: 401,
        actorRole: 'Student',
        ipProvenance: 'DirectPeer',
        metadata: JSON.stringify({ reason: 'InvalidPassword', attempts: 3 }),
        actor: {
          id: 'stu-1',
          email: 'youssef@student.edu',
          fullName: 'Youssef Mohamed Ali',
          role: 'Student',
          isActive: true,
          createdAt: '2026-01-01T00:00:00Z',
        },
      },
    ],
    securityAlerts: [
      {
        id: 'alrt-1',
        rule: 'RepeatedLoginFailure',
        severity: 'High',
        state: 'Open',
        guidance: 'Review failed login attempts and verify student account.',
        occurrenceCount: 5,
        firstOccurredAtUtc: '2026-03-01T11:50:00Z',
        lastOccurredAtUtc: '2026-03-01T12:00:00Z',
        ownerUserId: null,
        note: '',
      },
    ],
    alertHistory: {
      'alrt-1': [
        {
          id: 'ah-1',
          actorUserId: 'admin-1',
          action: 'Triggered',
          ownerUserId: null,
          note: 'Initial threshold reached',
          createdAtUtc: '2026-03-01T12:00:00Z',
        },
      ],
    },
    deviceCases: [
      {
        id: 'case-1',
        state: 'Pending',
        createdAtUtc: '2026-03-01T10:30:00Z',
        firstUser: {
          id: 'stu-1',
          email: 'youssef@student.edu',
          fullName: 'Youssef Mohamed Ali',
          role: 'Student',
          isActive: true,
          securityReviewSuspended: true,
        },
        secondUser: {
          id: 'stu-2',
          email: 'mariam@student.edu',
          fullName: 'Mariam Khaled Ibrahim',
          role: 'Student',
          isActive: true,
          securityReviewSuspended: true,
        },
        firstDeviceId: 'dev-uuid-1111',
        secondDeviceId: 'dev-uuid-1111',
        firstDeviceFingerprint: JSON.stringify({ model: 'Pixel 8', os: 'Android 14' }),
        secondDeviceFingerprint: JSON.stringify({ model: 'Pixel 8', os: 'Android 14' }),
        firstPlatform: 'Android',
        secondPlatform: 'Android',
      },
    ],
    deviceRequests: [
      {
        id: 'req-1',
        state: 'Pending',
        createdAtUtc: '2026-03-01T09:15:00Z',
        currentDeviceId: 'old-device-1111',
        newDeviceId: 'new-device-2222',
        deviceFingerprint: JSON.stringify({ model: 'iPhone 15', os: 'iOS 18' }),
        platform: 'iOS',
        user: {
          id: 'stu-3',
          fullName: 'Karim Tarek Samir',
          email: 'karim@student.edu',
          role: 'Student',
          isActive: true,
          securityReviewSuspended: false,
        },
      },
    ],
    backups: {
      enabled: true,
      provider: 'LocalEncrypted',
      providerReady: true,
      history: [
        {
          id: 'bkp-1',
          state: 'Completed',
          startedAtUtc: '2026-03-01T02:00:00Z',
          completedAtUtc: '2026-03-01T02:01:12Z',
          sha256: 'a3f4e2b1c9d87766554433221100ffeeddccbbaa99887766554433221100abcd',
        },
      ],
    },
    conversations: [
      {
        id: 'conv-1',
        title: 'CS101 Attendance Overview',
        updatedAt: '2026-03-01T12:00:00Z',
        messageCount: 2,
      },
    ],
    conversationDetails: {
      'conv-1': {
        id: 'conv-1',
        title: 'CS101 Attendance Overview',
        messages: [
          {
            id: 'msg-1',
            role: 'user',
            content: 'Show my CS101 summary',
            createdAt: '2026-03-01T12:00:00Z',
          },
          {
            id: 'msg-2',
            role: 'assistant',
            content: 'Here is the latest overview for **CS101**.',
            badgeLabel: 'Verified',
            createdAt: '2026-03-01T12:00:02Z',
            richBlocks: [],
            pendingAction: null,
          },
        ],
      },
    },
  };
}

export class MockRouter {
  constructor() {
    this.state = createInitialMockState();
    this.apiCalls = [];
    this.overrides = [];
    this.signalrQueues = new Map();
    this.signalrClosed = new Set();
    this.attachedCdp = null;
  }

  reset() {
    this.state = createInitialMockState();
    this.apiCalls = [];
    this.overrides = [];
    this.signalrQueues.clear();
    this.signalrClosed.clear();
  }

  addOverride(method, pattern, handler) {
    const entry = {
      method: method.toUpperCase(),
      regex: pattern instanceof RegExp ? pattern : new RegExp(`^${pattern}$`),
      handler,
    };
    this.overrides.unshift(entry);
    return () => {
      const idx = this.overrides.indexOf(entry);
      if (idx >= 0) this.overrides.splice(idx, 1);
    };
  }

  clearOverrides() {
    this.overrides = [];
  }

  getCalls(method, pathPattern) {
    const rx = pathPattern instanceof RegExp ? pathPattern : new RegExp(pathPattern);
    return this.apiCalls.filter(
      (c) => (!method || c.method === method.toUpperCase()) && rx.test(c.path)
    );
  }

  attach(cdp) {
    this.attachedCdp = cdp;
    cdp.on('Fetch.requestPaused', async (params) => {
      const { requestId, request } = params;
      try {
        await this._handlePausedRequest(cdp, requestId, request);
      } catch (err) {
        // Never leave a paused request hanging
        try {
          await cdp.send('Fetch.fulfillRequest', {
            requestId,
            responseCode: 500,
            responseHeaders: [{ name: 'content-type', value: 'application/json' }],
            body: Buffer.from(JSON.stringify({ error: { message: err.message } })).toString('base64'),
          });
        } catch {
          // ignore if target closed
        }
      }
    });
  }

  _isApiOrHubPath(pathname) {
    return /^(\/api)?\/(auth|users|admin|courses|sessions|attendance|announcements|notifications|assistant|academic|hubs)\b/.test(
      pathname
    );
  }

  async _handlePausedRequest(cdp, requestId, request) {
    const urlObj = new URL(request.url);
    const rawPathname = urlObj.pathname;

    if (!this._isApiOrHubPath(rawPathname)) {
      await cdp.send('Fetch.continueRequest', { requestId });
      return;
    }

    // Normalize optional `/api` prefix so both vite preview and vite dev work identically
    const apiPath = rawPathname.replace(/^\/api(?=\/)/, '');
    const method = (request.method || 'GET').toUpperCase();
    let bodyJson = null;
    if (request.postData) {
      try {
        bodyJson = JSON.parse(request.postData);
      } catch {
        bodyJson = request.postData;
      }
    }

    const callRecord = {
      method,
      path: apiPath,
      search: urlObj.search,
      query: Object.fromEntries(urlObj.searchParams.entries()),
      body: bodyJson,
      headers: request.headers || {},
    };

    // SignalR LongPolling handling
    if (apiPath.startsWith('/hubs/session')) {
      this.apiCalls.push(callRecord);
      const sigRes = await this._handleSignalR(method, apiPath, urlObj, request.postData || '');
      await this._fulfill(cdp, requestId, sigRes.status, sigRes.body, sigRes.contentType);
      return;
    }

    // Check per-test overrides first
    for (const ov of this.overrides) {
      if ((ov.method === '*' || ov.method === method) && ov.regex.test(apiPath)) {
        const res = await ov.handler({
          method,
          path: apiPath,
          query: callRecord.query,
          body: bodyJson,
          headers: callRecord.headers,
          state: this.state,
        });
        callRecord.status = res.status ?? 200;
        this.apiCalls.push(callRecord);
        await this._fulfill(cdp, requestId, callRecord.status, res.body, res.contentType);
        return;
      }
    }

    const res = this._routeDefault(method, apiPath, callRecord.query, bodyJson);
    callRecord.status = res.status ?? 200;
    this.apiCalls.push(callRecord);
    await this._fulfill(cdp, requestId, callRecord.status, res.body, res.contentType);
  }

  async _fulfill(cdp, requestId, status, body, contentType = 'application/json') {
    const bodyStr =
      body === undefined || body === null
        ? ''
        : typeof body === 'string'
          ? body
          : JSON.stringify(body);
    await cdp.send('Fetch.fulfillRequest', {
      requestId,
      responseCode: status,
      responseHeaders: [
        { name: 'content-type', value: contentType },
        { name: 'cache-control', value: 'no-store' },
      ],
      body: Buffer.from(bodyStr, 'utf8').toString('base64'),
    });
  }

  async _handleSignalR(method, apiPath, urlObj, rawBody) {
    if (apiPath === '/hubs/session/negotiate' && method === 'POST') {
      const id = 'mock-conn-1';
      this.signalrQueues.set(id, []);
      this.signalrClosed.delete(id);
      return {
        status: 200,
        contentType: 'application/json',
        body: {
          negotiateVersion: 1,
          connectionId: id,
          connectionToken: id,
          availableTransports: [
            { transport: 'LongPolling', transferFormats: ['Text', 'Binary'] },
          ],
        },
      };
    }

    const connId = urlObj.searchParams.get('id') || 'mock-conn-1';
    if (!this.signalrQueues.has(connId)) {
      this.signalrQueues.set(connId, []);
    }

    if (method === 'POST') {
      const messages = rawBody.split('\u001e').filter(Boolean);
      const q = this.signalrQueues.get(connId);
      for (const m of messages) {
        try {
          const parsed = JSON.parse(m);
          if (parsed.protocol) {
            // SignalR handshake response
            q.push('{}\u001e');
          } else if (parsed.type === 1 && parsed.invocationId !== undefined) {
            // Invocation completion (e.g. JoinSession)
            q.push(JSON.stringify({ type: 3, invocationId: parsed.invocationId }) + '\u001e');
          }
        } catch {
          // ignore
        }
      }
      return { status: 200, contentType: 'text/plain', body: '' };
    }

    if (method === 'DELETE') {
      this.signalrClosed.add(connId);
      return { status: 200, contentType: 'text/plain', body: '' };
    }

    if (method === 'GET') {
      if (this.signalrClosed.has(connId)) {
        return { status: 204, contentType: 'text/plain', body: '' };
      }
      const q = this.signalrQueues.get(connId);
      if (q && q.length > 0) {
        const msg = q.shift();
        return { status: 200, contentType: 'application/octet-stream', body: msg };
      }
      // Initial connect poll or keepalive poll
      if (!this.signalrQueues.get(`${connId}:connected`)) {
        this.signalrQueues.set(`${connId}:connected`, true);
        return { status: 200, contentType: 'text/plain', body: '' };
      }
      await new Promise((r) => setTimeout(r, 900));
      if (this.signalrClosed.has(connId)) {
        return { status: 204, contentType: 'text/plain', body: '' };
      }
      const delayedMsg = q && q.length > 0 ? q.shift() : '{"type":6}\u001e';
      return { status: 200, contentType: 'application/octet-stream', body: delayedMsg };
    }

    return { status: 200, contentType: 'text/plain', body: '' };
  }

  _routeDefault(method, path, query, body) {
    const s = this.state;

    // A. Auth & TOTP
    if (method === 'POST' && path === '/auth/login') {
      const email = String(body?.email || '').toLowerCase();
      const role = email.includes('admin')
        ? 'Admin'
        : email.includes('ta')
          ? 'TeachingAssistant'
          : 'Doctor';
      const payload = makeAuthPayload(role, { email: body?.email || 'doctor@university.edu' });
      s.currentUser = { ...payload.state.user };
      return { status: 200, body: { data: { user: payload.state.user, accessToken: payload.state.accessToken, refreshToken: payload.state.refreshToken } } };
    }
    if (method === 'POST' && path === '/auth/refresh') {
      return { status: 200, body: { data: { accessToken: 'e2e-refreshed-access', refreshToken: 'e2e-refreshed-refresh' } } };
    }
    if (method === 'POST' && path === '/auth/forgot-password') {
      return { status: 200, body: { data: { sent: true } } };
    }
    if (method === 'POST' && path === '/auth/verify-reset-code') {
      return { status: 200, body: { data: { resetToken: 'mock-reset-token-123' } } };
    }
    if (method === 'POST' && path === '/auth/reset-password') {
      return { status: 200, body: { data: { reset: true } } };
    }
    if (method === 'GET' && path === '/auth/totp/status') {
      return { status: 200, body: { data: { enabled: s.totpEnabled } } };
    }
    if (method === 'POST' && path === '/auth/totp/enroll') {
      return { status: 200, body: { data: { secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP' } } };
    }
    if (method === 'POST' && path === '/auth/totp/confirm') {
      s.totpEnabled = true;
      return { status: 200, body: { data: { recoveryCodes: ['REC-1111-AAAA', 'REC-2222-BBBB', 'REC-3333-CCCC', 'REC-4444-DDDD'] } } };
    }
    if (method === 'POST' && path === '/auth/totp/disable') {
      s.totpEnabled = false;
      return { status: 200, body: { data: { enabled: false } } };
    }
    if (method === 'POST' && path === '/auth/totp/step-up') {
      return { status: 200, body: { data: { verified: true } } };
    }

    // B. Users & Profile
    if (method === 'GET' && path === '/users/me') {
      return { status: 200, body: { data: s.currentUser } };
    }
    if (method === 'PATCH' && path === '/users/me') {
      s.currentUser = { ...s.currentUser, ...body };
      return { status: 200, body: { data: s.currentUser } };
    }
    if (method === 'PATCH' && path === '/users/me/password') {
      return { status: 200, body: { data: { updated: true } } };
    }
    if (method === 'GET' && path === '/admin/users') {
      let items = [...s.users];
      if (query.role) items = items.filter((u) => u.role === query.role);
      if (query.search) {
        const q = query.search.toLowerCase();
        items = items.filter(
          (u) =>
            u.fullName.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q) ||
            (u.studentId || '').toLowerCase().includes(q)
        );
      }
      if (query.facultyId) {
        const fac = s.academicTree.find((f) => f.id === query.facultyId);
        if (fac) items = items.filter((u) => u.facultyName === fac.name);
      }
      if (query.department) items = items.filter((u) => u.department === query.department);
      if (query.year) items = items.filter((u) => String(u.year) === String(query.year));
      if (query.groupId) {
        for (const fac of s.academicTree) {
          for (const yr of fac.years) {
            for (const dept of yr.departments) {
              const grp = dept.groups.find((g) => g.id === query.groupId);
              if (grp) items = items.filter((u) => u.sectionGroup === grp.name);
            }
          }
        }
      }
      return { status: 200, body: { data: { items, total: items.length } } };
    }
    if (method === 'POST' && path === '/admin/users') {
      const created = {
        id: `u-${Date.now()}`,
        email: body.email,
        fullName: body.fullName,
        role: body.role || 'Student',
        isActive: true,
        department: body.department || 'Computer Science',
        year: body.year,
        studentId: body.studentId,
        facultyName: body.facultyName,
        sectionGroup: body.sectionGroup,
        title: body.title,
      };
      s.users.unshift(created);
      return { status: 200, body: { data: created } };
    }
    if (method === 'POST' && path === '/admin/users/import') {
      const count = Array.isArray(body?.users) ? body.users.length : 1;
      return {
        status: 200,
        body: {
          data: {
            totalRows: count,
            createdCount: count,
            updatedCount: 0,
            enrolledCount: body?.courseId ? count : 0,
            failedCount: 0,
            temporaryCredentials: [],
            errors: [],
          },
        },
      };
    }
    const userStatusMatch = path.match(/^\/users\/([^/]+)\/status$/);
    if (method === 'PATCH' && userStatusMatch) {
      const user = s.users.find((u) => u.id === userStatusMatch[1]);
      if (user) user.isActive = Boolean(body?.isActive);
      return { status: 200, body: { data: { id: userStatusMatch[1], isActive: Boolean(body?.isActive) } } };
    }

    // C. Courses & CourseManage
    if (method === 'GET' && path === '/courses/my-staff-courses') {
      return { status: 200, body: { data: { items: s.courses } } };
    }
    if (method === 'GET' && path === '/courses/available-tas') {
      return { status: 200, body: { data: s.availableTas } };
    }
    if (method === 'GET' && path === '/courses') {
      let items = [...s.courses];
      if (query.search) {
        const q = query.search.toLowerCase();
        items = items.filter((c) => c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q));
      }
      return { status: 200, body: { data: { items, total: items.length } } };
    }
    if (method === 'POST' && path === '/courses') {
      const newCourse = {
        id: `course-${Date.now()}`,
        code: (body?.code || 'CS303').toUpperCase(),
        name: body?.name || 'New Course',
        description: body?.description || '',
        creditHours: body?.creditHours || 3,
        isOwner: true,
        doctor: { id: body?.doctorId || 'doc-1', fullName: 'Dr. Ahmed Hassan', title: 'Dr.' },
        schedules: (body?.schedules || []).map((sl, idx) => ({ id: `slot-${Date.now()}-${idx}`, ...sl })),
        staffMembers: [],
      };
      s.courses.push(newCourse);
      return { status: 200, body: { data: newCourse } };
    }

    const courseMatch = path.match(/^\/courses\/([^/]+)$/);
    if (courseMatch) {
      const cId = courseMatch[1];
      if (method === 'GET') {
        const found = s.courses.find((c) => c.id === cId) || s.courses[0];
        return { status: 200, body: { data: found } };
      }
      if (method === 'PATCH') {
        const found = s.courses.find((c) => c.id === cId);
        if (found) {
          Object.assign(found, {
            name: body?.name ?? found.name,
            creditHours: body?.creditHours ?? found.creditHours,
            description: body?.description ?? found.description,
            schedules: body?.schedules
              ? body.schedules.map((sl, idx) => ({ id: `slot-${idx}`, ...sl }))
              : found.schedules,
          });
        }
        return { status: 200, body: { data: found || { id: cId } } };
      }
      if (method === 'DELETE') {
        s.courses = s.courses.filter((c) => c.id !== cId);
        return { status: 200, body: { data: { deleted: true } } };
      }
    }

    const foldersMatch = path.match(/^\/courses\/([^/]+)\/folders$/);
    if (foldersMatch) {
      const cId = foldersMatch[1];
      if (!s.foldersByCourse[cId]) s.foldersByCourse[cId] = [...(s.foldersByCourse['course-1'] || [])];
      if (method === 'GET') return { status: 200, body: { data: s.foldersByCourse[cId] } };
      if (method === 'POST') {
        const nf = {
          id: `folder-${Date.now()}`,
          courseId: cId,
          name: body?.name || 'New Folder',
          folderType: body?.folderType || 'Lecture',
          description: body?.description || '',
          sortOrder: s.foldersByCourse[cId].length + 1,
          isVisibleToStudents: body?.isVisibleToStudents ?? true,
          createdAt: new Date().toISOString(),
          canManage: true,
          materials: [],
        };
        s.foldersByCourse[cId].push(nf);
        return { status: 200, body: { data: nf } };
      }
    }

    const folderItemMatch = path.match(/^\/courses\/([^/]+)\/folders\/([^/]+)$/);
    if (folderItemMatch) {
      const [, cId, fId] = folderItemMatch;
      const list = s.foldersByCourse[cId] || [];
      if (method === 'PATCH') {
        const f = list.find((x) => x.id === fId);
        if (f && body?.isVisibleToStudents !== undefined) f.isVisibleToStudents = body.isVisibleToStudents;
        return { status: 200, body: { data: f || { id: fId } } };
      }
      if (method === 'DELETE') {
        s.foldersByCourse[cId] = list.filter((x) => x.id !== fId);
        return { status: 200, body: { data: { deleted: true } } };
      }
    }

    const materialsPostMatch = path.match(/^\/courses\/([^/]+)\/folders\/([^/]+)\/materials$/);
    if (method === 'POST' && materialsPostMatch) {
      const [, cId, fId] = materialsPostMatch;
      const list = s.foldersByCourse[cId] || s.foldersByCourse['course-1'] || [];
      const folder = list.find((x) => x.id === fId);
      const mat = {
        id: `mat-${Date.now()}`,
        folderId: fId,
        courseId: cId,
        title: body?.title || 'Uploaded Material',
        description: '',
        fileName: null,
        fileUrl: null,
        contentType: 'link',
        fileSizeBytes: 0,
        externalUrl: body?.externalUrl || 'https://example.edu/resource',
        isVisibleToStudents: true,
        createdAt: new Date().toISOString(),
      };
      if (folder) folder.materials.push(mat);
      return { status: 200, body: { data: mat } };
    }

    const materialPatchDel = path.match(/^\/courses\/([^/]+)\/materials\/([^/]+)$/);
    if (materialPatchDel) {
      return { status: 200, body: { data: { id: materialPatchDel[2], deleted: method === 'DELETE' } } };
    }

    const courseStudentsMatch = path.match(/^\/courses\/([^/]+)\/students$/);
    if (method === 'GET' && courseStudentsMatch) {
      return { status: 200, body: { data: s.courseStudents } };
    }
    const availStudentsMatch = path.match(/^\/courses\/([^/]+)\/available-students$/);
    if (method === 'GET' && availStudentsMatch) {
      let items = [...s.availableStudents];
      if (query.search) {
        const q = query.search.toLowerCase();
        items = items.filter((st) => st.fullName.toLowerCase().includes(q) || st.studentId.includes(q));
      }
      return {
        status: 200,
        body: {
          data: {
            items,
            total: items.length,
            detectedFacultyId: 'fac-1',
            detectedFacultyName: 'Faculty of Engineering',
          },
        },
      };
    }
    const enrollExistingMatch = path.match(/^\/courses\/([^/]+)\/students\/enroll-existing$/);
    if (method === 'POST' && enrollExistingMatch) {
      const ids = Array.isArray(body?.studentIds) ? body.studentIds : [];
      for (const sid of ids) {
        const found = s.availableStudents.find((x) => x.id === sid);
        if (found) {
          s.courseStudents.push({ ...found, isActive: true });
          s.availableStudents = s.availableStudents.filter((x) => x.id !== sid);
        }
      }
      return { status: 200, body: { data: { enrolledCount: ids.length } } };
    }
    const enrollImportMatch = path.match(/^\/courses\/([^/]+)\/students\/import$/);
    if (method === 'POST' && enrollImportMatch) {
      const rows = Array.isArray(body?.students) ? body.students : [];
      return {
        status: 200,
        body: {
          data: {
            totalRows: rows.length,
            createdCount: rows.length,
            updatedCount: 0,
            linkedExistingCount: 0,
            enrolledCount: rows.length,
            alreadyEnrolledCount: 0,
            failedCount: 0,
            temporaryCredentials: [],
            errors: [],
          },
        },
      };
    }
    const enrollManualMatch = path.match(/^\/courses\/([^/]+)\/students\/enroll-manual$/);
    if (method === 'POST' && enrollManualMatch) {
      const stu = {
        id: `stu-${Date.now()}`,
        email: body?.email || 'manual@student.edu',
        fullName: body?.fullName || 'Manual Student',
        studentId: body?.studentId || '20269999',
        department: 'Computer Science',
        year: 1,
        isActive: true,
      };
      s.courseStudents.push(stu);
      return { status: 200, body: { data: { temporaryCredentials: [{ email: stu.email, password: 'TempPassword1!' }] } } };
    }
    const delStudentMatch = path.match(/^\/courses\/([^/]+)\/students\/([^/]+)$/);
    if (method === 'DELETE' && delStudentMatch) {
      s.courseStudents = s.courseStudents.filter((x) => x.id !== delStudentMatch[2]);
      return { status: 200, body: { data: { deleted: true } } };
    }

    const schedPostMatch = path.match(/^\/courses\/([^/]+)\/schedule$/);
    if (method === 'POST' && schedPostMatch) {
      const course = s.courses.find((c) => c.id === schedPostMatch[1]);
      const slot = { id: `slot-${Date.now()}`, ...body };
      if (course) course.schedules = [...(course.schedules || []), slot];
      return { status: 200, body: { data: slot } };
    }
    const schedDelMatch = path.match(/^\/courses\/([^/]+)\/schedule\/([^/]+)$/);
    if (method === 'DELETE' && schedDelMatch) {
      const course = s.courses.find((c) => c.id === schedDelMatch[1]);
      if (course) course.schedules = (course.schedules || []).filter((sl) => sl.id !== schedDelMatch[2]);
      return { status: 200, body: { data: { deleted: true } } };
    }

    const staffListMatch = path.match(/^\/courses\/([^/]+)\/staff$/);
    if (staffListMatch) {
      const course = s.courses.find((c) => c.id === staffListMatch[1]) || s.courses[0];
      if (method === 'GET') return { status: 200, body: { data: course.staffMembers || [] } };
      if (method === 'POST') {
        const ta = s.availableTas.find((t) => t.id === body?.userId || t.email === body?.email) || s.availableTas[1];
        if (ta && !course.staffMembers.some((m) => m.userId === ta.id)) {
          course.staffMembers.push({
            userId: ta.id,
            fullName: ta.fullName,
            email: ta.email,
            role: 'TeachingAssistant',
            title: ta.title,
          });
        }
        return { status: 200, body: { data: { assigned: true } } };
      }
    }
    const staffDelMatch = path.match(/^\/courses\/([^/]+)\/staff\/([^/]+)$/);
    if (method === 'DELETE' && staffDelMatch) {
      const course = s.courses.find((c) => c.id === staffDelMatch[1]);
      if (course) course.staffMembers = (course.staffMembers || []).filter((m) => m.userId !== staffDelMatch[2]);
      return { status: 200, body: { data: { deleted: true } } };
    }

    const archiveMatch = path.match(/^\/courses\/([^/]+)\/attendance-archive$/);
    if (method === 'GET' && archiveMatch) {
      return { status: 200, body: { data: s.archive } };
    }
    if (method === 'POST' && path === '/attendance/toggle') {
      const { studentId, sessionId, status: newStatus } = body || {};
      const existing = s.archive.records.find((r) => r.studentId === studentId && r.sessionId === sessionId);
      if (existing) existing.status = newStatus;
      else s.archive.records.push({ studentId, sessionId, status: newStatus });
      return { status: 200, body: { data: { status: newStatus } } };
    }

    // D. Live Sessions
    if (method === 'POST' && path === '/sessions') {
      // Dashboard.tsx:197 calls JSON.parse(responseBody.data)
      return { status: 200, body: { data: JSON.stringify({ sessionId: 'sess-live-1' }) } };
    }
    const qrMatch = path.match(/^\/sessions\/([^/]+)\/qr$/);
    if (method === 'GET' && qrMatch) {
      return {
        status: 200,
        body: { token: `MINDTAG:${qrMatch[1]}:SIG2026`, expiresAt: new Date(Date.now() + 5000).toISOString() },
      };
    }
    const liveAttMatch = path.match(/^\/sessions\/([^/]+)\/attendance$/);
    if (method === 'GET' && liveAttMatch) {
      return { status: 200, body: { data: s.liveAttendance } };
    }
    const endSessMatch = path.match(/^\/sessions\/([^/]+)\/end$/);
    if (method === 'PATCH' && endSessMatch) {
      return { status: 200, body: { data: { ended: true } } };
    }

    // E. Announcements & Notifications
    if (method === 'POST' && path === '/announcements/audience-preview') {
      return {
        status: 200,
        body: {
          data: {
            faculties: ['Faculty of Engineering'],
            departments: ['Computer Science'],
            years: [1, 2, 3, 4],
            groups: ['Group A', 'Group B'],
            matchingStudentCount: s.matchingStudentCount,
          },
        },
      };
    }
    if (method === 'GET' && path === '/announcements/manage') {
      let items = [...s.announcements];
      if (query.category && query.category !== 'All') {
        items = items.filter((p) => p.category === query.category);
      }
      return { status: 200, body: { data: { items } } };
    }
    if (method === 'POST' && path === '/announcements') {
      const post = {
        id: `ann-${Date.now()}`,
        isGlobal: Boolean(body?.isGlobal),
        category: body?.category || 'General',
        showAuthorInfo: body?.showAuthorInfo ?? true,
        authorId: s.currentUser.id,
        authorName: s.currentUser.fullName,
        authorRoleLabel: s.currentUser.role,
        targetFaculty: body?.targetFaculty || null,
        targetDepartment: body?.targetDepartment || null,
        targetYear: body?.targetYear || null,
        targetGroupLabel: body?.targetGroupLabel || null,
        isPinned: Boolean(body?.isPinned),
        sortOrder: body?.sortOrder ?? 10,
        isPublished: body?.isPublished ?? true,
        title: body?.title || 'New Announcement',
        body: body?.body || '',
        createdAt: new Date().toISOString(),
        targetCourses: s.courses.slice(0, 1).map((c) => ({ courseId: c.id, code: c.code, name: c.name })),
        mediaItems: body?.mediaItems || [],
        links: (body?.links || []).map((l, idx) => ({ id: `lnk-${Date.now()}-${idx}`, orderIndex: idx, ...l })),
      };
      s.announcements.unshift(post);
      return { status: 200, body: { data: { id: post.id } } };
    }
    if (method === 'POST' && path === '/announcements/media') {
      return { status: 200, body: { data: [{ url: '/uploads/mock.png', fileName: 'mock.png', contentType: 'image/png', fileSizeBytes: 1024 }] } };
    }
    if (method === 'PATCH' && path === '/announcements/reorder') {
      return { status: 200, body: { data: { reordered: true } } };
    }
    const pinMatch = path.match(/^\/announcements\/([^/]+)\/pin$/);
    if (method === 'PATCH' && pinMatch) {
      const p = s.announcements.find((x) => x.id === pinMatch[1]);
      if (p) p.isPinned = !p.isPinned;
      return { status: 200, body: { data: { id: pinMatch[1], isPinned: p?.isPinned ?? true } } };
    }
    const annItemMatch = path.match(/^\/announcements\/([^/]+)$/);
    if (annItemMatch) {
      if (method === 'PATCH') {
        const p = s.announcements.find((x) => x.id === annItemMatch[1]);
        if (p) Object.assign(p, body || {});
        return { status: 200, body: { data: { id: annItemMatch[1] } } };
      }
      if (method === 'DELETE') {
        s.announcements = s.announcements.filter((x) => x.id !== annItemMatch[1]);
        return { status: 200, body: { data: { deleted: true } } };
      }
    }
    if (method === 'POST' && path === '/notifications/send') {
      return { status: 200, body: { data: { recipientCount: s.matchingStudentCount } } };
    }

    // F. AI Copilot Assistant
    if (method === 'GET' && path === '/assistant/context') {
      return {
        status: 200,
        body: {
          data: {
            userId: s.currentUser.id,
            fullName: s.currentUser.fullName,
            preferredName: s.currentUser.fullName,
            role: s.currentUser.role,
            authorizedCourseCount: s.courses.length,
            authorizedCourseCodes: s.courses.map((c) => c.code),
            activeProviderMode: 'Local',
            suggestedPrompts:
              query.lang === 'ar'
                ? ['عرض الطلاب المعرضين للخطر', 'ملخص حضور CS101']
                : ['Show at-risk students', 'Summarize CS101 attendance'],
            memoryCount: 1,
          },
        },
      };
    }
    if (method === 'GET' && path === '/assistant/memory') {
      return {
        status: 200,
        body: {
          data: {
            preferredName: s.currentUser.fullName,
            notes: [{ id: 'mem-1', text: 'Focus on early warning attendance alerts.' }],
            recentTopics: ['CS101 Attendance'],
          },
        },
      };
    }
    if (method === 'DELETE' && path === '/assistant/memory') {
      return { status: 200, body: { data: { cleared: true } } };
    }
    if (method === 'GET' && path === '/assistant/conversations') {
      return { status: 200, body: { data: s.conversations } };
    }
    const convMatch = path.match(/^\/assistant\/conversations\/([^/]+)$/);
    if (convMatch) {
      if (method === 'GET') {
        return {
          status: 200,
          body: {
            data: s.conversationDetails[convMatch[1]] || {
              id: convMatch[1],
              title: 'Conversation',
              messages: [],
            },
          },
        };
      }
      if (method === 'DELETE') {
        s.conversations = s.conversations.filter((c) => c.id !== convMatch[1]);
        return { status: 200, body: { data: { deleted: true } } };
      }
    }
    if (method === 'POST' && path === '/assistant/attachments') {
      return { status: 200, body: { data: { url: '/uploads/att.png', fileName: 'att.png', contentType: 'image/png' } } };
    }
    if (method === 'POST' && path === '/assistant/chat') {
      const convId = body?.conversationId || 'conv-1';
      const prompt = String(body?.message || '');
      const nowIso = new Date().toISOString();
      const userMessage = { id: `u-${Date.now()}`, role: 'user', content: prompt, createdAt: nowIso };
      const assistantMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: `Analyzed request: **${prompt}**`,
        badgeLabel: 'CS101',
        createdAt: nowIso,
        richBlocks: [
          {
            type: 'course_list',
            title: 'Authorized Courses',
            data: s.courses.slice(0, 1).map((c) => ({
              id: c.id,
              code: c.code,
              name: c.name,
              enrolledStudents: s.courseStudents.length,
              totalSessions: 5,
              schedules: [],
            })),
          },
          {
            type: 'at_risk_list',
            title: 'At-Risk Students',
            data: [
              {
                studentName: 'Mariam Khaled Ibrahim',
                courseCode: 'CS101',
                studentId: '20260002',
                missedCount: 3,
                absenceLimit: 4,
                status: 'Danger',
              },
            ],
          },
        ],
        pendingAction: {
          id: 'act-1',
          summaryTitle: 'Send Absence Warning to CS101',
          status: 'Pending',
          details: { Course: 'CS101', Recipients: '1 student' },
        },
      };
      return {
        status: 200,
        body: {
          data: {
            conversationId: convId,
            userMessage,
            assistantMessage,
            providerUsed: 'Local',
            updatedPreferredName: null,
          },
        },
      };
    }
    const actDecisionMatch = path.match(/^\/assistant\/actions\/([^/]+)\/(confirm|cancel)$/);
    if (method === 'POST' && actDecisionMatch) {
      const isConfirm = actDecisionMatch[2] === 'confirm';
      return {
        status: 200,
        body: {
          data: {
            actionId: actDecisionMatch[1],
            status: isConfirm ? 'Confirmed' : 'Cancelled',
            message: isConfirm ? 'Warning sent to 1 student.' : 'Action cancelled.',
            followUpMessage: null,
          },
        },
      };
    }
    if (method === 'POST' && path === '/assistant/provider-config') {
      return { status: 200, body: { data: { configured: true } } };
    }

    // G. Academic Structure
    if (method === 'GET' && path === '/academic/tree') {
      return { status: 200, body: { data: s.academicTree } };
    }
    if (method === 'POST' && path === '/academic/faculties') {
      const id = `fac-${Date.now()}`;
      s.academicTree.push({
        id,
        name: body?.name || 'New Faculty',
        code: body?.code || 'NEW',
        studentCount: 0,
        years: body?.autoCreateYears
          ? [1, 2, 3, 4].map((n) => ({
              id: `yr-${id}-${n}`,
              facultyId: id,
              yearNumber: n,
              name: `Year ${n}`,
              studentCount: 0,
              departments: [],
            }))
          : [],
      });
      return { status: 200, body: { data: { id } } };
    }
    const addYearMatch = path.match(/^\/academic\/faculties\/([^/]+)\/years$/);
    if (method === 'POST' && addYearMatch) {
      const fac = s.academicTree.find((f) => f.id === addYearMatch[1]);
      const id = `yr-${Date.now()}`;
      if (fac) {
        fac.years.push({
          id,
          facultyId: fac.id,
          yearNumber: body?.yearNumber || 1,
          name: body?.name || `Year ${body?.yearNumber || 1}`,
          studentCount: 0,
          departments: [],
        });
      }
      return { status: 200, body: { data: { id } } };
    }
    const addDeptMatch = path.match(/^\/academic\/years\/([^/]+)\/departments$/);
    if (method === 'POST' && addDeptMatch) {
      const id = `dept-${Date.now()}`;
      for (const fac of s.academicTree) {
        const yr = fac.years.find((y) => y.id === addDeptMatch[1]);
        if (yr) {
          yr.departments.push({
            id,
            academicYearId: yr.id,
            name: body?.name || 'New Dept',
            code: body?.code || 'ND',
            studentCount: 0,
            groups: [],
          });
        }
      }
      return { status: 200, body: { data: { id } } };
    }
    const addGroupMatch = path.match(/^\/academic\/departments\/([^/]+)\/groups$/);
    if (method === 'POST' && addGroupMatch) {
      const id = `grp-${Date.now()}`;
      for (const fac of s.academicTree) {
        for (const yr of fac.years) {
          const dept = yr.departments.find((d) => d.id === addGroupMatch[1]);
          if (dept) {
            dept.groups.push({ id, academicDepartmentId: dept.id, name: body?.name || 'Group B', studentCount: 0 });
          }
        }
      }
      return { status: 200, body: { data: { id } } };
    }
    const delAcadMatch = path.match(/^\/academic\/(faculties|years|departments|groups)\/([^/]+)$/);
    if (method === 'DELETE' && delAcadMatch) {
      const [, type, targetId] = delAcadMatch;
      if (type === 'faculties') s.academicTree = s.academicTree.filter((f) => f.id !== targetId);
      else if (type === 'years') s.academicTree.forEach((f) => { f.years = f.years.filter((y) => y.id !== targetId); });
      else if (type === 'departments') s.academicTree.forEach((f) => f.years.forEach((y) => { y.departments = y.departments.filter((d) => d.id !== targetId); }));
      else if (type === 'groups') s.academicTree.forEach((f) => f.years.forEach((y) => y.departments.forEach((d) => { d.groups = d.groups.filter((g) => g.id !== targetId); })));
      return { status: 200, body: { data: { deleted: true } } };
    }
    const grpStudentsMatch = path.match(/^\/academic\/groups\/([^/]+)\/students$/);
    if (method === 'GET' && grpStudentsMatch) {
      return { status: 200, body: { data: s.groupStudents } };
    }
    const grpImportMatch = path.match(/^\/academic\/groups\/([^/]+)\/import-students$/);
    if (method === 'POST' && grpImportMatch) {
      const rows = Array.isArray(body?.students) ? body.students : [];
      for (const r of rows) {
        s.groupStudents.push({
          id: `stu-${Date.now()}`,
          fullName: r.fullName || 'Imported Student',
          email: r.email || 'imported@student.edu',
          studentId: r.studentId || '20268888',
          facultyName: 'Faculty of Engineering',
          year: 2,
          department: 'Computer Science',
          sectionGroup: 'Group A',
          isActive: true,
        });
      }
      return {
        status: 200,
        body: {
          data: {
            totalRows: rows.length || 1,
            createdCount: rows.length || 1,
            updatedCount: 0,
            enrolledCount: rows.length || 1,
            failedCount: 0,
            facultyName: 'Faculty of Engineering',
            yearNumber: 2,
            departmentName: 'Computer Science',
            groupName: 'Group A',
            temporaryCredentials: [],
            importedStudents: [],
            errors: [],
          },
        },
      };
    }

    // H. Admin Stats, Security & Backups
    if (method === 'GET' && path === '/admin/stats') {
      return { status: 200, body: { data: s.adminStats } };
    }
    if (method === 'GET' && path === '/admin/security/audit') {
      let items = [...s.auditEvents];
      if (query.action) items = items.filter((e) => e.action === query.action);
      return { status: 200, body: { data: { items, total: items.length } } };
    }
    if (method === 'GET' && path === '/admin/security/audit/export') {
      return {
        status: 200,
        contentType: 'text/csv;charset=utf-8',
        body: 'id,action,createdAt,isSuccess\naud-1,LoginFailure,2026-03-01T12:00:00Z,false\n',
      };
    }
    if (method === 'GET' && path === '/admin/security/alerts') {
      return { status: 200, body: { data: s.securityAlerts } };
    }
    const alertActMatch = path.match(/^\/admin\/security\/alerts\/([^/]+)\/(acknowledge|assign|resolve)$/);
    if (method === 'POST' && alertActMatch) {
      const [, id, actName] = alertActMatch;
      const alert = s.securityAlerts.find((a) => a.id === id);
      if (alert) {
        alert.state = actName === 'resolve' ? 'Resolved' : actName === 'assign' ? 'Assigned' : 'Acknowledged';
      }
      s.alertHistory[id] = s.alertHistory[id] || [];
      s.alertHistory[id].push({
        id: `ah-${Date.now()}`,
        actorUserId: 'admin-1',
        action: actName,
        ownerUserId: 'admin-1',
        note: body?.note || '',
        createdAtUtc: new Date().toISOString(),
      });
      return { status: 200, body: { data: { updated: true } } };
    }
    const alertHistMatch = path.match(/^\/admin\/security\/alerts\/([^/]+)\/history$/);
    if (method === 'GET' && alertHistMatch) {
      return { status: 200, body: { data: s.alertHistory[alertHistMatch[1]] || [] } };
    }
    if (method === 'GET' && path === '/admin/security/device-cases') {
      return { status: 200, body: { data: { items: s.deviceCases } } };
    }
    const devCaseRevMatch = path.match(/^\/admin\/security\/device-cases\/([^/]+)\/review$/);
    if (method === 'POST' && devCaseRevMatch) {
      s.deviceCases = s.deviceCases.filter((c) => c.id !== devCaseRevMatch[1]);
      return { status: 200, body: { data: { reviewed: true } } };
    }
    if (method === 'GET' && path === '/admin/security/device-reset-requests') {
      return { status: 200, body: { data: { items: s.deviceRequests } } };
    }
    const devReqRevMatch = path.match(/^\/admin\/security\/device-reset-requests\/([^/]+)\/review$/);
    if (method === 'POST' && devReqRevMatch) {
      s.deviceRequests = s.deviceRequests.filter((r) => r.id !== devReqRevMatch[1]);
      return { status: 200, body: { data: { reviewed: true } } };
    }
    if (method === 'GET' && path === '/admin/backups') {
      return { status: 200, body: { data: s.backups } };
    }
    if (method === 'POST' && path === '/admin/backups/run') {
      const job = {
        id: `bkp-${Date.now()}`,
        state: 'Completed',
        startedAtUtc: new Date().toISOString(),
        completedAtUtc: new Date().toISOString(),
        sha256: 'deadbeef1234567890abcdef1234567890abcdef1234567890abcdef12345678',
      };
      s.backups.history.unshift(job);
      return { status: 200, body: { data: { id: job.id, state: job.state } } };
    }

    return {
      status: 404,
      body: { error: { code: 'MOCK_NOT_FOUND', message: `Unmocked endpoint: ${method} ${path}` } },
    };
  }
}
