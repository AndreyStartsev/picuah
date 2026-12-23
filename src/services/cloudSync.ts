import { db, generateId, normalizeRemark } from '../db/database';
import {
  Annotation,
  CloudProvider,
  CloudSettings,
  MediaAttachment,
  PdfDocument,
  Project,
  RemarkTemplate
} from '../types';

const DEFAULT_SETTINGS: CloudSettings = {
  id: 'active',
  activeProvider: 'none',
  googleClientId: '',
  microsoftClientId: '',
  microsoftTenantId: 'common'
};

export async function getCloudSettings(): Promise<CloudSettings> {
  const existing = await db.cloudSettings.get('active');
  if (existing) return existing;
  await db.cloudSettings.put(DEFAULT_SETTINGS);
  return DEFAULT_SETTINGS;
}

export async function updateCloudSettings(patch: Partial<CloudSettings>): Promise<CloudSettings> {
  const current = await getCloudSettings();
  const next: CloudSettings = { ...current, ...patch, id: 'active' };
  await db.cloudSettings.put(next);
  return next;
}

// ============================================================================
// 1. OAuth2 PKCE / Implicit Browser Flow Helpers (Google Drive & Microsoft Graph)
// ============================================================================

/**
 * Launches Google OAuth2 popup token request for Drive API (drive.file scope)
 */
export function authenticateGoogleDrive(clientId: string): Promise<{ accessToken: string; expiresIn: number; email?: string }> {
  return new Promise((resolve, reject) => {
    if (!clientId.trim()) {
      reject(new Error('Missing Google OAuth Client ID'));
      return;
    }
    const redirectUri = window.location.origin + window.location.pathname;
    const scope = encodeURIComponent('https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.email');
    const state = generateId('gstate');
    const authUrl =
      `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(clientId.trim())}` +
      `&redirect_uri=${encodeURIComponent(redirectUri)}` +
      `&response_type=token&scope=${scope}&state=${state}&prompt=select_account`;

    openOAuthPopup(authUrl, state, async (token, expiresIn) => {
      let email: string | undefined;
      try {
        const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.ok) {
          const info = await res.json();
          email = info.email;
        }
      } catch {
        // Optional userinfo
      }
      resolve({ accessToken: token, expiresIn, email });
    }, reject);
  });
}

/**
 * Launches Microsoft Identity Platform v2.0 OAuth2 flow for OneDrive / SharePoint (Files.ReadWrite)
 */
