export type Language = 'ru' | 'he' | 'en';

export type AnnotationStatus = 'open' | 'in_progress' | 'resolved';

export type AnnotationCategory = string;

export type SyncState = 'local' | 'pending' | 'synced';
export type CloudProvider = 'none' | 'gdrive' | 'onedrive';

export interface LocationItem {
  id: string;
  /** Short room/spot name, e.g. "Лифтовой холл" */
  name: string;
  /** Optional building / block / section tag, e.g. "Корпус А" */
  building?: string;
  /** Optional floor / elevation tag, e.g. "Этаж 3" or "-2" */
  floor?: string;
  /** Optional functional zone tag, e.g. "МОП", "Техпомещение", "Квартира" */
  zone?: string;
  /** Arbitrary custom tags without '#', e.g. ["мокрая зона", "этап 1"] */
  tags?: string[];
  createdAt: number;
}

export interface Project {
  id: string;
  name: string;
  code: string;
  location: string;
  category?: AnnotationCategory;
  /** Names of pre-configured locations checked for the current inspection */
  checkedLocations?: string[];
  createdAt: number;
  updatedAt: number;
  cloudProvider: CloudProvider;
  remoteFolderId?: string;
}

export interface PdfDocument {
  id: string;
  projectId: string;
  name: string;
  sheetCode: string;
  fileBlob: Blob;
  fileSize: number;
  pageCount: number;
  uploadedAt: number;
  lastOpenedPage: number;
  syncState: SyncState;
  remoteFileId?: string;
}

export type MediaType = 'photo' | 'video' | 'audio';

export interface MediaAttachment {
  id: string;
  annotationId: string;
  documentId: string;
  projectId: string;
  type: MediaType;
  mimeType: string;
  blob: Blob;
  fileName: string;
  durationSec?: number;
  createdAt: number;
  syncState: SyncState;
  remoteFileId?: string;
}

export interface Annotation {
  id: string;
  projectId: string;
  documentId: string;
  pinNumber: number;
  pageNumber: number;
  /** Relative coordinates (0..100%) on the PDF page so zoom and rotation stay exact */
  xPercent: number;
  yPercent: number;
  text: string;
  /** Text location selected from checked project locations (used only for project-page notes) */
  location?: string;
  category: AnnotationCategory;
  status: AnnotationStatus;
  createdAt: number;
  updatedAt: number;
  syncState: SyncState;
}

export interface RemarkTemplate {
  id: string;
  text: string;
  normalizedText: string;
  category: AnnotationCategory;
  usageCount: number;
  lastUsedAt: number;
  isPinned: boolean;
}

export interface CloudSettings {
  id: 'active';
  activeProvider: CloudProvider;
  googleClientId: string;
  googleAccessToken?: string;
  googleTokenExpiry?: number;
  googleUserEmail?: string;
  microsoftClientId: string;
  microsoftTenantId: string;
  microsoftAccessToken?: string;
  microsoftTokenExpiry?: number;
  microsoftUserEmail?: string;
  lastSyncAt?: number;
}
