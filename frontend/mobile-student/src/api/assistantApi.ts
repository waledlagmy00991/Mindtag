import { apiClient, BASE_URL } from './client';

export interface MobileAssistantAttachment {
  url: string;
  fileName?: string | null;
  contentType?: string | null;
}

export interface MobileAssistantRichBlock {
  type:
    | 'student_profile'
    | 'student_schedule'
    | 'student_attendance_self'
    | 'student_posts'
    | 'student_materials'
    | string;
  title: string;
  data: any;
}

export interface MobilePendingAction {
  id: string;
  toolName: string;
  summaryTitle: string;
  details: Record<string, string>;
  status: string;
  expiresAt: string;
  resultMessage?: string | null;
}

export interface MobileAssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  richBlocks?: MobileAssistantRichBlock[] | null;
  pendingAction?: MobilePendingAction | null;
  attachments?: MobileAssistantAttachment[] | null;
  badgeLabel?: string | null;
}

export interface MobileAssistantContext {
  userId: string;
  fullName: string;
  preferredName?: string | null;
  role: string;
  authorizedCourseCount: number;
  authorizedCourseCodes: string[];
  activeProviderMode: string;
  suggestedPrompts: string[];
  memoryCount: number;
}

export function resolveMobileAssetUrl(rawUrl?: string | null): string {
  if (!rawUrl) return '';
  if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
  const base = BASE_URL.replace(/\/+$/, '');
  const rel = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
  return `${base}${rel}`;
}

export const mobileAssistantApi = {
  getContext: async (lang: 'ar' | 'en' = 'ar'): Promise<MobileAssistantContext> => {
    const res = await apiClient.get('/assistant/context', { params: { lang } });
    return res.data.data;
  },

  chat: async (payload: {
    message: string;
    conversationId?: string | null;
    preferredLanguage?: 'ar' | 'en';
    attachments?: MobileAssistantAttachment[];
  }) => {
    const res = await apiClient.post('/assistant/chat', payload);
    return res.data.data as {
      conversationId: string;
      userMessage: MobileAssistantMessage;
      assistantMessage: MobileAssistantMessage;
      providerUsed: string;
      updatedPreferredName?: string | null;
    };
  },

  uploadImage: async (uri: string, fileName: string, type = 'image/jpeg'): Promise<MobileAssistantAttachment> => {
    const formData = new FormData();
    formData.append('file', { uri, name: fileName, type } as any);
    const res = await apiClient.post('/assistant/attachments', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },

  confirmAction: async (actionId: string) => {
    const res = await apiClient.post(`/assistant/actions/${actionId}/confirm`);
    return res.data.data as {
      actionId: string;
      status: string;
      message: string;
      followUpMessage?: MobileAssistantMessage | null;
    };
  },

  cancelAction: async (actionId: string) => {
    const res = await apiClient.post(`/assistant/actions/${actionId}/cancel`);
    return res.data.data as {
      actionId: string;
      status: string;
      message: string;
    };
  },
};