export function authenticateMicrosoftOneDrive(
  clientId: string,
  tenantId = 'common'
): Promise<{ accessToken: string; expiresIn: number; email?: string }> {
  return new Promise((resolve, reject) => {
    if (!clientId.trim()) {
      reject(new Error('Missing Microsoft Application (client) ID'));
      return;
    }
    const cleanTenant = tenantId.trim() || 'common';
    const redirectUri = window.location.origin + window.location.pathname;
    const scope = encodeURIComponent('Files.ReadWrite User.Read');
    const state = generateId('msstate');
    const authUrl =
      `https://login.microsoftonline.com/${encodeURIComponent(cleanTenant)}/oauth2/v2.0/authorize` +
      `?client_id=${encodeURIComponent(clientId.trim())}` +
      `&response_type=token` +
      `&redirect_uri=${encodeURIComponent(redirectUri)}` +
      `&scope=${scope}&state=${state}&prompt=select_account`;

    openOAuthPopup(authUrl, state, async (token, expiresIn) => {
      let email: string | undefined;
      try {
        const res = await fetch('https://graph.microsoft.com/v1.0/me', {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.ok) {
          const me = await res.json();
          email = me.mail || me.userPrincipalName;
        }
      } catch {
        // Optional profile lookup
      }
      resolve({ accessToken: token, expiresIn, email });
    }, reject);
  });
}

function openOAuthPopup(
  url: string,
  expectedState: string,
  onToken: (token: string, expiresIn: number) => void,
  onError: (err: Error) => void
): void {
  const popup = window.open(url, 'picuah_oauth', 'width=520,height=660');
  if (!popup) {
    onError(new Error('Popup blocked by browser. Allow popups for OAuth sign-in.'));
    return;
  }

  const timer = window.setInterval(() => {
    try {
      if (popup.closed) {
        window.clearInterval(timer);
        return;
      }
      if (popup.location.origin === window.location.origin && popup.location.hash) {
        const params = new URLSearchParams(popup.location.hash.slice(1));
        const token = params.get('access_token');
        const state = params.get('state');
        const err = params.get('error_description') || params.get('error');
        window.clearInterval(timer);
        popup.close();

        if (err) {
          onError(new Error(err));
          return;
        }
        if (token && (!state || state === expectedState)) {
          const exp = Number(params.get('expires_in') || '3600');
          onToken(token, exp);
        } else {
          onError(new Error('OAuth state mismatch or missing access token'));
        }
      }
    } catch {
      // Cross-origin while user is on Google / Microsoft login screen — keep polling safely
    }
  }, 350);
}

// ============================================================================
// 2. Cloud Sync Execution (Google Drive REST v3 & Microsoft Graph v1.0 OneDrive)
// ============================================================================

export interface SyncSummary {
  provider: CloudProvider;
  uploadedFiles: number;
  syncedAnnotations: number;
  folderLabel: string;
}

export async function syncProjectToCloud(
  project: Project,
  provider: 'gdrive' | 'onedrive'
): Promise<SyncSummary> {
  const settings = await getCloudSettings();
  const docs = await db.documents.where('projectId').equals(project.id).toArray();
  const annotations = await db.annotations.where('projectId').equals(project.id).toArray();
  const mediaList = await db.media.where('projectId').equals(project.id).toArray();
  const templates = await db.templates.toArray();

  const metadataPayload = JSON.stringify(
    {
      exportedAt: Date.now(),
      project,
      annotations,
      templates,
      documentsMeta: docs.map(({ fileBlob: _b, ...rest }) => rest),
      mediaMeta: mediaList.map(({ blob: _b, ...rest }) => rest)
    },
    null,
    2
  );

  if (provider === 'onedrive') {
    const token = settings.microsoftAccessToken;
    if (!token) throw new Error('Microsoft OneDrive is not connected');
    return syncViaMicrosoftOneDrive(token, project, docs, mediaList, annotations, metadataPayload);
  } else {
    const token = settings.googleAccessToken;
    if (!token) throw new Error('Google Drive is not connected');
    return syncViaGoogleDrive(token, project, docs, mediaList, annotations, metadataPayload);
  }
}

async function syncViaMicrosoftOneDrive(
  token: string,
  project: Project,
  docs: PdfDocument[],
  mediaList: MediaAttachment[],
  annotations: Annotation[],
  metadataJson: string
): Promise<SyncSummary> {
  const safeFolder = sanitizeFolderName(`${project.code}_${project.name}`);
  const basePath = `Picuah_Sync/${safeFolder}`;
  let uploaded = 0;

  // 1. Upload project index JSON
  await uploadOneDriveFile(
    token,
    `${basePath}/annotations-sync.json`,
    new Blob([metadataJson], { type: 'application/json' })
  );
  uploaded++;

  // 2. Upload unsynced PDFs
  for (const d of docs) {
    if (d.syncState !== 'synced') {
      const res = await uploadOneDriveFile(token, `${basePath}/drawings/${sanitizeFolderName(d.name)}`, d.fileBlob);
      await db.documents.update(d.id, { syncState: 'synced', remoteFileId: res.id });
      uploaded++;
    }
  }

  // 3. Upload unsynced photos / videos / voice memos
  for (const m of mediaList) {
    if (m.syncState !== 'synced') {
      const res = await uploadOneDriveFile(token, `${basePath}/media/${sanitizeFolderName(m.fileName)}`, m.blob);
      await db.media.update(m.id, { syncState: 'synced', remoteFileId: res.id });
      uploaded++;
    }
  }

  for (const a of annotations) {
    if (a.syncState !== 'synced') {
      await db.annotations.update(a.id, { syncState: 'synced' });
    }
  }

  await updateCloudSettings({ lastSyncAt: Date.now(), activeProvider: 'onedrive' });
  await db.projects.update(project.id, { cloudProvider: 'onedrive' });

  return {
    provider: 'onedrive',
    uploadedFiles: uploaded,
    syncedAnnotations: annotations.length,
    folderLabel: `OneDrive/${basePath}`
  };
}

async function uploadOneDriveFile(token: string, remotePath: string, blob: Blob): Promise<{ id: string }> {
  const encodedPath = remotePath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const endpoint = `https://graph.microsoft.com/v1.0/me/drive/root:/${encodedPath}:/content`;
  const res = await fetch(endpoint, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': blob.type || 'application/octet-stream'
    },
    body: blob
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OneDrive upload failed (${res.status}): ${errText.slice(0, 140)}`);
  }
  return res.json();
}

async function syncViaGoogleDrive(
  token: string,
  project: Project,
  docs: PdfDocument[],
  mediaList: MediaAttachment[],
  annotations: Annotation[],
  metadataJson: string
): Promise<SyncSummary> {
  const rootFolderId = await ensureGoogleDriveFolder(token, 'Picuah_Sync');
  const projectFolderName = sanitizeFolderName(`${project.code}_${project.name}`);
  const projectFolderId = await ensureGoogleDriveFolder(token, projectFolderName, rootFolderId);

  let uploaded = 0;

  // 1. Upload / update annotations-sync.json
  await uploadGoogleDriveMultipart(
    token,
    'annotations-sync.json',
    projectFolderId,
    new Blob([metadataJson], { type: 'application/json' })
  );
  uploaded++;

  // 2. Upload unsynced PDFs
  for (const d of docs) {
    if (d.syncState !== 'synced') {
      const file = await uploadGoogleDriveMultipart(token, d.name, projectFolderId, d.fileBlob);
      await db.documents.update(d.id, { syncState: 'synced', remoteFileId: file.id });
      uploaded++;
    }
  }

  // 3. Upload unsynced media attachments
  for (const m of mediaList) {
    if (m.syncState !== 'synced') {
      const file = await uploadGoogleDriveMultipart(token, m.fileName, projectFolderId, m.blob);
      await db.media.update(m.id, { syncState: 'synced', remoteFileId: file.id });
      uploaded++;
    }
  }

  for (const a of annotations) {
    if (a.syncState !== 'synced') {
      await db.annotations.update(a.id, { syncState: 'synced' });
    }
  }

  await updateCloudSettings({ lastSyncAt: Date.now(), activeProvider: 'gdrive' });
  await db.projects.update(project.id, { cloudProvider: 'gdrive', remoteFolderId: projectFolderId });

  return {
    provider: 'gdrive',
    uploadedFiles: uploaded,
    syncedAnnotations: annotations.length,
    folderLabel: `Google Drive/Picuah_Sync/${projectFolderName}`
  };
}

async function ensureGoogleDriveFolder(token: string, name: string, parentId?: string): Promise<string> {
  const parentClause = parentId ? ` and '${parentId}' in parents` : '';
  const q = encodeURIComponent(
    `mimeType='application/vnd.google-apps.folder' and name='${name.replace(/'/g, "\\'")}' and trashed=false${parentClause}`
  );
  const searchRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!searchRes.ok) {
    throw new Error(`Google Drive folder lookup failed (${searchRes.status})`);
  }
  const data = await searchRes.json();
  if (data.files && data.files.length > 0) {
    return data.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {})
    })
  });
  if (!createRes.ok) {
    throw new Error(`Google Drive folder creation failed (${createRes.status})`);
  }
  const created = await createRes.json();
  return created.id;
}

