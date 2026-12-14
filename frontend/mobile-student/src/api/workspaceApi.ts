import { apiClient, BASE_URL } from './client';

export const resolveMediaUrl = (url?: string | null) => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return `${BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
};

export const workspaceApi = {
  getMyCourses: async () => {
    const response = await apiClient.get('/student/courses');
    return response.data;
  },

  getCourseWorkspace: async (courseId: string) => {
      const response = await apiClient.get(`/student/courses/${courseId}/workspace`);
    return response.data;
  },

  updateAttachmentCaption: async (attachmentId: string, caption: string) => {
    const response = await apiClient.patch(`/student/notes/attachments/${attachmentId}`, { caption });
    return response.data;
  },

  upsertFolderNote: async (
    folderId: string,
    payload: {
      title?: string;
      content: string;
      scheduledDay?: number | null;
      startTime?: string | null;
      endTime?: string | null;
      room?: string | null;
      sessionKind?: string | null;
      videoLinks?: Array<{ id: string; title: string; url: string }>;
    }
  ) => {
    const response = await apiClient.put(`/student/folders/${folderId}/note`, payload);
    return response.data;
  },

  uploadAttachment: async (
    folderId: string,
    file: { uri: string; name: string; type: string },
    attachmentType: 'Image' | 'Audio',
    durationSeconds?: number,
    caption?: string
  ) => {
    const formData = new FormData();
    formData.append('file', {
      uri: file.uri,
      name: file.name,
      type: file.type,
    } as any);
    formData.append('type', attachmentType);
    if (durationSeconds !== undefined) {
      formData.append('durationSeconds', String(durationSeconds));
    }
    if (caption) {
      formData.append('caption', caption);
    }

    const response = await apiClient.post(
      `/student/folders/${folderId}/attachments`,
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
      }
    );
    return response.data;
  },

  deleteAttachment: async (attachmentId: string) => {
    const response = await apiClient.delete(`/student/notes/attachments/${attachmentId}`);
    return response.data;
  },
};
