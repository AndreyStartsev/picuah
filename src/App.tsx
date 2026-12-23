import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import * as pdfjsLib from 'pdfjs-dist';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  Cloud,
  Copy,
  Download,
  Expand,
  FilePlus2,
  FileText,
  FolderOpen,
  FolderPlus,
  ListChecks,
  MapPin,
  QrCode,
  Search,
  Share2,
  Shrink,
  StickyNote,
  Trash2,
  Wifi,
  WifiOff
} from 'lucide-react';
import {
  Annotation,
  AnnotationCategory,
  AnnotationStatus,
  Language,
  MediaAttachment,
  PdfDocument
} from './types';
import { translations } from './i18n/translations';
import { db, generateId } from './db/database';
import { seedInitialWorkspaceIfEmpty } from './services/samplePdf';
import {
  exportAnnotatedSupervisionReport,
  exportProjectNotesSummaryReport
} from './services/pdfReport';
import {
  exportProjectPortableBundle,
  exportProjectShareableContainer,
  importProjectPortableBundle
} from './services/cloudSync';
import { PdfBlueprintViewer, QuickPinAction } from './components/PdfBlueprintViewer';
import { AnnotationSheet } from './components/AnnotationSheet';
import { QuickCaptureOverlay, QuickCaptureSession } from './components/QuickCaptureOverlay';
import { CloudSyncDialog } from './components/CloudSyncDialog';
import { GlobalRemarksPanel } from './components/GlobalRemarksPanel';
import { LocationsDialog } from './components/LocationsDialog';
import { ModalDialog } from './components/ModalDialog';

export const PERMANENT_APP_URL = 'https://andreystartsev.github.io/picuah/';

