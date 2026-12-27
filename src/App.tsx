import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import * as pdfjsLib from 'pdfjs-dist';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Camera,
  Check,
  Cloud,
  Copy,
  Download,
  FileDown,
  FilePlus2,
  FileText,
  FileUp,
  FolderOpen,
  FolderPlus,
  Layers,
  List,
  ListChecks,
  MapPin,
  Mic,
  MoreHorizontal,
  QrCode,
  Search,
  Settings2,
  Share2,
  StickyNote,
  Trash2,
  Video,
  Wifi,
  WifiOff
} from 'lucide-react';
import {
  Annotation,
  AnnotationCategory,
  AnnotationStatus,
  Language,
  LocationItem,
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
  exportProjectShareableContainer,
  importProjectPortableBundle
} from './services/cloudSync';
import {
  composeLocationLabel,
  formatAxesLabel,
  getLocationFullLabel,
  getLocationGroupLabel,
  getLocationLevel,
  getLocationRoom,
  parseAxesString,
  parseLocationsFile
} from './services/locationParser';
import { PdfBlueprintViewer, QuickPinAction } from './components/PdfBlueprintViewer';
import {
  AnnotationEditor,
  AnnotationSavePatch,
  AnnotationSheet
} from './components/AnnotationSheet';
import { SmartComboField } from './components/SmartComboField';
import { QuickCaptureOverlay, QuickCaptureSession } from './components/QuickCaptureOverlay';
import { CloudSyncDialog } from './components/CloudSyncDialog';
import { GlobalRemarksPanel } from './components/GlobalRemarksPanel';
import { OpenNotesListPanel } from './components/OpenNotesListPanel';
import { LocationsDialog } from './components/LocationsDialog';
import { ModalDialog } from './components/ModalDialog';

export const PERMANENT_APP_URL = 'https://andreystartsev.github.io/picuah/';