async function uploadGoogleDriveMultipart(
  token: string,
  name: string,
  parentId: string,
  blob: Blob
): Promise<{ id: string }> {
  const metadata = { name, parents: [parentId] };
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', blob);

  const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Drive upload failed (${res.status}): ${errText.slice(0, 140)}`);
  }
  return res.json();
}

function sanitizeFolderName(raw: string): string {
  return raw.replace(/[<>:"/\\|?*]+/g, '_').trim().slice(0, 80) || 'Project';
}

// ============================================================================
// 3. Zero-Config Offline Bundle Export/Import & Mobile Native Share (OneDrive/Drive apps)
// ============================================================================

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export async function exportProjectPortableBundle(projectId: string): Promise<File> {
  const project = await db.projects.get(projectId);
  if (!project) throw new Error('Project not found');

  const docs = await db.documents.where('projectId').equals(projectId).toArray();
  const annotations = await db.annotations.where('projectId').equals(projectId).toArray();
  const mediaList = await db.media.where('projectId').equals(projectId).toArray();
  const templates = await db.templates.toArray();

  const serializedDocs = await Promise.all(
    docs.map(async ({ fileBlob, ...meta }) => ({
      ...meta,
      dataUrl: await blobToBase64(fileBlob)
    }))
  );

  const serializedMedia = await Promise.all(
    mediaList.map(async ({ blob, ...meta }) => ({
      ...meta,
      dataUrl: await blobToBase64(blob)
    }))
  );

  const bundle = {
    format: 'picuah-bundle-v1',
    exportedAt: Date.now(),
    project,
    documents: serializedDocs,
    annotations,
    media: serializedMedia,
    templates
  };

  const fileName = `${sanitizeFolderName(project.code)}_${sanitizeFolderName(project.name)}.picuah.json`;
  return new File([JSON.stringify(bundle)], fileName, { type: 'application/json' });
}

export async function importProjectPortableBundle(file: File): Promise<string> {
  const raw = await file.text();
  const bundle = JSON.parse(raw);
  if (!bundle || bundle.format !== 'picuah-bundle-v1' || !bundle.project) {
    throw new Error('Invalid Picuah bundle file');
  }

  const proj: Project = bundle.project;
  await db.projects.put(proj);

  if (Array.isArray(bundle.documents)) {
    for (const d of bundle.documents) {
      const { dataUrl, ...meta } = d;
      const fileBlob = await dataUrlToBlob(dataUrl);
      await db.documents.put({ ...(meta as Omit<PdfDocument, 'fileBlob'>), fileBlob });
    }
  }

  if (Array.isArray(bundle.annotations)) {
    await db.annotations.bulkPut(bundle.annotations as Annotation[]);
  }

  if (Array.isArray(bundle.media)) {
    for (const m of bundle.media) {
      const { dataUrl, ...meta } = m;
      const blob = await dataUrlToBlob(dataUrl);
      await db.media.put({ ...(meta as Omit<MediaAttachment, 'blob'>), blob });
    }
  }

  if (Array.isArray(bundle.templates)) {
    for (const t of bundle.templates as RemarkTemplate[]) {
      const norm = normalizeRemark(t.text);
      const existing = await db.templates.where('normalizedText').equals(norm).first();
      if (!existing) {
        await db.templates.put({ ...t, normalizedText: norm });
      }
    }
  }

  return proj.id;
}
