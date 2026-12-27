import { jsPDF } from 'jspdf';
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { db, generateId, normalizeRemark } from '../db/database';
import { getLocationFullLabel } from './locationParser';
import {
  Annotation,
  CloudProvider,
  CloudSettings,
  LocationItem,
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
// 3. Portable Project Package (.picuah.zip) Export/Import & Mobile Native Share
// ============================================================================

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export interface ImportedProjectSummary {
  projectId: string;
  projectName: string;
  docsCount: number;
  pinsCount: number;
}

const PICUAH_EMBEDDED_ZIP_MARKER = '\n%%PICUAH_ZIP_V2%%';

function findMarkerOffset(haystack: Uint8Array, needle: Uint8Array): number {
  if (needle.length === 0 || haystack.length < needle.length) return -1;
  outer: for (let i = 0; i <= haystack.length - needle.length; i++) {
    if (haystack[i] !== needle[0]) continue;
    for (let j = 1; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

async function buildProjectZipBytes(projectId: string): Promise<{
  project: Project;
  zippedBytes: Uint8Array;
  docsCount: number;
  pinsCount: number;
  mediaCount: number;
}> {
  const project = await db.projects.get(projectId);
  if (!project) throw new Error('Project not found');

  const [docs, annotations, mediaList, templates, locations] = await Promise.all([
    db.documents.where('projectId').equals(projectId).toArray(),
    db.annotations.where('projectId').equals(projectId).toArray(),
    db.media.where('projectId').equals(projectId).toArray(),
    db.templates.toArray(),
    db.locations.where('projectId').equals(projectId).toArray()
  ]);

  const zipEntries: Zippable = {};

  const documentsMeta = await Promise.all(
    docs.map(async ({ fileBlob, ...meta }, idx) => {
      const safeName = sanitizeFolderName(meta.name || `drawing_${idx + 1}.pdf`);
      const finalName = safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`;
      const zipPath = `drawings/${meta.id}_${finalName}`;
      const bytes = new Uint8Array(await fileBlob.arrayBuffer());
      zipEntries[zipPath] = [bytes, { level: 0 }];
      return { ...meta, zipPath };
    })
  );

  const mediaMeta = await Promise.all(
    mediaList.map(async ({ blob, ...meta }, idx) => {
      const safeName = sanitizeFolderName(meta.fileName || `media_${idx + 1}`);
      const zipPath = `media/${meta.id}_${safeName}`;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      zipEntries[zipPath] = [bytes, { level: 0 }];
      return { ...meta, zipPath };
    })
  );

  const manifest = {
    format: 'picuah-zip-v2',
    exportedAt: Date.now(),
    project,
    documents: documentsMeta,
    annotations,
    media: mediaMeta,
    templates,
    locations
  };

  zipEntries['manifest.json'] = [strToU8(JSON.stringify(manifest, null, 2)), { level: 6 }];

  return {
    project,
    zippedBytes: zipSync(zipEntries),
    docsCount: docs.length,
    pinsCount: annotations.length,
    mediaCount: mediaList.length
  };
}

/**
 * Packages the entire project using the same universal .picuah.pdf container as native Share,
 * avoiding .zip blocks, messenger restrictions, and auto-unzip corruption across platforms.
 */
export async function exportProjectPortableBundle(projectId: string): Promise<File> {
  return exportProjectShareableContainer(projectId);
}

/**
 * Packages the entire project into a Chromium Web-Share-compatible .picuah.pdf container
 * (valid PDF cover page + embedded binary ZIP payload) so Android Chrome navigator.share({ files })
 * permits sharing via WhatsApp, Telegram, Email, Google Drive, and OneDrive without NotAllowedError.
 */
export async function exportProjectShareableContainer(projectId: string): Promise<File> {
  const { project, zippedBytes, docsCount, pinsCount, mediaCount } =
    await buildProjectZipBytes(projectId);

  const cover = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  cover.setFillColor(20, 32, 46);
  cover.rect(14, 14, 182, 24, 'F');
  cover.setTextColor(255, 255, 255);
  cover.setFont('helvetica', 'bold');
  cover.setFontSize(15);
  cover.text('PICUAH PROJECT TRANSFER PACKAGE', 20, 28);

  cover.setTextColor(20, 32, 46);
  cover.setFontSize(11);
  cover.text(`Project code: ${project.code || 'PRJ'}`, 20, 52);
  cover.setFont('helvetica', 'normal');
  cover.setFontSize(10);
  cover.text(`Plans (PDF): ${docsCount}`, 20, 62);
  cover.text(`Notes: ${pinsCount}`, 20, 70);
  cover.text(`Media attachments (photo/video/audio): ${mediaCount}`, 20, 78);
  cover.text(`Exported: ${new Date().toISOString()}`, 20, 86);
  cover.text(
    'Open this .picuah.pdf file via "Open project" in Picuah to restore all plans, notes, and media.',
    20,
    100
  );

  const pdfBytes = new Uint8Array(cover.output('arraybuffer'));
  const markerBytes = strToU8(PICUAH_EMBEDDED_ZIP_MARKER);
  const combined = new Uint8Array(pdfBytes.length + markerBytes.length + zippedBytes.length);
  combined.set(pdfBytes, 0);
  combined.set(markerBytes, pdfBytes.length);
  combined.set(zippedBytes, pdfBytes.length + markerBytes.length);

  const fileName = `${sanitizeFolderName(project.code)}_${sanitizeFolderName(project.name)}.picuah.pdf`;
  return new File([combined], fileName, { type: 'application/pdf' });
}

/**
 * Imports a full project archive from .picuah.pdf (shareable container),
 * .picuah.zip / .zip (binary archive), or legacy .picuah.json bundle.
 */
export async function importProjectPortableBundle(file: File): Promise<ImportedProjectSummary> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  const markerBytes = strToU8(PICUAH_EMBEDDED_ZIP_MARKER);
  const embeddedOffset = findMarkerOffset(bytes, markerBytes);
  const zipPayload =
    embeddedOffset !== -1
      ? bytes.subarray(embeddedOffset + markerBytes.length)
      : bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b
        ? bytes
        : null;

  if (zipPayload) {
    const unzipped = unzipSync(zipPayload);
    const manifestBytes = unzipped['manifest.json'];
    if (!manifestBytes) {
      throw new Error('Archive does not contain manifest.json');
    }
    const manifest = JSON.parse(strFromU8(manifestBytes));
    if (!manifest || !manifest.project) {
      throw new Error('Invalid Picuah project archive');
    }

    const proj: Project = { ...manifest.project, updatedAt: Date.now() };
    await db.projects.put(proj);

    let docsCount = 0;
    if (Array.isArray(manifest.documents)) {
      for (const d of manifest.documents) {
        const { zipPath, ...meta } = d;
        const rawPdf = zipPath ? unzipped[zipPath] : undefined;
        if (!rawPdf) continue;
        const fileBlob = new Blob([rawPdf], { type: 'application/pdf' });
        await db.documents.put({ ...(meta as Omit<PdfDocument, 'fileBlob'>), fileBlob });
        docsCount++;
      }
    }

    let pinsCount = 0;
    if (Array.isArray(manifest.annotations)) {
      await db.annotations.bulkPut(manifest.annotations as Annotation[]);
      pinsCount = manifest.annotations.length;
    }

    if (Array.isArray(manifest.media)) {
      for (const m of manifest.media) {
        const { zipPath, ...meta } = m;
        const rawMedia = zipPath ? unzipped[zipPath] : undefined;
        if (!rawMedia) continue;
        const blob = new Blob([rawMedia], {
          type: meta.mimeType || 'application/octet-stream'
        });
        await db.media.put({ ...(meta as Omit<MediaAttachment, 'blob'>), blob });
      }
    }

    if (Array.isArray(manifest.templates)) {
      for (const t of manifest.templates as RemarkTemplate[]) {
        if (!t.text || t.id?.startsWith('tpl_seed_')) continue;
        const norm = normalizeRemark(t.text);
        const existing = await db.templates.where('normalizedText').equals(norm).first();
        if (!existing) {
          await db.templates.put({ ...t, normalizedText: norm });
        }
      }
    }

    if (Array.isArray(manifest.locations)) {
      const existingLocs = await db.locations.where('projectId').equals(proj.id).toArray();
      const existingKeys = new Set(existingLocs.map((l) => getLocationFullLabel(l).toLowerCase()));
      for (const loc of manifest.locations as LocationItem[]) {
        const fullLabel = getLocationFullLabel(loc);
        if (!fullLabel) continue;
        const key = fullLabel.toLowerCase();
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          await db.locations.put({
            id: loc.projectId === proj.id && loc.id ? loc.id : generateId('loc'),
            projectId: proj.id,
            name: (loc.name || fullLabel).trim(),
            room: loc.room,
            level: loc.level ?? loc.floor,
            floor: loc.level ?? loc.floor,
            axisLetter: loc.axisLetter,
            axisNumber: loc.axisNumber,
            axes: loc.axes,
            building: loc.building,
            zone: loc.zone,
            tags: loc.tags,
            createdAt: loc.createdAt || Date.now()
          });
        }
      }
    }

    return {
      projectId: proj.id,
      projectName: proj.name,
      docsCount,
      pinsCount
    };
  }

  // Backward compatibility for legacy .picuah.json bundles
  const raw = new TextDecoder().decode(bytes);
  const bundle = JSON.parse(raw);
  if (!bundle || bundle.format !== 'picuah-bundle-v1' || !bundle.project) {
    throw new Error('Invalid Picuah project file');
  }

  const proj: Project = { ...bundle.project, updatedAt: Date.now() };
  await db.projects.put(proj);

  let docsCount = 0;
  if (Array.isArray(bundle.documents)) {
    for (const d of bundle.documents) {
      const { dataUrl, ...meta } = d;
      const fileBlob = await dataUrlToBlob(dataUrl);
      await db.documents.put({ ...(meta as Omit<PdfDocument, 'fileBlob'>), fileBlob });
      docsCount++;
    }
  }

  let pinsCount = 0;
  if (Array.isArray(bundle.annotations)) {
    await db.annotations.bulkPut(bundle.annotations as Annotation[]);
    pinsCount = bundle.annotations.length;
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
      if (!t.text || t.id?.startsWith('tpl_seed_')) continue;
      const norm = normalizeRemark(t.text);
      const existing = await db.templates.where('normalizedText').equals(norm).first();
      if (!existing) {
        await db.templates.put({ ...t, normalizedText: norm });
      }
    }
  }

  return {
    projectId: proj.id,
    projectName: proj.name,
    docsCount,
    pinsCount
  };
}