export const App: React.FC = () => {
  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem('picuah_lang');
    return saved === 'he' || saved === 'en' || saved === 'ru' ? saved : 'ru';
  });

  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<'drawings' | 'remarks'>('drawings');
  const [globalSearch, setGlobalSearch] = useState<string>('');

  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [highlightedAnnotationId, setHighlightedAnnotationId] = useState<string | null>(null);
  const [isAnnotationSheetOpen, setIsAnnotationSheetOpen] = useState<boolean>(false);
  const [quickSession, setQuickSession] = useState<QuickCaptureSession | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isCloudOpen, setIsCloudOpen] = useState<boolean>(false);
  const [isQrOpen, setIsQrOpen] = useState<boolean>(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isLocationsOpen, setIsLocationsOpen] = useState<boolean>(false);
  const [isNewProjectOpen, setIsNewProjectOpen] = useState<boolean>(false);
  const [isUploadingPdf, setIsUploadingPdf] = useState<boolean>(false);
  const [isExportingReport, setIsExportingReport] = useState<boolean>(false);
  const [isTransferringProject, setIsTransferringProject] = useState<'export' | 'import' | null>(
    null
  );
  const [preparedShareFile, setPreparedShareFile] = useState<File | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // New Project form fields
  const [newProjName, setNewProjName] = useState<string>('');
  const [newProjCode, setNewProjCode] = useState<string>('');
  const [newProjLocation, setNewProjLocation] = useState<string>('');
  const [newProjCategory, setNewProjCategory] = useState<string>('');

  const pdfUploadInputRef = useRef<HTMLInputElement | null>(null);
  const projectImportInputRef = useRef<HTMLInputElement | null>(null);
  const unsavedProjectNoteIdRef = useRef<string | null>(null);
  const quickMobilePhotoRef = useRef<HTMLInputElement | null>(null);
  const quickMobileVideoRef = useRef<HTMLInputElement | null>(null);
  const quickMobileAudioRef = useRef<HTMLInputElement | null>(null);
  const pendingMobilePinCoordsRef = useRef<{
    pageNumber: number;
    xPercent: number;
    yPercent: number;
    type: 'photo' | 'video' | 'audio';
  } | null>(null);

  const t = translations[lang];

  // Request persistent storage on iPhone / Android so browser never evicts drawings & media
  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(() => {});
    }
    QRCode.toDataURL(PERMANENT_APP_URL, {
      width: 240,
      margin: 1,
      color: { dark: '#14202E', light: '#FFFFFF' }
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, []);

  // Apply document lang & RTL/LTR direction dynamically
  useEffect(() => {
    localStorage.setItem('picuah_lang', lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr';
  }, [lang]);

  // Monitor online/offline state on the construction site
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Sync native browser Fullscreen API state (Esc / Android back gesture)
  useEffect(() => {
    const onFsChange = () => {
      const docAny = document as Document & { webkitFullscreenElement?: Element | null };
      const nativeActive = Boolean(document.fullscreenElement || docAny.webkitFullscreenElement);
      if (!nativeActive) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  const handleToggleFullscreen = async () => {
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const docAny = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const nativeActive = Boolean(document.fullscreenElement || docAny.webkitFullscreenElement);

    if (!isFullscreen && !nativeActive) {
      setIsFullscreen(true);
      try {
        if (docEl.requestFullscreen) {
          await docEl.requestFullscreen();
        } else if (docEl.webkitRequestFullscreen) {
          await docEl.webkitRequestFullscreen();
        }
      } catch {
        // Fallback: immersive in-app fullscreen still activates (e.g. on iPhone Safari)
      }
    } else {
      setIsFullscreen(false);
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (docAny.webkitFullscreenElement && docAny.webkitExitFullscreen) {
          await docAny.webkitExitFullscreen();
        }
      } catch {
        // Ignore if already exited
      }
    }
  };

  // Seed initial structural plan & standard templates on first launch
  useEffect(() => {
    seedInitialWorkspaceIfEmpty().then((projId) => {
      setActiveProjectId((prev) => prev || projId);
    });
  }, []);

  // Live reactive IndexedDB queries
  const projects = useLiveQuery(() => db.projects.orderBy('updatedAt').reverse().toArray(), []) || [];
  const allLocations = useLiveQuery(() => db.locations.orderBy('createdAt').toArray(), []) || [];

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0] || null,
    [projects, activeProjectId]
  );

  useEffect(() => {
    if (!activeProjectId && activeProject) {
      setActiveProjectId(activeProject.id);
    }
  }, [activeProject, activeProjectId]);

  const documents =
    useLiveQuery(
      () =>
        activeProject
          ? db.documents.where('projectId').equals(activeProject.id).reverse().sortBy('uploadedAt')
          : Promise.resolve([] as PdfDocument[]),
      [activeProject?.id]
    ) || [];

  const projectAnnotations =
    useLiveQuery(
      () =>
        activeProject
          ? db.annotations.where('projectId').equals(activeProject.id).toArray()
          : Promise.resolve([] as Annotation[]),
      [activeProject?.id]
    ) || [];

  const projectMedia =
    useLiveQuery(
      () =>
        activeProject
          ? db.media.where('projectId').equals(activeProject.id).toArray()
          : Promise.resolve([] as MediaAttachment[]),
      [activeProject?.id]
    ) || [];

  useEffect(() => {
    setPreparedShareFile(null);
  }, [activeProject?.id, documents.length, projectAnnotations, projectMedia.length]);

  const activeDocument = useMemo(
    () => documents.find((d) => d.id === activeDocumentId) || null,
    [documents, activeDocumentId]
  );

  const documentAnnotations = useMemo(
    () =>
      activeDocument
        ? projectAnnotations.filter((a) => a.documentId === activeDocument.id)
        : [],
    [projectAnnotations, activeDocument]
  );

  const selectedAnnotation = useMemo(
    () => projectAnnotations.find((a) => a.id === selectedAnnotationId) || null,
    [projectAnnotations, selectedAnnotationId]
  );

  const selectedAnnotationMedia = useMemo(
    () =>
      selectedAnnotation
        ? projectMedia
            .filter((m) => m.annotationId === selectedAnnotation.id)
            .sort((a, b) => a.createdAt - b.createdAt)
        : [],
    [projectMedia, selectedAnnotation]
  );

  const mediaCountByAnnotation = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of projectMedia) {
      map.set(m.annotationId, (map.get(m.annotationId) || 0) + 1);
    }
    return map;
  }, [projectMedia]);

  const mediaByAnnotationMap = useMemo(() => {
    const map = new Map<string, MediaAttachment[]>();
    for (const m of projectMedia) {
      const list = map.get(m.annotationId) || [];
      list.push(m);
      map.set(m.annotationId, list);
    }
    return map;
  }, [projectMedia]);

  // Upload one or more PDF drawings into IndexedDB
  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !activeProject) return;

    setIsUploadingPdf(true);
    try {
      let lastDocId: string | null = null;
      for (const file of Array.from(files)) {
        if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
          continue;
        }
        const buffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
        const pageCount = pdf.numPages;
        await pdf.destroy();

        const codeMatch = file.name.match(/^([A-Za-zА-Яа-я0-9]+-[0-9]+)/);
        const sheetCode = codeMatch ? codeMatch[1].toUpperCase() : `PDF-${documents.length + 1}`;
        const docId = generateId('doc');

        await db.documents.add({
          id: docId,
          projectId: activeProject.id,
          name: file.name,
          sheetCode,
          fileBlob: new Blob([file], { type: 'application/pdf' }),
          fileSize: file.size,
          pageCount,
          uploadedAt: Date.now(),
          lastOpenedPage: 1,
          syncState: 'pending'
        });
        lastDocId = docId;
      }

      if (lastDocId) {
        setActiveDocumentId(lastDocId);
        setCurrentPage(1);
      }
    } catch (err) {
      console.error('PDF upload failed:', err);
      alert('Не удалось прочитать PDF-файл.');
    } finally {
      setIsUploadingPdf(false);
      e.target.value = '';
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim()) return;
    const now = Date.now();
    const id = generateId('proj');
    await db.projects.add({
      id,
      name: newProjName.trim(),
      code: newProjCode.trim() || `PRJ-${projects.length + 1}`,
      location: newProjLocation.trim() || '—',
      category: newProjCategory.trim(),
      createdAt: now,
      updatedAt: now,
      cloudProvider: 'none'
    });
    setNewProjName('');
    setNewProjCode('');
    setNewProjLocation('');
    setNewProjCategory('');
    setIsNewProjectOpen(false);
    setActiveDocumentId(null);
    setActiveProjectId(id);
  };

  const handleProjectCategoryChange = async (nextCategory: string) => {
    if (!activeProject) return;
    await db.projects.update(activeProject.id, {
      category: nextCategory,
      updatedAt: Date.now()
    });
  };

  const handleCheckedLocationsChange = async (nextChecked: string[]) => {
    if (!activeProject) return;
    await db.projects.update(activeProject.id, {
      checkedLocations: nextChecked,
      updatedAt: Date.now()
    });
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 2600);
  };

  const isMobileDevice = () =>
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

  const isAndroidDevice = () =>
    typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

  const inferMediaMime = (file: File, mediaType: 'photo' | 'video' | 'audio', ext: string) => {
    if (file.type) return file.type;
    if (mediaType === 'photo') return 'image/jpeg';
    if (mediaType === 'video') return 'video/mp4';
    const cleanExt = ext.toLowerCase();
    if (cleanExt === 'mp3') return 'audio/mpeg';
    if (cleanExt === 'ogg' || cleanExt === 'opus') return 'audio/ogg';
    if (cleanExt === 'wav') return 'audio/wav';
    if (cleanExt === 'aac') return 'audio/aac';
    if (cleanExt === '3gp' || cleanExt === '3gpp') return 'audio/3gpp';
    return 'audio/mp4';
  };

  const handleQuickMobileMediaPicked = async (
    e: React.ChangeEvent<HTMLInputElement>,
    mediaType: 'photo' | 'video' | 'audio'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const coords = pendingMobilePinCoordsRef.current;
    pendingMobilePinCoordsRef.current = null;
    if (!file || !coords || !activeProject || !activeDocument) return;

    const maxPin = documentAnnotations.reduce((max, a) => Math.max(max, a.pinNumber), 0);
    const now = Date.now();
    const pinNumber = maxPin + 1;
    const annId = generateId('ann');

    const newAnn: Annotation = {
      id: annId,
      projectId: activeProject.id,
      documentId: activeDocument.id,
      pinNumber,
      pageNumber: coords.pageNumber,
      xPercent: coords.xPercent,
      yPercent: coords.yPercent,
      text: '',
      category: activeProject.category || '',
      status: 'open',
      createdAt: now,
      updatedAt: now,
      syncState: 'pending'
    };

    const fallbackExt = mediaType === 'photo' ? 'jpg' : mediaType === 'video' ? 'mp4' : 'm4a';
    const ext = file.name.split('.').pop() || fallbackExt;
    const mediaItem: MediaAttachment = {
      id: generateId('med'),
      annotationId: annId,
      documentId: activeDocument.id,
      projectId: activeProject.id,
      type: mediaType,
      mimeType: inferMediaMime(file, mediaType, ext),
      blob: file,
      fileName: `Pin${pinNumber}_${mediaType}_${now}.${ext}`,
      createdAt: now,
      syncState: 'pending'
    };

    await db.annotations.add(newAnn);
    await db.media.add(mediaItem);
    await db.projects.update(activeProject.id, { updatedAt: now });
    setSelectedAnnotationId(annId);
    setHighlightedAnnotationId(annId);
    showToast(`${t.quickSavedToast} #${pinNumber}`);
  };

  const handleQuickPinAction = async (
    action: QuickPinAction,
    pageNumber: number,
    xPercent: number,
    yPercent: number
  ) => {
    if (!activeProject || !activeDocument) return;

    // Native mobile camera for photo/video, plus native Android system voice recorder for audio
    if (
      ((action === 'photo' || action === 'video') && isMobileDevice()) ||
      (action === 'audio' && isAndroidDevice())
    ) {
      pendingMobilePinCoordsRef.current = { pageNumber, xPercent, yPercent, type: action };
      if (action === 'photo') {
        quickMobilePhotoRef.current?.click();
      } else if (action === 'video') {
        quickMobileVideoRef.current?.click();
      } else {
        quickMobileAudioRef.current?.click();
      }
      return;
    }

    // Request microphone synchronously inside user click stack for iOS Safari
    const audioStreamPromise =
      action === 'audio' && navigator.mediaDevices && 'getUserMedia' in navigator.mediaDevices
        ? navigator.mediaDevices.getUserMedia({ audio: true })
        : undefined;

    const maxPin = documentAnnotations.reduce((max, a) => Math.max(max, a.pinNumber), 0);
    const now = Date.now();
    const newAnn: Annotation = {
      id: generateId('ann'),
      projectId: activeProject.id,
      documentId: activeDocument.id,
      pinNumber: maxPin + 1,
      pageNumber,
      xPercent,
      yPercent,
      text: '',
      category: activeProject.category || '',
      status: 'open',
      createdAt: now,
      updatedAt: now,
      syncState: 'pending'
    };
    await db.annotations.add(newAnn);
    await db.projects.update(activeProject.id, { updatedAt: now });
    setSelectedAnnotationId(newAnn.id);
    setHighlightedAnnotationId(newAnn.id);

    if (action === 'card') {
      setQuickSession(null);
      setIsAnnotationSheetOpen(true);
    } else {
      setIsAnnotationSheetOpen(false);
      setQuickSession({ mode: action, annotation: newAnn, audioStreamPromise });
    }
  };

  const handleCreateProjectNote = async () => {
    if (!activeProject) return;
    const projectOnlyNotes = projectAnnotations.filter((a) => !a.documentId);
    const maxNum = projectOnlyNotes.reduce((max, a) => Math.max(max, a.pinNumber), 0);
    const now = Date.now();
    const newNote: Annotation = {
      id: generateId('note'),
      projectId: activeProject.id,
      documentId: '',
      pinNumber: maxNum + 1,
      pageNumber: 0,
      xPercent: 0,
      yPercent: 0,
      text: '',
      category: activeProject.category || '',
      status: 'open',
      createdAt: now,
      updatedAt: now,
      syncState: 'pending'
    };
    await db.annotations.add(newNote);
    await db.projects.update(activeProject.id, { updatedAt: now });
    unsavedProjectNoteIdRef.current = newNote.id;
    setActiveTab('remarks');
    setSelectedAnnotationId(newNote.id);
    setIsAnnotationSheetOpen(true);
  };

  const handleSaveAnnotation = async (
    id: string,
    patch: {
      text: string;
      location?: string;
      status: AnnotationStatus;
      category: AnnotationCategory;
    }
  ) => {
    if (unsavedProjectNoteIdRef.current === id) {
      unsavedProjectNoteIdRef.current = null;
    }
    const now = Date.now();
    await db.annotations.update(id, {
      ...patch,
      updatedAt: now,
      syncState: 'pending'
    });
    if (activeProject) {
      await db.projects.update(activeProject.id, { updatedAt: now });
    }
  };

  const handleCloseAnnotationSheet = async () => {
    setIsAnnotationSheetOpen(false);
    const draftId = unsavedProjectNoteIdRef.current;
    if (draftId) {
      unsavedProjectNoteIdRef.current = null;
      const [ann, attachedCount] = await Promise.all([
        db.annotations.get(draftId),
        db.media.where('annotationId').equals(draftId).count()
      ]);
      if (
        ann &&
        !ann.documentId &&
        !ann.text.trim() &&
        !(ann.location || '').trim() &&
        attachedCount === 0
      ) {
        await db.annotations.delete(draftId);
        setSelectedAnnotationId(null);
      }
    }
  };

  const handleDeleteAnnotation = async (id: string) => {
    await db.media.where('annotationId').equals(id).delete();
    await db.annotations.delete(id);
    setSelectedAnnotationId(null);
  };

  const handleDeleteDocument = async (docId: string) => {
    if (!window.confirm(t.deleteConfirmDoc)) return;
    await db.media.where('documentId').equals(docId).delete();
    await db.annotations.where('documentId').equals(docId).delete();
    await db.documents.delete(docId);
    if (activeDocumentId === docId) {
      setActiveDocumentId(null);
    }
  };

  const handleLocateFromSearch = (ann: Annotation) => {
    setActiveDocumentId(ann.documentId);
    setCurrentPage(ann.pageNumber);
    setSelectedAnnotationId(ann.id);
    setHighlightedAnnotationId(ann.id);
  };

  const canNativeShareFiles =
    typeof navigator !== 'undefined' && 'share' in navigator && 'canShare' in navigator;

  const downloadFileLocally = (file: File) => {
    const url = URL.createObjectURL(file);
    const a = window.document.createElement('a');
    a.href = url;
    a.download = file.name;
    window.document.body.appendChild(a);
    a.click();
    window.document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
    showToast(`${t.projectExportedToast}: ${file.name}`);
  };

  const handleExportProjectFile = async (useNativeShare: boolean) => {
    if (!activeProject || isTransferringProject) return;

    // If a large project package was already prepared on the previous tap, share it synchronously right inside the user gesture!
    if (useNativeShare && preparedShareFile) {
      const readyFile = preparedShareFile;
      setPreparedShareFile(null);
      try {
        await navigator.share({
          title: activeProject.name,
          files: [readyFile]
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        downloadFileLocally(readyFile);
        return;
      }
    }

    setIsTransferringProject('export');
    try {
      if (useNativeShare && typeof navigator !== 'undefined' && 'canShare' in navigator) {
        const shareFile = await exportProjectShareableContainer(activeProject.id);
        if (navigator.canShare({ files: [shareFile] })) {
          try {
            await navigator.share({
              title: activeProject.name,
              files: [shareFile]
            });
            return;
          } catch (shareErr) {
            if (shareErr instanceof Error && shareErr.name === 'AbortError') return;
            // If user gesture expired while packing a huge video project, cache file for instant 1-tap share OR download automatically
            if (shareErr instanceof Error && shareErr.name === 'NotAllowedError') {
              setPreparedShareFile(shareFile);
              downloadFileLocally(shareFile);
              return;
            }
          }
        }
        downloadFileLocally(shareFile);
        return;
      }

      const zipFile = await exportProjectPortableBundle(activeProject.id);
      downloadFileLocally(zipFile);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      console.error('Project export error:', err);
      alert('Не удалось экспортировать пакет проекта.');
    } finally {
      setIsTransferringProject(null);
    }
  };

  const handleImportProjectFile = async (file: File) => {
    if (isTransferringProject) return;
    setIsTransferringProject('import');
    try {
      const summary = await importProjectPortableBundle(file);
      setActiveDocumentId(null);
      setActiveProjectId(summary.projectId);
      showToast(
        `${t.projectImportedToast}: ${summary.projectName} (${summary.docsCount} PDF, ${summary.pinsCount} #)`
      );
    } catch (err) {
      console.error('Project import error:', err);
      alert('Не удалось открыть файл проекта (.picuah.zip / .json).');
    } finally {
      setIsTransferringProject(null);
    }
  };

  const handleExportPdfReport = async () => {
    if (!activeProject || !activeDocument) return;
    setIsExportingReport(true);
    try {
      await exportAnnotatedSupervisionReport({
        project: activeProject,
        document: activeDocument,
        annotations: documentAnnotations,
        mediaByAnnotation: mediaByAnnotationMap,
        lang
      });
    } catch (err) {
      console.error('Report export failed:', err);
    } finally {
      setIsExportingReport(false);
    }
  };

  const handleExportProjectSummaryReport = async () => {
    if (!activeProject) return;
    setIsExportingReport(true);
    try {
      await exportProjectNotesSummaryReport({
        project: activeProject,
        documents,
        annotations: projectAnnotations,
        mediaByAnnotation: mediaByAnnotationMap,
        lang
      });
    } catch (err) {
      console.error('Project summary report failed:', err);
    } finally {
      setIsExportingReport(false);
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="app-frame">
      {/* Top Technical Title-Block Header (hidden when viewing a drawing in immersive fullscreen) */}
      {!(activeDocument && isFullscreen) && (
        <header className="topbar">
          <div className="topbar-start">
            {activeDocument ? (
              <button
                type="button"
                className="btn-back-drawings"
                onClick={() => {
                  setActiveDocumentId(null);
                  setHighlightedAnnotationId(null);
                }}
                aria-label={t.backToDrawings}
              >
                <ArrowLeft size={16} className="rtl-flip" />
                <span className="hide-xxs">{t.backToDrawings}</span>
              </button>
            ) : (
              <div className="brand-lockup">
                <span className="brand-mark" aria-hidden="true" />
                <div>
                  <div className="brand-name">{t.appTitle}</div>
                  <div className="brand-sub">{t.appSubtitle}</div>
                </div>
              </div>
            )}

            {activeDocument && (
              <select
                className="active-sheet-switcher"
                value={activeDocument.id}
                onChange={(e) => {
                  setActiveDocumentId(e.target.value);
                  setCurrentPage(1);
                }}
                aria-label={t.drawingsRegister}
              >
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.sheetCode} — {d.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="topbar-end">
            <span className={`net-pill hide-xxs ${isOnline ? 'is-online' : 'is-offline'}`}>
              {isOnline ? <Wifi size={13} /> : <WifiOff size={13} />}
              <span className="hide-xs">{isOnline ? t.onlineStatus : t.offlineStatus}</span>
            </span>

            <button
              type="button"
              className="btn-top-action"
              onClick={handleToggleFullscreen}
              title={isFullscreen ? t.exitFullscreen : t.enterFullscreen}
              aria-label={isFullscreen ? t.exitFullscreen : t.enterFullscreen}
            >
              {isFullscreen ? <Shrink size={15} /> : <Expand size={15} />}
            </button>

            <button
              type="button"
              className="btn-top-action"
              onClick={() => setIsQrOpen(true)}
              title={t.mobileQrTitle}
            >
              <QrCode size={15} />
              <span className="hide-xs">{t.mobileQrBtn}</span>
            </button>

            <button
              type="button"
              className="btn-top-action"
              onClick={() => setIsCloudOpen(true)}
              title={t.cloudModalTitle}
            >
              <Cloud size={15} />
              <span className="hide-xs">{t.cloudSync}</span>
            </button>

            <div className="lang-switcher" role="group" aria-label="Language">
              {(['ru', 'he', 'en'] as Language[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  className={`lang-btn ${lang === code ? 'is-active' : ''}`}
                  onClick={() => setLang(code)}
                >
                  {code === 'ru' ? 'RU' : code === 'he' ? 'עב' : 'EN'}
                </button>
              ))}
            </div>
          </div>
        </header>
      )}

      {/* Hidden PDF File Input & Synchronous iOS Safari Quick Camera Inputs */}
      <input
        ref={pdfUploadInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        hidden
        onChange={handlePdfUpload}
      />
      <input
        ref={projectImportInputRef}
        type="file"
        accept=".zip,.pdf,.json,application/zip,application/pdf,application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) handleImportProjectFile(f);
        }}
      />
      <input
        ref={quickMobilePhotoRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => handleQuickMobileMediaPicked(e, 'photo')}
      />
      <input
        ref={quickMobileVideoRef}
        type="file"
        accept="video/*"
        capture="environment"
        hidden
        onChange={(e) => handleQuickMobileMediaPicked(e, 'video')}
      />
      <input
        ref={quickMobileAudioRef}
        type="file"
        accept="audio/*"
        capture
        hidden
        onChange={(e) => handleQuickMobileMediaPicked(e, 'audio')}
      />

      {/* Main Content Area: Full-Bleed Blueprint Viewer OR Project Drawing Register & Remarks Log */}
      {activeDocument ? (
        <main className="workspace-canvas-main">
          <PdfBlueprintViewer
            document={activeDocument}
            annotations={documentAnnotations}
            mediaCountByAnnotation={mediaCountByAnnotation}
            selectedAnnotationId={selectedAnnotationId}
            highlightedAnnotationId={highlightedAnnotationId}
            currentPage={currentPage}
            onPageChange={setCurrentPage}
            onQuickPinAction={handleQuickPinAction}
            onSelectPin={(ann) => {
              setQuickSession(null);
              setSelectedAnnotationId(ann.id);
              setIsAnnotationSheetOpen(true);
            }}
            onExportReport={handleExportPdfReport}
            isExportingReport={isExportingReport}
            isFullscreen={isFullscreen}
            onToggleFullscreen={handleToggleFullscreen}
            lang={lang}
          />
          <QuickCaptureOverlay
            session={quickSession}
            projectCategory={activeProject?.category || ''}
            lang={lang}
            onComplete={(msg) => {
              setQuickSession(null);
              showToast(msg);
            }}
            onCancel={async (deleteAnnId) => {
              setQuickSession(null);
              if (deleteAnnId) {
                await handleDeleteAnnotation(deleteAnnId);
              }
            }}
          />
        </main>
      ) : (
        <main
          className="register-main"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const dropped = e.dataTransfer.files?.[0];
            if (!dropped) return;
            const lower = dropped.name.toLowerCase();
            if (
              lower.endsWith('.zip') ||
              lower.endsWith('.json') ||
              lower.endsWith('.picuah.pdf')
            ) {
              handleImportProjectFile(dropped);
            }
          }}
        >
          {/* Project Strip & Primary Upload CTA */}
          <section className="project-title-block">
            <div className="project-selector-area">
              <label className="sr-only" htmlFor="project-select">
                {t.projects}
              </label>
              <div className="project-select-row">
                <select
                  id="project-select"
                  className="project-dropdown"
                  value={activeProject?.id || ''}
                  onChange={(e) => setActiveProjectId(e.target.value)}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn-secondary-compact"
                  onClick={() => setIsNewProjectOpen(true)}
                >
                  <FolderPlus size={15} />
                  <span>{t.newProject}</span>
                </button>
              </div>
              {activeProject && (
                <div className="project-location-meta">
                  {activeProject.location && <span>{activeProject.location}</span>}
                  <label className="project-category-inline">
                    <span>{t.categoryLabel}:</span>
                    <input
                      type="text"
                      className="field-input compact"
                      value={activeProject.category || ''}
                      onChange={(e) => handleProjectCategoryChange(e.target.value)}
                      placeholder={t.categoryPlaceholder}
                      aria-label={t.categoryLabel}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn-secondary-compact"
                    onClick={() => setIsLocationsOpen(true)}
                  >
                    <MapPin size={14} />
                    <span>
                      {t.locationsBtn}
                      {(activeProject.checkedLocations?.length || 0) > 0
                        ? ` (${activeProject.checkedLocations!.length})`
                        : ''}
                    </span>
                  </button>
                  <span className="mono-text">{t.offlineReady}</span>
                </div>
              )}
            </div>

            <div className="project-cta-area">
              <div className="project-transfer-row">
                <button
                  type="button"
                  className="btn-secondary-compact"
                  disabled={!activeProject || isTransferringProject !== null}
                  onClick={() => handleExportProjectFile(false)}
                  title={t.exportBackupJson}
                >
                  <Download size={15} />
                  <span>
                    {isTransferringProject === 'export' ? t.exportingProject : t.exportProjectBtn}
                  </span>
                </button>

                {canNativeShareFiles && (
                  <button
                    type="button"
                    className="btn-secondary-compact"
                    disabled={!activeProject || isTransferringProject !== null}
                    onClick={() => handleExportProjectFile(true)}
                    title={t.shareViaSystem}
                  >
                    <Share2 size={15} />
                    <span>{t.shareProjectBtn}</span>
                  </button>
                )}

                <button
                  type="button"
                  className="btn-secondary-compact"
                  disabled={isTransferringProject !== null}
                  onClick={() => projectImportInputRef.current?.click()}
                  title={t.importBackupJson}
                >
                  <FolderOpen size={15} />
                  <span>
                    {isTransferringProject === 'import' ? t.importingProject : t.openProjectBtn}
                  </span>
                </button>
              </div>

              <button
                type="button"
                className="btn-primary-upload"
                disabled={isUploadingPdf || !activeProject}
                onClick={() => pdfUploadInputRef.current?.click()}
              >
                <FilePlus2 size={18} />
                <span>{isUploadingPdf ? t.uploadingPdf : t.uploadPdf}</span>
              </button>
            </div>
          </section>

          {/* Navigation Tabs + Quick Search Shortcut */}
          <div className="register-nav-bar">
            <div className="register-tabs">
              <button
                type="button"
                className={`reg-tab ${activeTab === 'drawings' ? 'is-active' : ''}`}
                onClick={() => setActiveTab('drawings')}
              >
                <FileText size={16} />
                <span>{t.drawingsRegister}</span>
                <span className="tab-count mono-text">{documents.length}</span>
              </button>

              <button
                type="button"
                className={`reg-tab ${activeTab === 'remarks' ? 'is-active' : ''}`}
                onClick={() => setActiveTab('remarks')}
              >
                <ListChecks size={16} />
                <span>{t.allRemarks}</span>
                <span className="tab-count mono-text">{projectAnnotations.length}</span>
              </button>
            </div>

            {activeTab === 'drawings' && (
              <div className="quick-search-jump">
                <Search size={15} />
                <input
                  type="search"
                  value={globalSearch}
                  placeholder={t.searchPlaceholder}
                  onChange={(e) => {
                    setGlobalSearch(e.target.value);
                    if (e.target.value.trim()) {
                      setActiveTab('remarks');
                    }
                  }}
                />
              </div>
            )}
          </div>

          {activeTab === 'drawings' ? (
            documents.length === 0 ? (
              <div className="empty-drawings-state">
                <FileText size={32} />
                <h2>{t.noDrawingsYet}</h2>
                <p>{t.noDrawingsHint}</p>
                <button
                  type="button"
                  className="btn-primary-upload"
                  onClick={() => pdfUploadInputRef.current?.click()}
                >
                  <FilePlus2 size={17} />
                  <span>{t.uploadPdf}</span>
                </button>
              </div>
            ) : (
              <div className="drawings-register-table">
                {documents.map((doc) => {
                  const docPins = projectAnnotations.filter((a) => a.documentId === doc.id);
                  const openCount = docPins.filter((a) => a.status !== 'resolved').length;
                  const isSample = doc.sheetCode === 'S-101' && doc.name.startsWith('S-101_');

                  return (
                    <div
                      key={doc.id}
                      className="drawing-register-row"
                      onClick={() => {
                        setActiveDocumentId(doc.id);
                        setCurrentPage(doc.lastOpenedPage || 1);
                      }}
                    >
                      <div className="sheet-code-cell mono-text">{doc.sheetCode}</div>

                      <div className="sheet-info-cell">
                        <div className="sheet-name-line">
                          <span className="sheet-filename">{doc.name}</span>
                          {isSample && <span className="sample-tag">{t.demoDrawingBadge}</span>}
                        </div>
                        <div className="sheet-sub-meta mono-text">
                          <span>
                            {doc.pageCount} {t.pages}
                          </span>
                          <span>{formatBytes(doc.fileSize)}</span>
                          <span>{t.offlineReady}</span>
                        </div>
                      </div>

                      <div className="sheet-stats-cell">
                        <span className="pins-stat-pill">
                          <strong>{docPins.length}</strong> {t.pinsCount}
                        </span>
                        {openCount > 0 && (
                          <span className="open-stat-pill">
                            {openCount} {t.openPins}
                          </span>
                        )}
                      </div>

                      <div
                        className="sheet-delete-cell"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteDocument(doc.id);
                        }}
                      >
                        <button
                          type="button"
                          className="icon-danger-btn"
                          aria-label={t.delete}
                          title={t.delete}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <GlobalRemarksPanel
              annotations={projectAnnotations}
              documents={documents}
              mediaList={projectMedia}
              searchQuery={globalSearch}
              onSearchQueryChange={setGlobalSearch}
              onLocateAnnotation={handleLocateFromSearch}
              onOpenAnnotation={(ann) => {
                unsavedProjectNoteIdRef.current = null;
                setSelectedAnnotationId(ann.id);
                setIsAnnotationSheetOpen(true);
              }}
              onExportProjectReport={handleExportProjectSummaryReport}
              isExportingReport={isExportingReport}
              lang={lang}
            />
          )}

          {/* Thumb-Reachable Bottom-Center Project Note Button */}
          <div className="project-bottom-fab-wrap">
            <button
              type="button"
              className="fab-project-note"
              disabled={!activeProject}
              onClick={handleCreateProjectNote}
            >
              <StickyNote size={18} />
              <span>+ {t.addProjectNoteBtn}</span>
            </button>
          </div>
        </main>
      )}

      {toastMessage && (
        <div className="quick-toast" role="status">
          {toastMessage}
        </div>
      )}

      {/* Field Inspection Pin Bottom Sheet (Text + Smart Autocomplete + Photo + Video + Audio) */}
      <AnnotationSheet
        annotation={selectedAnnotation}
        projectCategory={activeProject?.category || ''}
        allLocations={allLocations}
        checkedLocations={activeProject?.checkedLocations || []}
        onOpenLocationsConfig={() => setIsLocationsOpen(true)}
        mediaItems={selectedAnnotationMedia}
        open={isAnnotationSheetOpen && selectedAnnotation !== null}
        onClose={handleCloseAnnotationSheet}
        onSaveAnnotation={handleSaveAnnotation}
        onDeleteAnnotation={handleDeleteAnnotation}
        lang={lang}
      />

      {/* Inspection Locations Preset & Project Checklist Dialog */}
      <LocationsDialog
        open={isLocationsOpen}
        onClose={() => setIsLocationsOpen(false)}
        allLocations={allLocations}
        checkedLocations={activeProject?.checkedLocations || []}
        onChangeCheckedLocations={handleCheckedLocationsChange}
        onToast={showToast}
        lang={lang}
      />

      {/* Dual Cloud Sync Dialog (Microsoft OneDrive/SharePoint + Google Drive + Portable Bundle) */}
      <CloudSyncDialog
        open={isCloudOpen}
        onClose={() => setIsCloudOpen(false)}
        activeProject={activeProject}
        onImportedProject={(projId) => {
          setActiveProjectId(projId);
          setActiveDocumentId(null);
        }}
        lang={lang}
      />

      {/* Hardcoded Mobile Page QR Modal */}
      <ModalDialog
        open={isQrOpen}
        onClose={() => setIsQrOpen(false)}
        titleId="mobile-qr-dialog-title"
        title={t.mobileQrTitle}
        closeLabel={t.close}
      >
        <div className="qr-modal-box">
          {qrDataUrl && (
            <img src={qrDataUrl} alt="QR Picuah" className="qr-code-img" width={220} height={220} />
          )}
          <a
            href={PERMANENT_APP_URL}
            target="_blank"
            rel="noreferrer"
            dir="ltr"
            className="qr-url-link mono-text"
          >
            {PERMANENT_APP_URL}
          </a>
          <p className="qr-hint-text">{t.mobileQrHint}</p>
          <button
            type="button"
            className="btn-primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(PERMANENT_APP_URL);
                setCopiedUrl(true);
                window.setTimeout(() => setCopiedUrl(false), 2000);
              } catch {
                // fallback ignored
              }
            }}
          >
            {copiedUrl ? <Check size={16} /> : <Copy size={16} />}
            <span>{copiedUrl ? t.linkCopied : t.copyLink}</span>
          </button>
        </div>
      </ModalDialog>

      {/* New Project Modal */}
      <ModalDialog
        open={isNewProjectOpen}
        onClose={() => setIsNewProjectOpen(false)}
        titleId="new-project-dialog-title"
        title={t.newProject}
        closeLabel={t.close}
      >
        <form onSubmit={handleCreateProject} className="new-project-form">
          <div className="field-group">
            <label className="field-label" htmlFor="np-name">
              {t.projectName}
            </label>
            <input
              id="np-name"
              type="text"
              required
              className="field-input"
              value={newProjName}
              onChange={(e) => setNewProjName(e.target.value)}
              placeholder="ЖК Южный / מגדל דרום"
            />
          </div>

          <div className="two-col-controls">
            <div className="field-group">
              <label className="field-label" htmlFor="np-code">
                {t.projectCode}
              </label>
              <input
                id="np-code"
                type="text"
                className="field-input mono-text"
                value={newProjCode}
                onChange={(e) => setNewProjCode(e.target.value)}
                placeholder="SG-305"
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="np-loc">
                {t.projectLocation}
              </label>
              <input
                id="np-loc"
                type="text"
                className="field-input"
                value={newProjLocation}
                onChange={(e) => setNewProjLocation(e.target.value)}
                placeholder="Тель-Авив / תל אביב"
              />
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="np-category">
              {t.categoryLabel}
            </label>
            <input
              id="np-category"
              type="text"
              className="field-input"
              value={newProjCategory}
              onChange={(e) => setNewProjCategory(e.target.value)}
              placeholder={t.categoryPlaceholder}
            />
          </div>

          <div className="dialog-form-actions">
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setIsNewProjectOpen(false)}
            >
              {t.cancel}
            </button>
            <button type="submit" className="btn-primary">
              {t.createProject}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
