import { apiClient } from './client';

export interface AssistantAttachment {
  url: string;
  fileName?: string | null;
  contentType?: string | null;
  base64Data?: string | null;
}

export interface AssistantRichBlock {
  type:
    | 'student_attendance'
    | 'student_list'
    | 'at_risk_list'
    | 'course_list'
    | 'course_overview'
    | 'staff_list'
    | 'academic_structure'
    | 'announcements_list'
    | 'stats_grid'
    | string;
  title: string;
  data: unknown;
}

export interface PendingActionCard {
  id: string;
  toolName: string;
  summaryTitle: string;
  details: Record<string, string>;
  status: 'Pending' | 'Confirmed' | 'Cancelled' | 'Expired' | string;
  expiresAt: string;
  resultMessage?: string | null;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  richBlocks?: AssistantRichBlock[] | null;
  pendingAction?: PendingActionCard | null;
  attachments?: AssistantAttachment[] | null;
  badgeLabel?: string | null;
}

export interface AssistantConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
  messageCount: number;
}

export interface AssistantMemoryInfo {
  preferredName?: string | null;
  notes: string[];
  recentTopics: string[];
}

export interface AssistantContextInfo {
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

export function resolveAssistantAssetUrl(rawUrl?: string | null): string {
  if (!rawUrl) return '';
  if (/^(https?:|data:|blob:)/i.test(rawUrl)) return rawUrl;
  const prefix = import.meta.env.PROD ? '' : '/api';
  return `${prefix}${rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`}`;
}

export const assistantApi = {
  getContext: async (lang: 'ar' | 'en' = 'ar'): Promise<AssistantContextInfo> => {
    const res = await apiClient.get('/assistant/context', { params: { lang } });
    return res.data.data;
  },

  getMemory: async (): Promise<AssistantMemoryInfo> => {
    const res = await apiClient.get('/assistant/memory');
    return res.data.data;
  },

  clearMemory: async () => {
    const res = await apiClient.delete('/assistant/memory');
    return res.data;
  },

  listConversations: async (): Promise<AssistantConversationSummary[]> => {
    const res = await apiClient.get('/assistant/conversations');
    return res.data.data || [];
  },

  getConversation: async (id: string) => {
    const res = await apiClient.get(`/assistant/conversations/${id}`);
    return res.data.data;
  },

  deleteConversation: async (id: string) => {
    const res = await apiClient.delete(`/assistant/conversations/${id}`);
    return res.data;
  },

  uploadAttachment: async (file: File): Promise<AssistantAttachment> => {
    const form = new FormData();
    form.append('file', file);
    const res = await apiClient.post('/assistant/attachments', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },

  chat: async (payload: {
    message: string;
    conversationId?: string | null;
    preferredLanguage?: 'ar' | 'en';
    attachments?: AssistantAttachment[];
  }) => {
    const res = await apiClient.post('/assistant/chat', payload);
    return res.data.data as {
      conversationId: string;
      userMessage: AssistantMessage;
      assistantMessage: AssistantMessage;
      providerUsed: string;
      updatedPreferredName?: string | null;
    };
  },

  confirmAction: async (actionId: string) => {
    const res = await apiClient.post(`/assistant/actions/${actionId}/confirm`);
    return res.data.data as {
      actionId: string;
      status: string;
      message: string;
      followUpMessage?: AssistantMessage | null;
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

  configureProvider: async (payload: {
    provider: string;
    baseUrl?: string;
    apiKey?: string;
    model?: string;
  }) => {
    const res = await apiClient.post('/assistant/provider-config', payload);
    return res.data.data;
  },
};
