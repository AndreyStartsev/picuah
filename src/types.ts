export type Language = 'ru' | 'he' | 'en';

export type AnnotationStatus = 'open' | 'in_progress' | 'resolved';

export type AnnotationCategory = string;

export type SyncState = 'local' | 'pending' | 'synced';
export type CloudProvider = 'none' | 'gdrive' | 'onedrive';

export interface LocationItem {
  id: string;
  /** Owning project ID — locations are strictly isolated per project */
  projectId: string;
  /** Primary display / legacy room name (falls back to composed label when room is omitted) */
  name: string;
  /** Optional room / space name, e.g. "Лифтовой холл" */
  room?: string;
  /** Optional level / elevation, e.g. "+3.60", "Этаж 3", "-2" */
  level?: string;
  /** Optional structural grid letter axis: A..Z, AA..ZZ */
  axisLetter?: string;
  /** Optional structural grid numeric axis: 01..99 */
  axisNumber?: string;
  /** Optional formatted axes string, e.g. "B/04" */
  axes?: string;
  /** Optional building / block / section tag */
  building?: string;
  /** Legacy alias for level */
  floor?: string;
  /** Optional functional zone tag */
  zone?: string;
  /** Arbitrary custom tags without '#' */
  tags?: string[];
  createdAt: number;
}

export interface Project {
  id: string;
  name: string;
  code: string;
  location: string;
  category?: AnnotationCategory;
  /** Composed labels of pre-configured locations checked for the current inspection */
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
  /** Optional architectural / structural level associated with this PDF plan */
  level?: string;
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
  /** Composed location string (room · level · axes) */
  location?: string;
  /** Optional room / space component */
  room?: string;
  /** Optional level / elevation component (auto-inherited from plan if associated) */
  level?: string;
  /** Optional grid letter axis (A..ZZ) */
  axisLetter?: string;
  /** Optional grid numeric axis (01..99) */
  axisNumber?: string;
  /** Optional formatted grid axes (e.g. "B/04") */
  axes?: string;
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