export const App: React.FC = () => {
  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem('picuah_lang');
    return saved === 'he' || saved === 'en' || saved === 'ru' ? saved : 'ru';
  });

  // Viewport role posture: >= 1024px = Office Prep, Analysis & Report Workstation; < 1024px = Streamlined Site Field Capture
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );
  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const [isDragActive, setIsDragActive] = useState<boolean>(false);

  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<'drawings' | 'remarks' | 'list'>('drawings');
  const [globalSearch, setGlobalSearch] = useState<string>('');
  const [activeWalkLocation, setActiveWalkLocation] = useState<string>('');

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
  const multiDropInputRef = useRef<HTMLInputElement | null>(null);
  const unsavedProjectNoteIdRef = useRef<string | null>(null);

  // Pin-bound quick mobile media inputs
  const quickMobilePhotoRef = useRef<HTMLInputElement | null>(null);
  const quickMobileVideoRef = useRef<HTMLInputElement | null>(null);
  const quickMobileAudioRef = useRef<HTMLInputElement | null>(null);
  const pendingMobilePinCoordsRef = useRef<{
    pageNumber: number;
    xPercent: number;
    yPercent: number;
    type: 'photo' | 'video' | 'audio';
  } | null>(null);

  // Project-level 1-tap field dock media inputs
  const projectQuickPhotoRef = useRef<HTMLInputElement | null>(null);
  const projectQuickVideoRef = useRef<HTMLInputElement | null>(null);
  const projectQuickAudioRef = useRef<HTMLInputElement | null>(null);

  const t = translations[lang];

  // Track responsive desktop/mobile posture dynamically
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (ev: MediaQueryListEvent) => setIsDesktop(ev.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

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

  // Sync native browser Fullscreen API state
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

  // Seed initial structural plan on first launch
  useEffect(() => {
    seedInitialWorkspaceIfEmpty().then((projId) => {
      setActiveProjectId((prev) => prev || projId);
    });
  }, []);

  // Live reactive IndexedDB queries
  const projects = useLiveQuery(() => db.projects.orderBy('updatedAt').reverse().toArray(), []) || [];

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0] || null,
    [projects, activeProjectId]
  );

  // Locations are strictly scoped to the active project so new projects start completely clean
  const allLocations =
    useLiveQuery(
      () =>
        activeProject
          ? db.locations.where('projectId').equals(activeProject.id).sortBy('createdAt')
          : Promise.resolve([] as LocationItem[]),
      [activeProject?.id]
    ) || [];

  useEffect(() => {
    if (!activeProjectId && activeProject) {
      setActiveProjectId(activeProject.id);
    }
  }, [activeProject, activeProjectId]);

  // Restore sticky Active Walk Location per project
  useEffect(() => {
    if (!activeProject) {
      setActiveWalkLocation('');
      return;
    }
    const savedLoc = localStorage.getItem(`picuah_walk_loc_${activeProject.id}`) || '';
    setActiveWalkLocation(savedLoc);
  }, [activeProject?.id]);

  const handleWalkLocationChange = (nextLoc: string) => {
    setActiveWalkLocation(nextLoc);
    if (activeProject) {
      if (nextLoc) {
        localStorage.setItem(`picuah_walk_loc_${activeProject.id}`, nextLoc);
      } else {
        localStorage.removeItem(`picuah_walk_loc_${activeProject.id}`);
      }
    }
  };

  // Build grouped checked location options for the Walk Location selector
  const walkLocationGroups = useMemo(() => {
    const checkedList = activeProject?.checkedLocations || [];
    const checkedSet = new Set(checkedList);
    const grouped = new Map<string, Array<{ value: string; label: string }>>();
    const ungrouped: Array<{ value: string; label: string }> = [];
    const included = new Set<string>();

    for (const loc of allLocations) {
      const full = getLocationFullLabel(loc);
      if (!checkedSet.has(full) && !checkedSet.has(loc.name)) continue;
      included.add(full);
      const grp = getLocationGroupLabel(loc);
      if (grp) {
        const arr = grouped.get(grp) || [];
        arr.push({ value: full, label: full });
        grouped.set(grp, arr);
      } else {
        ungrouped.push({ value: full, label: full });
      }
    }

    for (const raw of checkedList) {
      if (!included.has(raw)) {
        included.add(raw);
        ungrouped.push({ value: raw, label: raw });
      }
    }

    if (activeWalkLocation && !included.has(activeWalkLocation)) {
      ungrouped.unshift({ value: activeWalkLocation, label: activeWalkLocation });
    }

    return { grouped, ungrouped, totalCount: included.size };
  }, [allLocations, activeProject?.checkedLocations, activeWalkLocation]);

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
        ? projectAnnotations
            .filter((a) => a.documentId === activeDocument.id)
            .sort((a, b) => a.pinNumber - b.pinNumber)
        : [],
    [projectAnnotations, activeDocument]
  );

  const selectedAnnotation = useMemo(
    () => projectAnnotations.find((a) => a.id === selectedAnnotationId) || null,
    [projectAnnotations, selectedAnnotationId]
  );

  // Selected pin belonging to the currently opened PDF sheet (for Desktop Split-View Inspector)
  const selectedDocAnnotation = useMemo(
    () =>
      activeDocument && selectedAnnotation && selectedAnnotation.documentId === activeDocument.id
        ? selectedAnnotation
        : null,
    [activeDocument, selectedAnnotation]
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

  // Distinct known Levels and Rooms across locations directory, loaded plans, and project notes
  const knownLevels = useMemo(() => {
    const set = new Set<string>();
    for (const loc of allLocations) {
      const lvl = getLocationLevel(loc);
      if (lvl) set.add(lvl);
    }
    for (const d of documents) {
      if (d.level && d.level.trim()) set.add(d.level.trim());
    }
    for (const ann of projectAnnotations) {
      if (ann.level && ann.level.trim()) set.add(ann.level.trim());
    }
    return Array.from(set).sort();
  }, [allLocations, documents, projectAnnotations]);

  const knownRooms = useMemo(() => {
    const set = new Set<string>();
    for (const loc of allLocations) {
      const rm = getLocationRoom(loc);
      if (rm) set.add(rm);
    }
    for (const ann of projectAnnotations) {
      if (ann.room && ann.room.trim()) set.add(ann.room.trim());
    }
    return Array.from(set).sort();
  }, [allLocations, projectAnnotations]);

  // Resolve initial location components for a newly created note (plan level + active walk location)
  const buildNewNoteLocationDefaults = (doc?: PdfDocument | null) => {
    const docLevel = doc?.level?.trim() || '';
    const walkRaw = activeWalkLocation.trim();
    const matchedWalk = walkRaw
      ? allLocations.find((l) => getLocationFullLabel(l) === walkRaw || l.name === walkRaw)
      : undefined;

    if (doc) {
      const walkLvl = matchedWalk ? getLocationLevel(matchedWalk) : '';
      const walkCompatible = Boolean(matchedWalk && (!docLevel || !walkLvl || walkLvl === docLevel));
      const room = walkCompatible ? getLocationRoom(matchedWalk!) || undefined : undefined;
      const level = (docLevel || walkLvl) || undefined;
      const parsedAx = walkCompatible
        ? matchedWalk!.axisLetter || matchedWalk!.axisNumber
          ? { axisLetter: matchedWalk!.axisLetter, axisNumber: matchedWalk!.axisNumber }
          : parseAxesString(matchedWalk!.axes)
        : {};
      const axes = formatAxesLabel(parsedAx.axisLetter, parsedAx.axisNumber) || undefined;
      const location =
        composeLocationLabel({
          room,
          level,
          axisLetter: parsedAx.axisLetter,
          axisNumber: parsedAx.axisNumber,
          axes
        }) || undefined;
      return {
        location,
        room,
        level,
        axisLetter: parsedAx.axisLetter,
        axisNumber: parsedAx.axisNumber,
        axes
      };
    }

    if (matchedWalk) {
      const room = getLocationRoom(matchedWalk) || undefined;
      const level = getLocationLevel(matchedWalk) || undefined;
      const parsedAx =
        matchedWalk.axisLetter || matchedWalk.axisNumber
          ? { axisLetter: matchedWalk.axisLetter, axisNumber: matchedWalk.axisNumber }
          : parseAxesString(matchedWalk.axes);
      const axes = formatAxesLabel(parsedAx.axisLetter, parsedAx.axisNumber) || undefined;
      const location =
        composeLocationLabel({
          room,
          level,
          axisLetter: parsedAx.axisLetter,
          axisNumber: parsedAx.axisNumber,
          axes
        }) ||
        walkRaw ||
        undefined;
      return {
        location,
        room,
        level,
        axisLetter: parsedAx.axisLetter,
        axisNumber: parsedAx.axisNumber,
        axes
      };
    }

    return walkRaw
      ? {
          location: walkRaw,
          room: walkRaw,
          level: undefined,
          axisLetter: undefined,
          axisNumber: undefined,
          axes: undefined
        }
      : {
          location: undefined,
          room: undefined,
          level: undefined,
          axisLetter: undefined,
          axisNumber: undefined,
          axes: undefined
        };
  };

  const handleDocumentLevelChange = async (docId: string, nextLevel: string) => {
    const clean = nextLevel.trim();
    await db.documents.update(docId, {
      level: clean || undefined,
      syncState: 'pending'
    });
    if (activeProject) {
      await db.projects.update(activeProject.id, { updatedAt: Date.now() });
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 2600);
  };

  // Detect whether a .pdf file is actually an embedded Picuah project archive (%%PICUAH_ZIP_V2%%)
  const isPicuahContainerPdf = async (file: File): Promise<boolean> => {
    const low = file.name.toLowerCase();
    if (low.endsWith('.picuah.pdf')) return true;
    if (!low.endsWith('.pdf')) return false;
    try {
      const headSlice = new Uint8Array(await file.slice(0, 65536).arrayBuffer());
      const marker = [37, 37, 80, 73, 67, 85, 65, 72, 95, 90, 73, 80, 95, 86, 50, 37, 37];
      for (let i = 0; i <= headSlice.length - marker.length; i++) {
        if (headSlice[i] === 37 && headSlice[i + 2] === 80) {
          let match = true;
          for (let j = 0; j < marker.length; j++) {
            if (headSlice[i + j] !== marker[j]) {
              match = false;
              break;
            }
          }
          if (match) return true;
        }
      }
    } catch {
      return false;
    }
    return false;
  };

  const ingestPdfFiles = async (pdfFiles: File[], openAfterUpload: boolean) => {
    if (pdfFiles.length === 0 || !activeProject) return;
    setIsUploadingPdf(true);
    try {
      let lastDocId: string | null = null;
      let currentDocCount = documents.length;

      for (const file of pdfFiles) {
        const buffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
        const pageCount = pdf.numPages;
        await pdf.destroy();

        currentDocCount += 1;
        const codeMatch = file.name.match(/^([A-Za-zА-Яа-я0-9]+-[0-9]+)/);
        const sheetCode = codeMatch ? codeMatch[1].toUpperCase() : `PDF-${currentDocCount}`;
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

      if (lastDocId && openAfterUpload && pdfFiles.length === 1) {
        setActiveDocumentId(lastDocId);
        setCurrentPage(1);
      } else if (lastDocId) {
        showToast(`PDF +${pdfFiles.length}`);
      }
    } catch (err) {
      console.error('PDF upload failed:', err);
      alert('Не удалось прочитать PDF-файл.');
    } finally {
      setIsUploadingPdf(false);
    }
  };

  const ingestLocationsFileDirectly = async (file: File) => {
    if (!activeProject) return 0;
    const entries = await parseLocationsFile(file);
    if (entries.length === 0) return 0;

    const existingMap = new Map<string, LocationItem>();
    for (const loc of allLocations) {
      existingMap.set(getLocationFullLabel(loc).toLowerCase(), loc);
    }
    const nextChecked = new Set(activeProject?.checkedLocations || []);
    const now = Date.now();

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const fullLabel = getLocationFullLabel(entry);
      const key = fullLabel.toLowerCase();
      const existing = existingMap.get(key);

      if (existing) {
        const mergedTags = Array.from(new Set([...(existing.tags || []), ...entry.tags]));
        await db.locations.update(existing.id, {
          room: entry.room ?? existing.room,
          level: entry.level ?? entry.floor ?? existing.level,
          floor: entry.level ?? entry.floor ?? existing.floor,
          axisLetter: entry.axisLetter ?? existing.axisLetter,
          axisNumber: entry.axisNumber ?? existing.axisNumber,
          axes: entry.axes ?? existing.axes,
          building: entry.building || existing.building,
          zone: entry.zone || existing.zone,
          tags: mergedTags
        });
      } else {
        const created: LocationItem = {
          id: generateId('loc'),
          projectId: activeProject.id,
          name: entry.name,
          room: entry.room,
          level: entry.level ?? entry.floor,
          floor: entry.level ?? entry.floor,
          axisLetter: entry.axisLetter,
          axisNumber: entry.axisNumber,
          axes: entry.axes,
          building: entry.building,
          zone: entry.zone,
          tags: entry.tags,
          createdAt: now + i
        };
        await db.locations.add(created);
        existingMap.set(key, created);
      }

      if (entry.checked === false) {
        nextChecked.delete(fullLabel);
      } else {
        nextChecked.add(fullLabel);
      }
    }

    if (activeProject) {
      await db.projects.update(activeProject.id, {
        checkedLocations: Array.from(nextChecked),
        updatedAt: Date.now()
      });
    }
    showToast(`${t.locationsImportedToast}: +${entries.length}`);
    return entries.length;
  };

  // Unified Desktop Workstation File Router (handles PDFs, .csv/.txt/.json locations, and .picuah.zip/.pdf field bundles)
  const handleUnifiedFilesDrop = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const pdfDrawings: File[] = [];

    for (const file of files) {
      const low = file.name.toLowerCase();

      if (low.endsWith('.zip')) {
        await handleImportProjectFile(file);
        continue;
      }

      if (low.endsWith('.pdf') || file.type === 'application/pdf') {
        if (await isPicuahContainerPdf(file)) {
          await handleImportProjectFile(file);
        } else {
          pdfDrawings.push(file);
        }
        continue;
      }

      if (low.endsWith('.json')) {
        try {
          const rawText = await file.text();
          const parsed = JSON.parse(rawText);
          if (parsed && typeof parsed === 'object' && 'project' in parsed && 'annotations' in parsed) {
            await handleImportProjectFile(file);
          } else {
            await ingestLocationsFileDirectly(file);
          }
        } catch {
          alert('Не удалось прочитать JSON-файл.');
        }
        continue;
      }

      if (
        low.endsWith('.csv') ||
        low.endsWith('.tsv') ||
        low.endsWith('.txt') ||
        low.endsWith('.md')
      ) {
        await ingestLocationsFileDirectly(file);
      }
    }

    if (pdfDrawings.length > 0) {
      await ingestPdfFiles(pdfDrawings, false);
    }
  };

  // Upload one or more PDF drawings via button
  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const list = Array.from(files).filter(
      (f) => f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf'
    );
    e.target.value = '';
    await ingestPdfFiles(list, true);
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

  // Pin-level quick mobile media handler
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

    const locDefaults = buildNewNoteLocationDefaults(activeDocument);
    const newAnn: Annotation = {
      id: annId,
      projectId: activeProject.id,
      documentId: activeDocument.id,
      pinNumber,
      pageNumber: coords.pageNumber,
      xPercent: coords.xPercent,
      yPercent: coords.yPercent,
      text: '',
      ...locDefaults,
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

  // Project-level 1-tap mobile dock media handler (Photo / Video / Android Audio without opening a drawing)
  const handleProjectQuickMediaPicked = async (
    e: React.ChangeEvent<HTMLInputElement>,
    mediaType: 'photo' | 'video' | 'audio'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeProject) return;

    const projectOnlyNotes = projectAnnotations.filter((a) => !a.documentId);
    const maxNum = projectOnlyNotes.reduce((max, a) => Math.max(max, a.pinNumber), 0);
    const now = Date.now();
    const noteNumber = maxNum + 1;
    const noteId = generateId('note');

    const locDefaults = buildNewNoteLocationDefaults(null);
    const newNote: Annotation = {
      id: noteId,
      projectId: activeProject.id,
      documentId: '',
      pinNumber: noteNumber,
      pageNumber: 0,
      xPercent: 0,
      yPercent: 0,
      text: '',
      ...locDefaults,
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
      annotationId: noteId,
      documentId: '',
      projectId: activeProject.id,
      type: mediaType,
      mimeType: inferMediaMime(file, mediaType, ext),
      blob: file,
      fileName: `Note${noteNumber}_${mediaType}_${now}.${ext}`,
      createdAt: now,
      syncState: 'pending'
    };

    await db.annotations.add(newNote);
    await db.media.add(mediaItem);
    await db.projects.update(activeProject.id, { updatedAt: now });
    setSelectedAnnotationId(noteId);
    showToast(`${t.quickSavedToast} #${noteNumber}`);
  };

  // Trigger 1-tap capture from Mobile Field Bottom Dock on Project Hub
  const handleProjectDockQuickAction = async (mode: 'photo' | 'video' | 'audio' | 'note') => {
    if (!activeProject) return;

    if (mode === 'note') {
      await handleCreateProjectNote();
      return;
    }

    if ((mode === 'photo' || mode === 'video') && isMobileDevice()) {
      if (mode === 'photo') projectQuickPhotoRef.current?.click();
      else projectQuickVideoRef.current?.click();
      return;
    }

    if (mode === 'audio' && isAndroidDevice()) {
      projectQuickAudioRef.current?.click();
      return;
    }

    // Synchronous getUserMedia inside user gesture for iOS Safari / Desktop fallback
    const audioStreamPromise =
      mode === 'audio' && navigator.mediaDevices && 'getUserMedia' in navigator.mediaDevices
        ? navigator.mediaDevices.getUserMedia({ audio: true })
        : undefined;

    const projectOnlyNotes = projectAnnotations.filter((a) => !a.documentId);
    const maxNum = projectOnlyNotes.reduce((max, a) => Math.max(max, a.pinNumber), 0);
    const now = Date.now();
    const locDefaults = buildNewNoteLocationDefaults(null);
    const newNote: Annotation = {
      id: generateId('note'),
      projectId: activeProject.id,
      documentId: '',
      pinNumber: maxNum + 1,
      pageNumber: 0,
      xPercent: 0,
      yPercent: 0,
      text: '',
      ...locDefaults,
      category: activeProject.category || '',
      status: 'open',
      createdAt: now,
      updatedAt: now,
      syncState: 'pending'
    };
    await db.annotations.add(newNote);
    await db.projects.update(activeProject.id, { updatedAt: now });
    setSelectedAnnotationId(newNote.id);
    setIsAnnotationSheetOpen(false);
    setQuickSession({ mode, annotation: newNote, audioStreamPromise });
  };

  const handleQuickPinAction = async (
    action: QuickPinAction,
    pageNumber: number,
    xPercent: number,
    yPercent: number
  ) => {
    if (!activeProject || !activeDocument) return;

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

    const audioStreamPromise =
      action === 'audio' && navigator.mediaDevices && 'getUserMedia' in navigator.mediaDevices
        ? navigator.mediaDevices.getUserMedia({ audio: true })
        : undefined;

    const maxPin = documentAnnotations.reduce((max, a) => Math.max(max, a.pinNumber), 0);
    const now = Date.now();
    const locDefaults = buildNewNoteLocationDefaults(activeDocument);
    const newAnn: Annotation = {
      id: generateId('ann'),
      projectId: activeProject.id,
      documentId: activeDocument.id,
      pinNumber: maxPin + 1,
      pageNumber,
      xPercent,
      yPercent,
      text: '',
      ...locDefaults,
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
      // On Desktop Split-View (non-fullscreen), inspect inline in right pane instead of blocking the drawing
      if (isDesktop && !isFullscreen) {
        setIsInspectorOpen(true);
        setIsAnnotationSheetOpen(false);
      } else {
        setIsAnnotationSheetOpen(true);
      }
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
    const locDefaults = buildNewNoteLocationDefaults(null);
    const newNote: Annotation = {
      id: generateId('note'),
      projectId: activeProject.id,
      documentId: '',
      pinNumber: maxNum + 1,
      pageNumber: 0,
      xPercent: 0,
      yPercent: 0,
      text: '',
      ...locDefaults,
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

  const handleSaveAnnotation = async (id: string, patch: AnnotationSavePatch) => {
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

  const handleQuickStatusChange = async (annotationId: string, nextStatus: AnnotationStatus) => {
    const now = Date.now();
    await db.annotations.update(annotationId, {
      status: nextStatus,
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
      // Only discard an untouched blank draft (ignore auto-prefilled walk location if user typed nothing & attached nothing)
      if (ann && !ann.documentId && !ann.text.trim() && attachedCount === 0) {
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
    if (isDesktop) {
      setIsInspectorOpen(true);
    }
  };

  const canNativeShareFiles =
    typeof navigator !== 'undefined' && 'share' in navigator && 'canShare' in navigator;

  const downloadFileLocally = (file: File) => {
    // Force octet-stream Blob URL on download so iOS Safari saves .picuah.pdf to Files instead of navigating the tab
    const downloadBlob = new Blob([file], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(downloadBlob);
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

    if (preparedShareFile) {
      const readyFile = preparedShareFile;
      if (useNativeShare && typeof navigator !== 'undefined' && 'canShare' in navigator) {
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
      } else if (!useNativeShare) {
        downloadFileLocally(readyFile);
        return;
      }
    }

    setIsTransferringProject('export');
    try {
      // Unified container for both "Save project" and "Share": .picuah.pdf (PDF cover + embedded ZIP)
      const shareFile = await exportProjectShareableContainer(activeProject.id);

      if (useNativeShare && typeof navigator !== 'undefined' && 'canShare' in navigator) {
        if (navigator.canShare({ files: [shareFile] })) {
          try {
            await navigator.share({
              title: activeProject.name,
              files: [shareFile]
            });
            return;
          } catch (shareErr) {
            if (shareErr instanceof Error && shareErr.name === 'AbortError') return;
            if (shareErr instanceof Error && shareErr.name === 'NotAllowedError') {
              setPreparedShareFile(shareFile);
              downloadFileLocally(shareFile);
              return;
            }
          }
        }
      }

      setPreparedShareFile(shareFile);
      downloadFileLocally(shareFile);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      console.error('Project export error:', err);
      alert('Не удалось сохранить пакет проекта.');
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
      alert('Не удалось открыть файл проекта (.picuah.pdf / .zip / .json).');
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

  const handleExportProjectSummaryReport = async (
    targetAnnotations?: Annotation[],
    filterSummary?: string
  ) => {
    if (!activeProject) return;
    setIsExportingReport(true);
    try {
      await exportProjectNotesSummaryReport({
        project: activeProject,
        documents,
        annotations: targetAnnotations || projectAnnotations,
        mediaByAnnotation: mediaByAnnotationMap,
        lang,
        filterSummary
      });
    } catch (err) {
      console.error('Project summary report failed:', err);
    } finally {
      setIsExportingReport(false);
    }
  };

  const openAnnotationsCount = useMemo(
    () => projectAnnotations.filter((a) => a.status === 'open').length,
    [projectAnnotations]
  );

  const backHubLabel =
    activeTab === 'list'
      ? t.openListTab
      : activeTab === 'remarks'
        ? t.allRemarks
        : t.backToDrawings;
  const formatBytes = (bytes: number) => {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const renderWalkLocationOptions = () => (
    <>
      <option value="">{t.activeWalkLocationNone}</option>
      {walkLocationGroups.ungrouped.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
      {Array.from(walkLocationGroups.grouped.entries()).map(([grpLabel, opts]) => (
        <optgroup key={grpLabel} label={grpLabel}>
          {opts.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );

  return (
    <div className="app-frame">
      {/* Top Bar: Clean & minimal on Mobile Field view; Full workstation controls on Desktop */}
      {!(activeDocument && isFullscreen) && (
        <header className="topbar">
          <div className="topbar-start">
            {activeDocument ? (
              <>
                <button
                  type="button"
                  className="btn-back-drawings"
                  onClick={() => {
                    setActiveDocumentId(null);
                    setHighlightedAnnotationId(null);
                  }}
                  aria-label={backHubLabel}
                >
                  <ArrowLeft size={16} className="rtl-flip" />
                  <span className="hide-xxs">{backHubLabel}</span>
                </button>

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
                      {d.level ? ` (${d.level})` : ''}
                    </option>
                  ))}
                </select>
              </>
            ) : isDesktop ? (
              <div className="brand-lockup">
                <span className="brand-mark" aria-hidden="true" />
                <div className="brand-name">{t.appTitle}</div>
              </div>
            ) : (
              /* Mobile Project Hub Topbar: inline project switcher without bulky office title-block */
              <div className="mobile-brand-project-bar">
                <span className="brand-mark" aria-hidden="true" />
                <label className="sr-only" htmlFor="mobile-topbar-project">
                  {t.projects}
                </label>
                <select
                  id="mobile-topbar-project"
                  className="topbar-project-select"
                  value={activeProject?.id || ''}
                  onChange={(e) => setActiveProjectId(e.target.value)}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="topbar-end">
            <span
              className={`net-pill ${isOnline ? 'is-online' : 'is-offline'}`}
              title={isOnline ? t.onlineStatus : t.offlineStatus}
            >
              {isOnline ? <Wifi size={14} /> : <WifiOff size={14} />}
              {isDesktop && <span>{isOnline ? t.onlineStatus : t.offlineStatus}</span>}
            </span>

            {isDesktop ? (
              <>
                <button
                  type="button"
                  className="btn-top-action"
                  onClick={() => setIsQrOpen(true)}
                  title={t.mobileQrTitle}
                >
                  <QrCode size={15} />
                  <span>{t.mobileQrBtn}</span>
                </button>

                <button
                  type="button"
                  className="btn-top-action"
                  onClick={() => setIsCloudOpen(true)}
                  title={t.cloudModalTitle}
                >
                  <Cloud size={15} />
                  <span>{t.cloudSync}</span>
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
              </>
            ) : (
              <button
                type="button"
                className="btn-top-action btn-mobile-more"
                onClick={() => setIsMobileMenuOpen(true)}
                aria-label={t.moreActionsBtn}
                title={t.moreActionsBtn}
              >
                <MoreHorizontal size={19} />
              </button>
            )}
          </div>
        </header>
      )}

      {/* Hidden File & Synchronous Mobile Media Capture Inputs */}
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
          if (f) void handleImportProjectFile(f);
        }}
      />
      <input
        ref={multiDropInputRef}
        type="file"
        accept=".pdf,.csv,.tsv,.txt,.md,.json,.zip,application/pdf,application/zip,application/json,text/csv,text/plain"
        multiple
        hidden
        onChange={(e) => {
          const fl = e.target.files;
          if (fl && fl.length > 0) {
            const copy = Array.from(fl);
            e.target.value = '';
            void handleUnifiedFilesDrop(copy);
          }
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
      <input
        ref={projectQuickPhotoRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => handleProjectQuickMediaPicked(e, 'photo')}
      />
      <input
        ref={projectQuickVideoRef}
        type="file"
        accept="video/*"
        capture="environment"
        hidden
        onChange={(e) => handleProjectQuickMediaPicked(e, 'video')}
      />
      <input
        ref={projectQuickAudioRef}
        type="file"
        accept="audio/*"
        capture
        hidden
        onChange={(e) => handleProjectQuickMediaPicked(e, 'audio')}
      />

      {/* Main Content Area: Blueprint Workspace (Split-View on Desktop, Clean Full-Bleed on Mobile) OR Project Hub */}
      {activeDocument ? (
        <main
          className={`workspace-canvas-main ${
            isDesktop && !isFullscreen && isInspectorOpen ? 'is-split-desktop' : ''
          }`}
        >
          <PdfBlueprintViewer
            document={activeDocument}
            knownLevels={knownLevels}
            onChangeDocumentLevel={(nextLvl) =>
              void handleDocumentLevelChange(activeDocument.id, nextLvl)
            }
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
              if (isDesktop && !isFullscreen) {
                setIsInspectorOpen(true);
                setIsAnnotationSheetOpen(false);
              } else {
                setIsAnnotationSheetOpen(true);
              }
            }}
            onExportReport={handleExportPdfReport}
            isExportingReport={isExportingReport}
            isFullscreen={isFullscreen}
            onToggleFullscreen={handleToggleFullscreen}
            isDesktop={isDesktop}
            isInspectorOpen={isInspectorOpen}
            onToggleInspector={() => setIsInspectorOpen((v) => !v)}
            lang={lang}
          />

          {/* Desktop Split-View Right Inspector Sidebar (Review field audio/photos & edit formal report text next to drawing) */}
          {isDesktop && !isFullscreen && isInspectorOpen && (
            <aside className="desktop-inspector-pane" aria-label={t.inspectorPanelTitle}>
              <div className="inspector-pins-strip">
                <div className="inspector-pins-header">
                  <strong>
                    {t.sheetPinsListTitle} ({documentAnnotations.length})
                  </strong>
                  <button
                    type="button"
                    className="btn-secondary-compact"
                    disabled={isExportingReport}
                    onClick={handleExportPdfReport}
                  >
                    <FileDown size={14} />
                    <span>{t.exportReport}</span>
                  </button>
                </div>

                {documentAnnotations.length === 0 ? (
                  <p className="inspector-empty-note">{t.noPinsOnSheetYet}</p>
                ) : (
                  <div className="inspector-pin-chips">
                    {documentAnnotations.map((pin) => {
                      const isSel = selectedDocAnnotation?.id === pin.id;
                      const mCount = mediaCountByAnnotation.get(pin.id) || 0;
                      return (
                        <button
                          key={pin.id}
                          type="button"
                          className={`inspector-pin-chip status-${pin.status} ${
                            isSel ? 'is-selected' : ''
                          }`}
                          onClick={() => {
                            if (pin.pageNumber !== currentPage) {
                              setCurrentPage(pin.pageNumber);
                            }
                            setSelectedAnnotationId(pin.id);
                            setHighlightedAnnotationId(pin.id);
                          }}
                          title={pin.text || `#${pin.pinNumber}`}
                        >
                          <span className="mono-text">#{pin.pinNumber}</span>
                          {activeDocument.pageCount > 1 && (
                            <span className="chip-page mono-text">p.{pin.pageNumber}</span>
                          )}
                          {mCount > 0 && <span className="chip-media-dot" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="inspector-editor-scroll">
                {selectedDocAnnotation && (
                  <AnnotationEditor
                    annotation={selectedDocAnnotation}
                    projectCategory={activeProject?.category || ''}
                    allLocations={allLocations}
                    knownLevels={knownLevels}
                    knownRooms={knownRooms}
                    checkedLocations={activeProject?.checkedLocations || []}
                    onOpenLocationsConfig={() => setIsLocationsOpen(true)}
                    mediaItems={selectedAnnotationMedia}
                    active={true}
                    mode="inline"
                    onSaveAnnotation={handleSaveAnnotation}
                    onDeleteAnnotation={handleDeleteAnnotation}
                    lang={lang}
                  />
                )}
              </div>
            </aside>
          )}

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
          className={`register-main ${isDragActive ? 'is-drag-over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            if (!isDragActive) setIsDragActive(true);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) {
              setIsDragActive(false);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragActive(false);
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              void handleUnifiedFilesDrop(e.dataTransfer.files);
            }
          }}
        >
          {isDragActive && (
            <div className="drop-overlay-banner" role="status">
              <FileUp size={20} />
              <span>{t.dropActiveOverlay}</span>
            </div>
          )}

          {isDesktop ? (
            /* DESKTOP OFFICE PREPARATION & HANDOFF WORKSTATION */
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
                    {activeProject.location && activeProject.location !== '—' && (
                      <span>{activeProject.location}</span>
                    )}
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
                  </div>
                )}
              </div>

              <div className="project-cta-area">
                <div className="project-transfer-row">
                  <button
                    type="button"
                    className="btn-secondary-compact"
                    disabled={!activeProject}
                    onClick={handleCreateProjectNote}
                  >
                    <StickyNote size={15} />
                    <span>+ {t.addProjectNoteBtn}</span>
                  </button>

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
                    className="btn-primary-upload"
                    disabled={isUploadingPdf || !activeProject}
                    onClick={() => pdfUploadInputRef.current?.click()}
                  >
                    <FilePlus2 size={18} />
                    <span>{isUploadingPdf ? t.uploadingPdf : t.uploadPdf}</span>
                  </button>
                </div>
              </div>
            </section>
          ) : (
            /* MOBILE FIELD STRIP: Zero administrative noise — just Sticky Active Walk Location */
            <section className="mobile-walk-location-bar" aria-label={t.activeWalkLocationLabel}>
              <MapPin size={16} className="walk-pin-icon" aria-hidden="true" />
              <select
                className="walk-location-select"
                value={activeWalkLocation}
                onChange={(e) => handleWalkLocationChange(e.target.value)}
                aria-label={t.activeWalkLocationLabel}
              >
                {renderWalkLocationOptions()}
              </select>
              <button
                type="button"
                className="btn-walk-config"
                onClick={() => setIsLocationsOpen(true)}
                aria-label={t.locationsBtn}
                title={t.locationsBtn}
              >
                <Settings2 size={16} />
                {walkLocationGroups.totalCount > 0 && (
                  <span className="mono-text">{walkLocationGroups.totalCount}</span>
                )}
              </button>
            </section>
          )}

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

              <button
                type="button"
                className={`reg-tab ${activeTab === 'list' ? 'is-active' : ''}`}
                onClick={() => setActiveTab('list')}
              >
                <List size={16} />
                <span>{t.openListTab}</span>
                <span className="tab-count is-open-count mono-text">{openAnnotationsCount}</span>
              </button>
            </div>

            {activeTab === 'drawings' && isDesktop && (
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
                <div className="empty-drawings-actions">
                  <button
                    type="button"
                    className="btn-primary-upload"
                    onClick={() => pdfUploadInputRef.current?.click()}
                  >
                    <FilePlus2 size={17} />
                    <span>{t.uploadPdf}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary-compact"
                    onClick={() => projectImportInputRef.current?.click()}
                  >
                    <FolderOpen size={16} />
                    <span>{t.openProjectBtn}</span>
                  </button>
                </div>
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
                          {isDesktop && <span>{t.offlineReady}</span>}
                        </div>
                      </div>

                      <div className="sheet-stats-cell">
                        <div
                          className="plan-level-inline"
                          onClick={(e) => e.stopPropagation()}
                          title={t.levelLabel}
                        >
                          <Layers size={13} className="level-icon-muted" aria-hidden="true" />
                          <SmartComboField
                            value={doc.level || ''}
                            options={knownLevels}
                            placeholder={t.levelLabel}
                            customOptionLabel={t.customValueOption}
                            compact
                            className="plan-row-level-combo"
                            onChange={(val) => void handleDocumentLevelChange(doc.id, val)}
                          />
                        </div>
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
          ) : activeTab === 'list' ? (
            <OpenNotesListPanel
              annotations={projectAnnotations}
              documents={documents}
              mediaCountByAnnotation={mediaCountByAnnotation}
              onLocateAnnotation={handleLocateFromSearch}
              onOpenAnnotation={(ann) => {
                unsavedProjectNoteIdRef.current = null;
                setSelectedAnnotationId(ann.id);
                setIsAnnotationSheetOpen(true);
              }}
              lang={lang}
            />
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
              onQuickStatusChange={handleQuickStatusChange}
              onExportProjectReport={(filteredAnns, summaryLabel) =>
                void handleExportProjectSummaryReport(filteredAnns, summaryLabel)
              }
              isExportingReport={isExportingReport}
              lang={lang}
            />
          )}

          {/* Mobile Thumb-Reachable 1-Tap Field Capture Dock (Photo, Video, Audio, Note) */}
          {!isDesktop && (
            <nav className="mobile-capture-dock" aria-label={t.addProjectNoteBtn}>
              <button
                type="button"
                className="dock-capture-btn"
                disabled={!activeProject}
                onClick={() => void handleProjectDockQuickAction('photo')}
              >
                <Camera size={18} />
                <span>{t.takePhoto}</span>
              </button>
              <button
                type="button"
                className="dock-capture-btn"
                disabled={!activeProject}
                onClick={() => void handleProjectDockQuickAction('video')}
              >
                <Video size={18} />
                <span>{t.recordVideo}</span>
              </button>
              <button
                type="button"
                className="dock-capture-btn"
                disabled={!activeProject}
                onClick={() => void handleProjectDockQuickAction('audio')}
              >
                <Mic size={18} />
                <span>{t.recordAudio}</span>
              </button>
              <button
                type="button"
                className="dock-capture-btn is-primary-note"
                disabled={!activeProject}
                onClick={() => void handleProjectDockQuickAction('note')}
              >
                <StickyNote size={18} />
                <span>+ {t.addProjectNoteBtn}</span>
              </button>
            </nav>
          )}

          {/* Quick Audio / Note Overlay when triggered from Project Hub */}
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
      )}

      {toastMessage && (
        <div className="quick-toast" role="status">
          {toastMessage}
        </div>
      )}

      {/* Mobile Overflow Actions & Settings Bottom Sheet (keeps field screen clutter-free) */}
      <ModalDialog
        open={isMobileMenuOpen}
        onClose={() => setIsMobileMenuOpen(false)}
        variant="sheet"
        titleId="mobile-more-menu-title"
        title={t.moreActionsBtn}
        closeLabel={t.close}
      >
        <div className="mobile-more-sheet">
          <div className="mobile-menu-group">
            <div className="mobile-menu-group-label">{t.mobileMenuPrepSection}</div>
            <div className="mobile-menu-grid">
              {canNativeShareFiles && (
                <button
                  type="button"
                  className="mobile-menu-row-btn is-accent"
                  disabled={!activeProject || isTransferringProject !== null}
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    void handleExportProjectFile(true);
                  }}
                >
                  <Share2 size={17} />
                  <span>{t.shareProjectBtn}</span>
                </button>
              )}

              <button
                type="button"
                className="mobile-menu-row-btn"
                disabled={!activeProject || isTransferringProject !== null}
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  void handleExportProjectFile(false);
                }}
              >
                <Download size={17} />
                <span>{t.exportProjectBtn}</span>
              </button>

              <button
                type="button"
                className="mobile-menu-row-btn"
                disabled={isTransferringProject !== null}
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  projectImportInputRef.current?.click();
                }}
              >
                <FolderOpen size={17} />
                <span>{t.openProjectBtn}</span>
              </button>

              <button
                type="button"
                className="mobile-menu-row-btn"
                disabled={isUploadingPdf || !activeProject}
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  pdfUploadInputRef.current?.click();
                }}
              >
                <FilePlus2 size={17} />
                <span>{t.uploadPdf}</span>
              </button>
            </div>
          </div>

          <div className="mobile-menu-group">
            <div className="mobile-menu-group-label">{t.mobileMenuProjectSection}</div>
            {activeProject && (
              <div className="field-group" style={{ marginBottom: 8 }}>
                <label className="field-label" htmlFor="mob-proj-cat">
                  {t.categoryLabel}
                </label>
                <input
                  id="mob-proj-cat"
                  type="text"
                  className="field-input"
                  value={activeProject.category || ''}
                  onChange={(e) => handleProjectCategoryChange(e.target.value)}
                  placeholder={t.categoryPlaceholder}
                />
              </div>
            )}
            <div className="mobile-menu-grid">
              <button
                type="button"
                className="mobile-menu-row-btn"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsLocationsOpen(true);
                }}
              >
                <MapPin size={17} />
                <span>
                  {t.locationsBtn}
                  {(activeProject?.checkedLocations?.length || 0) > 0
                    ? ` (${activeProject!.checkedLocations!.length})`
                    : ''}
                </span>
              </button>

              <button
                type="button"
                className="mobile-menu-row-btn"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsNewProjectOpen(true);
                }}
              >
                <FolderPlus size={17} />
                <span>{t.newProject}</span>
              </button>
            </div>
          </div>

          <div className="mobile-menu-group">
            <div className="mobile-menu-group-label">{t.mobileMenuAppSection}</div>
            <div className="mobile-menu-grid">
              <button
                type="button"
                className="mobile-menu-row-btn"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsCloudOpen(true);
                }}
              >
                <Cloud size={17} />
                <span>{t.cloudSync}</span>
              </button>

              <button
                type="button"
                className="mobile-menu-row-btn"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsQrOpen(true);
                }}
              >
                <QrCode size={17} />
                <span>{t.mobileQrBtn} (QR)</span>
              </button>
            </div>

            <div className="mobile-lang-row" role="group" aria-label="Language">
              {(['ru', 'he', 'en'] as Language[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  className={`mobile-lang-pill ${lang === code ? 'is-active' : ''}`}
                  onClick={() => setLang(code)}
                >
                  {code === 'ru' ? 'Русский (RU)' : code === 'he' ? 'עברית (HE)' : 'English (EN)'}
                </button>
              ))}
            </div>
          </div>
        </div>
      </ModalDialog>

      {/* Field Inspection Pin Bottom Sheet (used on Mobile, Fullscreen mode, and Project Notes) */}
      <AnnotationSheet
        annotation={selectedAnnotation}
        projectCategory={activeProject?.category || ''}
        allLocations={allLocations}
        knownLevels={knownLevels}
        knownRooms={knownRooms}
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
        projectId={activeProject?.id || ''}
        allLocations={allLocations}
        knownLevels={knownLevels}
        knownRooms={knownRooms}
        checkedLocations={activeProject?.checkedLocations || []}
        onChangeCheckedLocations={handleCheckedLocationsChange}
        onToast={showToast}
        lang={lang}
      />

      {/* Dual Cloud Sync Dialog */}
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

      {/* Mobile QR Modal */}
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
