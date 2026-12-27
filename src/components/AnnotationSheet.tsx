import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  ImagePlus,
  MapPin,
  Mic,
  Settings2,
  Square,
  Star,
  Trash2,
  Video
} from 'lucide-react';
import {
  Annotation,
  AnnotationCategory,
  AnnotationStatus,
  Language,
  LocationItem,
  MediaAttachment,
  MediaType
} from '../types';
import { translations } from '../i18n/translations';
import {
  composeLocationLabel,
  formatAxesLabel,
  getLocationFullLabel,
  getLocationGroupLabel,
  getLocationLevel,
  getLocationRoom,
  normalizeAxisLetter,
  normalizeAxisNumber,
  parseAxesString
} from '../services/locationParser';
import {
  AutocompleteSuggestion,
  db,
  generateId,
  recordRemarkIntoTemplates,
  searchRemarkSuggestions
} from '../db/database';
import { AxesSelectPair, SmartComboField } from './SmartComboField';
import { ModalDialog } from './ModalDialog';

export interface AnnotationSavePatch {
  text: string;
  location?: string;
  room?: string;
  level?: string;
  axisLetter?: string;
  axisNumber?: string;
  axes?: string;
  status: AnnotationStatus;
  category: AnnotationCategory;
}

export interface AnnotationEditorProps {
  annotation: Annotation | null;
  projectCategory: AnnotationCategory;
  allLocations: LocationItem[];
  knownLevels: string[];
  knownRooms: string[];
  checkedLocations: string[];
  onOpenLocationsConfig: () => void;
  mediaItems: MediaAttachment[];
  active: boolean;
  mode: 'sheet' | 'inline';
  saveTriggerRef?: React.MutableRefObject<(() => Promise<void>) | null>;
  onClose?: () => void;
  onSaveAnnotation: (
    id: string,
    patch: AnnotationSavePatch,
    pinAsTemplate: boolean
  ) => Promise<void>;
  onDeleteAnnotation: (id: string) => Promise<void>;
  lang: Language;
}

interface AnnotationSheetProps {
  annotation: Annotation | null;
  projectCategory: AnnotationCategory;
  allLocations: LocationItem[];
  knownLevels: string[];
  knownRooms: string[];
  checkedLocations: string[];
  onOpenLocationsConfig: () => void;
  mediaItems: MediaAttachment[];
  open: boolean;
  onClose: () => void;
  onSaveAnnotation: AnnotationEditorProps['onSaveAnnotation'];
  onDeleteAnnotation: (id: string) => Promise<void>;
  lang: Language;
}

const STATUSES: AnnotationStatus[] = ['open', 'in_progress', 'resolved'];

function resolveInitialLocationParts(
  ann: Annotation,
  allLocations: LocationItem[]
): {
  room: string;
  level: string;
  axisLetter: string;
  axisNumber: string;
} {
  const hasExplicitParts = Boolean(
    ann.room !== undefined ||
      ann.level !== undefined ||
      ann.axisLetter !== undefined ||
      ann.axisNumber !== undefined ||
      ann.axes !== undefined
  );

  if (hasExplicitParts) {
    const parsedAx =
      ann.axisLetter || ann.axisNumber
        ? { axisLetter: ann.axisLetter || '', axisNumber: ann.axisNumber || '' }
        : parseAxesString(ann.axes);
    return {
      room: ann.room || '',
      level: ann.level || '',
      axisLetter: parsedAx.axisLetter || '',
      axisNumber: parsedAx.axisNumber || ''
    };
  }

  const rawLoc = (ann.location || '').trim();
  if (!rawLoc) {
    return { room: '', level: '', axisLetter: '', axisNumber: '' };
  }

  const matchedPreset = allLocations.find(
    (l) => getLocationFullLabel(l) === rawLoc || l.name === rawLoc
  );
  if (matchedPreset) {
    const parsedAx =
      matchedPreset.axisLetter || matchedPreset.axisNumber
        ? {
            axisLetter: matchedPreset.axisLetter || '',
            axisNumber: matchedPreset.axisNumber || ''
          }
        : parseAxesString(matchedPreset.axes);
    return {
      room: getLocationRoom(matchedPreset),
      level: getLocationLevel(matchedPreset),
      axisLetter: parsedAx.axisLetter || '',
      axisNumber: parsedAx.axisNumber || ''
    };
  }

  return { room: rawLoc, level: '', axisLetter: '', axisNumber: '' };
}

export const AnnotationEditor: React.FC<AnnotationEditorProps> = ({
  annotation,
  projectCategory,
  allLocations,
  knownLevels,
  knownRooms,
  checkedLocations,
  onOpenLocationsConfig,
  mediaItems,
  active,
  mode,
  saveTriggerRef,
  onClose,
  onSaveAnnotation,
  onDeleteAnnotation,
  lang
}) => {
  const t = translations[lang];
  const locale = lang === 'he' ? 'he-IL' : lang === 'ru' ? 'ru-RU' : 'en-GB';

  const [text, setText] = useState<string>('');
  const [room, setRoom] = useState<string>('');
  const [level, setLevel] = useState<string>('');
  const [axisLetter, setAxisLetter] = useState<string>('');
  const [axisNumber, setAxisNumber] = useState<string>('');
  const [status, setStatus] = useState<AnnotationStatus>('open');
  const [pinAsTemplate, setPinAsTemplate] = useState<boolean>(false);
  const [suggestions, setSuggestions] = useState<AutocompleteSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState<boolean>(false);
  const [inlineSavedFlash, setInlineSavedFlash] = useState<boolean>(false);

  const dirtyDraftRef = useRef<{
    id: string;
    patch: AnnotationSavePatch;
    dirty: boolean;
  } | null>(null);

  // Audio recording state
  const [isRecordingAudio, setIsRecordingAudio] = useState<boolean>(false);
  const [audioSeconds, setAudioSeconds] = useState<number>(0);
  const audioRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioTimerRef = useRef<number | null>(null);

  // Live WebRTC camera viewfinder fallback
  const [liveCameraMode, setLiveCameraMode] = useState<'photo' | 'video' | null>(null);
  const [isRecordingVideo, setIsRecordingVideo] = useState<boolean>(false);
  const [videoSeconds, setVideoSeconds] = useState<number>(0);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const videoRecorderRef = useRef<MediaRecorder | null>(null);
  const videoChunksRef = useRef<Blob[]>([]);
  const videoTimerRef = useRef<number | null>(null);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const buildPatch = (
    nextText: string,
    nextRoom: string,
    nextLevel: string,
    nextLet: string,
    nextNum: string,
    nextStatus: AnnotationStatus
  ): AnnotationSavePatch => {
    const cleanRoom = nextRoom.trim();
    const cleanLevel = nextLevel.trim();
    const normLet = normalizeAxisLetter(nextLet);
    const normNum = normalizeAxisNumber(nextNum);
    const cleanAxes = formatAxesLabel(normLet, normNum);
    const composed = composeLocationLabel({
      room: cleanRoom,
      level: cleanLevel,
      axisLetter: normLet,
      axisNumber: normNum,
      axes: cleanAxes
    });
    return {
      text: nextText.trim(),
      location: composed,
      room: cleanRoom || undefined,
      level: cleanLevel || undefined,
      axisLetter: normLet,
      axisNumber: normNum,
      axes: cleanAxes || undefined,
      status: nextStatus,
      category: projectCategory
    };
  };

  const stopAudioRecorder = (discard: boolean) => {
    if (audioTimerRef.current !== null) {
      window.clearInterval(audioTimerRef.current);
      audioTimerRef.current = null;
    }
    if (audioRecorderRef.current && audioRecorderRef.current.state !== 'inactive') {
      if (discard) {
        audioChunksRef.current = [];
      }
      audioRecorderRef.current.stop();
    }
    setIsRecordingAudio(false);
  };

  const closeLiveCamera = () => {
    if (videoTimerRef.current !== null) {
      window.clearInterval(videoTimerRef.current);
      videoTimerRef.current = null;
    }
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((tr) => tr.stop());
      cameraStreamRef.current = null;
    }
    setIsRecordingVideo(false);
    setLiveCameraMode(null);
  };

  // Flush dirty inline draft when switching pins in desktop Split-View
  useEffect(() => {
    const prev = dirtyDraftRef.current;
    if (mode === 'inline' && prev && prev.dirty && prev.id !== annotation?.id) {
      void onSaveAnnotation(prev.id, prev.patch, false);
    }

    if (!annotation) {
      dirtyDraftRef.current = null;
      return;
    }

    const parts = resolveInitialLocationParts(annotation, allLocations);
    setText(annotation.text);
    setRoom(parts.room);
    setLevel(parts.level);
    setAxisLetter(parts.axisLetter);
    setAxisNumber(parts.axisNumber);
    setStatus(annotation.status);
    setPinAsTemplate(false);
    setShowSuggestions(false);
    setInlineSavedFlash(false);

    dirtyDraftRef.current = {
      id: annotation.id,
      patch: buildPatch(
        annotation.text,
        parts.room,
        parts.level,
        parts.axisLetter,
        parts.axisNumber,
        annotation.status
      ),
      dirty: false
    };
  }, [annotation?.id]);

  // Track dirty state for seamless inline pin switching
  useEffect(() => {
    if (!annotation || !dirtyDraftRef.current) return;
    const patch = buildPatch(text, room, level, axisLetter, axisNumber, status);
    const isDirty =
      patch.text !== annotation.text ||
      (patch.location || '') !== (annotation.location || '') ||
      (patch.room || '') !== (annotation.room || '') ||
      (patch.level || '') !== (annotation.level || '') ||
      (patch.axes || '') !== (annotation.axes || '') ||
      patch.status !== annotation.status;
    dirtyDraftRef.current = {
      id: annotation.id,
      patch,
      dirty: isDirty
    };
  }, [text, room, level, axisLetter, axisNumber, status, projectCategory, annotation]);

  useEffect(() => {
    if (!active) {
      stopAudioRecorder(true);
      closeLiveCamera();
    }
  }, [active]);

  useEffect(() => {
    if (!text.trim() || !active) {
      setSuggestions([]);
      return;
    }
    let mounted = true;
    searchRemarkSuggestions(text, projectCategory, 5).then((res) => {
      if (mounted) setSuggestions(res);
    });
    return () => {
      mounted = false;
    };
  }, [text, projectCategory, active]);

  const mediaUrls = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of mediaItems) {
      map.set(item.id, URL.createObjectURL(item.blob));
    }
    return map;
  }, [mediaItems]);

  useEffect(() => {
    return () => {
      for (const url of mediaUrls.values()) {
        URL.revokeObjectURL(url);
      }
    };
  }, [mediaUrls]);

  if (!annotation) return null;

  const isMobileTouch =
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

  const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

  const applySuggestion = (suggestionText: string) => {
    setText(suggestionText);
    setShowSuggestions(false);
  };

  const highlightMatch = (fullText: string, query: string) => {
    const q = query.trim();
    if (!q) return fullText;
    const idx = fullText.toLowerCase().indexOf(q.toLowerCase());
    if (idx === -1) return fullText;
    return (
      <>
        {fullText.slice(0, idx)}
        <mark className="ac-highlight">{fullText.slice(idx, idx + q.length)}</mark>
        {fullText.slice(idx + q.length)}
      </>
    );
  };

  const saveAttachmentBlob = async (
    blob: Blob,
    type: MediaType,
    ext: string,
    durationSec?: number
  ) => {
    const now = Date.now();
    const item: MediaAttachment = {
      id: generateId('med'),
      annotationId: annotation.id,
      documentId: annotation.documentId,
      projectId: annotation.projectId,
      type,
      mimeType:
        blob.type ||
        (type === 'photo' ? 'image/jpeg' : type === 'video' ? 'video/webm' : 'audio/webm'),
      blob,
      fileName: `Pin${annotation.pinNumber}_${type}_${now}.${ext}`,
      durationSec,
      createdAt: now,
      syncState: 'local'
    };
    await db.media.add(item);
    await db.annotations.update(annotation.id, { updatedAt: now, syncState: 'pending' });
  };

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>, forcedType?: MediaType) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    for (const file of Array.from(files)) {
      let type: MediaType = forcedType || 'photo';
      const ext = (
        file.name.split('.').pop() ||
        (type === 'photo' ? 'jpg' : type === 'audio' ? 'm4a' : 'webm')
      ).toLowerCase();
      if (!forcedType) {
        if (file.type.startsWith('video/')) type = 'video';
        else if (
          file.type.startsWith('audio/') ||
          ['m4a', 'mp3', 'ogg', 'opus', 'wav', 'aac', 'amr', '3gp'].includes(ext)
        ) {
          type = 'audio';
        } else {
          type = 'photo';
        }
      }
      await saveAttachmentBlob(file, type, ext);
    }
    e.target.value = '';
  };

  const toggleAudioRecording = async () => {
    if (isAndroid && !isRecordingAudio) {
      audioInputRef.current?.click();
      return;
    }

    if (isRecordingAudio) {
      stopAudioRecorder(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime =
        typeof MediaRecorder !== 'undefined' &&
        MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      audioChunksRef.current = [];
      const startedAt = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        if (audioChunksRef.current.length > 0) {
          const mime = recorder.mimeType || preferredMime || 'audio/mp4';
          const blob = new Blob(audioChunksRef.current, { type: mime });
          const dur = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
          const ext = mime.includes('mp4') || mime.includes('aac') ? 'm4a' : 'webm';
          await saveAttachmentBlob(blob, 'audio', ext, dur);
        }
        audioChunksRef.current = [];
      };

      audioRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingAudio(true);
      setAudioSeconds(0);
      audioTimerRef.current = window.setInterval(() => {
        setAudioSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      console.error('Microphone error:', err);
      alert('Нет доступа к микрофону. Проверьте разрешения браузера.');
    }
  };

  const triggerCameraCapture = async (captureMode: 'photo' | 'video') => {
    if (isMobileTouch) {
      if (captureMode === 'photo') photoInputRef.current?.click();
      else videoInputRef.current?.click();
      return;
    }

    if (navigator.mediaDevices && 'getUserMedia' in navigator.mediaDevices) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: captureMode === 'video'
        });
        cameraStreamRef.current = stream;
        setLiveCameraMode(captureMode);
        window.setTimeout(() => {
          if (videoPreviewRef.current) {
            videoPreviewRef.current.srcObject = stream;
            videoPreviewRef.current.play().catch(() => {});
          }
        }, 60);
        return;
      } catch {
        // Fall back to file picker if no webcam connected
      }
    }

    if (captureMode === 'photo') photoInputRef.current?.click();
    else videoInputRef.current?.click();
  };

  const snapLivePhoto = async () => {
    const videoEl = videoPreviewRef.current;
    if (!videoEl) return;
    const canvas = window.document.createElement('canvas');
    canvas.width = videoEl.videoWidth || 1280;
    canvas.height = videoEl.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      async (blob) => {
        if (blob) {
          await saveAttachmentBlob(blob, 'photo', 'jpg');
        }
        closeLiveCamera();
      },
      'image/jpeg',
      0.9
    );
  };

  const toggleLiveVideoRecording = () => {
    if (isRecordingVideo) {
      if (videoRecorderRef.current && videoRecorderRef.current.state !== 'inactive') {
        videoRecorderRef.current.stop();
      }
      if (videoTimerRef.current !== null) {
        window.clearInterval(videoTimerRef.current);
        videoTimerRef.current = null;
      }
      setIsRecordingVideo(false);
      return;
    }

    const stream = cameraStreamRef.current;
    if (!stream) return;
    const recorder = new MediaRecorder(stream);
    videoChunksRef.current = [];
    const startedAt = Date.now();

    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) videoChunksRef.current.push(ev.data);
    };
    recorder.onstop = async () => {
      if (videoChunksRef.current.length > 0) {
        const mime = recorder.mimeType || 'video/webm';
        const blob = new Blob(videoChunksRef.current, { type: mime });
        const dur = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        await saveAttachmentBlob(blob, 'video', 'webm', dur);
      }
      closeLiveCamera();
    };

    videoRecorderRef.current = recorder;
    recorder.start();
    setIsRecordingVideo(true);
    setVideoSeconds(0);
    videoTimerRef.current = window.setInterval(() => {
      setVideoSeconds((s) => s + 1);
    }, 1000);
  };

  // Checked preset locations dropdown options
  const checkedSet = new Set(checkedLocations);
  const groupedLocations = new Map<string, Array<{ value: string; label: string }>>();
  const ungroupedLocations: Array<{ value: string; label: string }> = [];
  const presetByFullLabel = new Map<string, LocationItem>();
  const includedValues = new Set<string>();

  for (const loc of allLocations) {
    const full = getLocationFullLabel(loc);
    presetByFullLabel.set(full, loc);
    if (!checkedSet.has(full) && !checkedSet.has(loc.name)) continue;
    includedValues.add(full);
    const grp = getLocationGroupLabel(loc);
    if (grp) {
      const list = groupedLocations.get(grp) || [];
      list.push({ value: full, label: full });
      groupedLocations.set(grp, list);
    } else {
      ungroupedLocations.push({ value: full, label: full });
    }
  }

  for (const rawChecked of checkedLocations) {
    if (!includedValues.has(rawChecked)) {
      includedValues.add(rawChecked);
      ungroupedLocations.push({ value: rawChecked, label: rawChecked });
    }
  }

  const currentComposedLocation = composeLocationLabel({
    room,
    level,
    axisLetter,
    axisNumber
  });
  const matchingPresetValue = includedValues.has(currentComposedLocation)
    ? currentComposedLocation
    : '';

  const persistIfInline = (
    nextRoom: string,
    nextLevel: string,
    nextLet: string,
    nextNum: string,
    nextStatus: AnnotationStatus
  ) => {
    if (mode === 'inline') {
      void onSaveAnnotation(
        annotation.id,
        buildPatch(text, nextRoom, nextLevel, nextLet, nextNum, nextStatus),
        pinAsTemplate
      );
    }
  };

  const handleSave = async () => {
    const patch = buildPatch(text, room, level, axisLetter, axisNumber, status);
    await onSaveAnnotation(annotation.id, patch, pinAsTemplate);
    if (dirtyDraftRef.current) {
      dirtyDraftRef.current.dirty = false;
    }
    if (text.trim()) {
      await recordRemarkIntoTemplates(text.trim(), projectCategory, pinAsTemplate);
    }
    if (mode === 'inline') {
      setInlineSavedFlash(true);
      window.setTimeout(() => setInlineSavedFlash(false), 1400);
    } else {
      onClose?.();
    }
  };

  if (saveTriggerRef) {
    saveTriggerRef.current = handleSave;
  }

  const handleStatusChange = (nextStatus: AnnotationStatus) => {
    setStatus(nextStatus);
    persistIfInline(room, level, axisLetter, axisNumber, nextStatus);
  };

  const handlePresetPick = (fullVal: string) => {
    if (!fullVal) {
      setRoom('');
      setLevel('');
      setAxisLetter('');
      setAxisNumber('');
      persistIfInline('', '', '', '', status);
      return;
    }
    const preset = presetByFullLabel.get(fullVal);
    if (preset) {
      const r = getLocationRoom(preset);
      const l = getLocationLevel(preset);
      const parsedAx =
        preset.axisLetter || preset.axisNumber
          ? { axisLetter: preset.axisLetter || '', axisNumber: preset.axisNumber || '' }
          : parseAxesString(preset.axes);
      setRoom(r);
      setLevel(l);
      setAxisLetter(parsedAx.axisLetter || '');
      setAxisNumber(parsedAx.axisNumber || '');
      persistIfInline(r, l, parsedAx.axisLetter || '', parsedAx.axisNumber || '', status);
    } else {
      setRoom(fullVal);
      persistIfInline(fullVal, level, axisLetter, axisNumber, status);
    }
  };

  const handleDeleteMedia = async (mediaId: string) => {
    await db.media.delete(mediaId);
  };

  const formatTimer = (sec: number) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  const fieldIdPrefix = mode === 'inline' ? 'inline-ann' : 'sheet-ann';
  const hasCheckedPresets = ungroupedLocations.length > 0 || groupedLocations.size > 0;

  return (
    <div className={`annotation-editor-container is-${mode}`}>
      {mode === 'inline' && (
        <div className="inspector-inline-header">
          <div className="inspector-inline-heading">
            <div className="sheet-pin-header">
              <span className={`pin-pill status-${status}`}>#{annotation.pinNumber}</span>
              <strong>
                {annotation.documentId
                  ? `${t.pinLabel} — ${t.pageOf} ${annotation.pageNumber}`
                  : t.projectNoteTitle}
              </strong>
            </div>
            <div className="timestamp-row">
              <Clock size={12} />
              <span className="mono-text">
                {new Date(annotation.createdAt).toLocaleString(locale)}
              </span>
            </div>
          </div>
          <div className="dialog-header-actions">
            <button
              type="button"
              className="icon-danger-btn"
              aria-label={t.delete}
              title={t.delete}
              onClick={async () => {
                if (window.confirm(t.deleteConfirmPin)) {
                  await onDeleteAnnotation(annotation.id);
                }
              }}
            >
              <Trash2 size={15} />
            </button>
            <button
              type="button"
              className={`btn-header-save ${inlineSavedFlash ? 'is-saved-flash' : ''}`}
              onClick={handleSave}
              title={t.ctrlEnterSaveHint}
            >
              <Check size={15} />
              <span>{t.save}</span>
            </button>
          </div>
        </div>
      )}

      <div className="annotation-form-grid">
        {/* Status Row */}
        <div className="field-group">
          <label className="field-label">{t.statusLabel}</label>
          <div className="status-segmented">
            {STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                className={`seg-btn status-opt-${st} ${status === st ? 'is-active' : ''}`}
                onClick={() => handleStatusChange(st)}
              >
                {t.statuses[st]}
              </button>
            ))}
          </div>
        </div>

        {/* Note Textarea with Smart Autocomplete */}
        <div className="field-group autocomplete-container">
          <div className="field-label-row">
            <label className="field-label" htmlFor={`${fieldIdPrefix}-remark-text`}>
              {t.remarkTextLabel}
            </label>
            <button
              type="button"
              className={`template-star-btn ${pinAsTemplate ? 'is-pinned' : ''}`}
              onClick={() => setPinAsTemplate((v) => !v)}
            >
              <Star size={13} />
              <span>{pinAsTemplate ? t.templatePinned : t.saveAsTemplate}</span>
            </button>
          </div>

          <textarea
            id={`${fieldIdPrefix}-remark-text`}
            className="remark-textarea"
            rows={mode === 'inline' ? 5 : 4}
            value={text}
            placeholder={t.remarkPlaceholder}
            onFocus={() => {
              if (text.trim().length > 0) setShowSuggestions(true);
            }}
            onChange={(e) => {
              const nextVal = e.target.value;
              setText(nextVal);
              setShowSuggestions(nextVal.trim().length > 0);
            }}
            onKeyDown={(e) => {
              if (!e.nativeEvent.isComposing && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleSave();
                return;
              }
              if (e.key === 'Escape' && showSuggestions && suggestions.length > 0) {
                e.stopPropagation();
                e.preventDefault();
                setShowSuggestions(false);
              }
            }}
          />

          {showSuggestions && text.trim().length > 0 && suggestions.length > 0 && (
            <div className="autocomplete-panel" role="listbox" aria-label={t.autocompleteTitle}>
              <div className="autocomplete-list">
                {suggestions.map((sug) => (
                  <button
                    key={sug.id}
                    type="button"
                    className="autocomplete-item"
                    onClick={() => applySuggestion(sug.text)}
                  >
                    <span className="ac-text">{highlightMatch(sug.text, text)}</span>
                    <span className="ac-meta">
                      {sug.isPinned && <span className="ac-star">★</span>}
                      {sug.category && <span>{sug.category}</span>}
                      <span className="mono-text">
                        {sug.usageCount} {t.usageCountShort}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Media Capture Controls (Photo, Video, Audio, Gallery) */}
        <div className="field-group">
          <div className="field-label">{t.mediaSection}</div>

          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => handleFileInput(e, 'photo')}
          />
          <input
            ref={videoInputRef}
            type="file"
            accept="video/*"
            capture="environment"
            hidden
            onChange={(e) => handleFileInput(e, 'video')}
          />
          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*"
            capture
            hidden
            onChange={(e) => handleFileInput(e, 'audio')}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*,video/*,audio/*"
            multiple
            hidden
            onChange={(e) => handleFileInput(e)}
          />

          <div className="media-capture-bar">
            <button
              type="button"
              className="media-action-btn"
              onClick={() => triggerCameraCapture('photo')}
            >
              <Camera size={17} />
              <span>{t.takePhoto}</span>
            </button>

            <button
              type="button"
              className="media-action-btn"
              onClick={() => triggerCameraCapture('video')}
            >
              <Video size={17} />
              <span>{t.recordVideo}</span>
            </button>

            <button
              type="button"
              className={`media-action-btn ${isRecordingAudio ? 'is-recording' : ''}`}
              onClick={toggleAudioRecording}
            >
              {isRecordingAudio ? <Square size={16} /> : <Mic size={17} />}
              <span>
                {isRecordingAudio
                  ? `${t.stopRecording} (${formatTimer(audioSeconds)})`
                  : t.recordAudio}
              </span>
            </button>

            <button
              type="button"
              className="media-action-btn secondary"
              onClick={() => galleryInputRef.current?.click()}
            >
              <ImagePlus size={17} />
              <span>{t.uploadMedia}</span>
            </button>
          </div>

          {liveCameraMode && (
            <div className="live-camera-box">
              <video ref={videoPreviewRef} muted playsInline className="live-video-preview" />
              <div className="live-camera-controls">
                {liveCameraMode === 'photo' ? (
                  <button type="button" className="btn-primary" onClick={snapLivePhoto}>
                    <Camera size={16} />
                    <span>{t.takePhoto}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className={`btn-primary ${isRecordingVideo ? 'btn-danger' : ''}`}
                    onClick={toggleLiveVideoRecording}
                  >
                    {isRecordingVideo ? <Square size={16} /> : <Video size={16} />}
                    <span>
                      {isRecordingVideo
                        ? `${t.stopRecording} (${formatTimer(videoSeconds)})`
                        : t.recordVideo}
                    </span>
                  </button>
                )}
                <button type="button" className="btn-ghost" onClick={closeLiveCamera}>
                  {t.cancel}
                </button>
              </div>
            </div>
          )}

          {mediaItems.length > 0 && (
            <div className="media-attachments-grid">
              {mediaItems.map((item) => {
                const url = mediaUrls.get(item.id);
                if (!url) return null;
                const timeStr = new Date(item.createdAt).toLocaleTimeString(locale, {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit'
                });

                return (
                  <div key={item.id} className={`media-card type-${item.type}`}>
                    {item.type === 'photo' && (
                      <a href={url} target="_blank" rel="noreferrer" className="media-thumb-link">
                        <img
                          src={url}
                          alt={item.fileName}
                          width={160}
                          height={112}
                          className="media-photo-thumb"
                        />
                      </a>
                    )}
                    {item.type === 'video' && (
                      <video src={url} controls playsInline className="media-video-thumb" />
                    )}
                    {item.type === 'audio' && (
                      <div className="media-audio-box">
                        <div className="audio-label">
                          <Mic size={14} />
                          <span>
                            {t.recordAudio}
                            {item.durationSec ? ` (${formatTimer(item.durationSec)})` : ''}
                          </span>
                        </div>
                        <audio src={url} controls className="audio-player-native" />
                      </div>
                    )}
                    <div className="media-card-footer">
                      <span className="mono-text">{timeStr}</span>
                      <button
                        type="button"
                        className="icon-danger-btn"
                        onClick={() => handleDeleteMedia(item.id)}
                        aria-label={t.delete}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Composite Location Block: Quick Preset + Optional Room, Level, Axes (A..ZZ / 01..99) */}
        <div className="field-group location-composite-block">
          <div className="field-label-row">
            <span className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <MapPin size={13} />
              <span>{t.noteLocationLabel}</span>
              {currentComposedLocation && (
                <span className="composed-loc-preview">{currentComposedLocation}</span>
              )}
            </span>
            <button
              type="button"
              className="template-star-btn"
              onClick={onOpenLocationsConfig}
            >
              <Settings2 size={12} />
              <span>{t.configureLocationsLink}</span>
            </button>
          </div>

          {hasCheckedPresets && (
            <select
              id={`${fieldIdPrefix}-note-location`}
              className="field-select compact"
              value={matchingPresetValue}
              aria-label={t.noteLocationLabel}
              onChange={(e) => handlePresetPick(e.target.value)}
            >
              <option value="">{t.noteLocationNone}</option>
              {ungroupedLocations.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
              {Array.from(groupedLocations.entries()).map(([grpLabel, opts]) => (
                <optgroup key={grpLabel} label={grpLabel}>
                  {opts.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          )}

          <div className="location-parts-grid">
            <div className="field-group">
              <label className="field-label sub" htmlFor={`${fieldIdPrefix}-room`}>
                {t.roomLabel}
              </label>
              <SmartComboField
                id={`${fieldIdPrefix}-room`}
                value={room}
                options={knownRooms}
                placeholder={t.roomLabel}
                customOptionLabel={t.customValueOption}
                compact
                onChange={(val) => {
                  setRoom(val);
                  persistIfInline(val, level, axisLetter, axisNumber, status);
                }}
              />
            </div>

            <div className="field-group">
              <label className="field-label sub" htmlFor={`${fieldIdPrefix}-level`}>
                {t.levelLabel}
              </label>
              <SmartComboField
                id={`${fieldIdPrefix}-level`}
                value={level}
                options={knownLevels}
                placeholder={t.levelLabel}
                customOptionLabel={t.customValueOption}
                compact
                onChange={(val) => {
                  setLevel(val);
                  persistIfInline(room, val, axisLetter, axisNumber, status);
                }}
              />
            </div>

            <div className="field-group axes-span-cell">
              <label className="field-label sub" htmlFor={`${fieldIdPrefix}-axes-letter`}>
                {t.axesLabel}
              </label>
              <AxesSelectPair
                idPrefix={`${fieldIdPrefix}-axes`}
                axisLetter={axisLetter}
                axisNumber={axisNumber}
                compact
                onChangeLetter={(nextLet) => {
                  setAxisLetter(nextLet);
                  persistIfInline(room, level, nextLet, axisNumber, status);
                }}
                onChangeNumber={(nextNum) => {
                  setAxisNumber(nextNum);
                  persistIfInline(room, level, axisLetter, nextNum, status);
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const AnnotationSheet: React.FC<AnnotationSheetProps> = ({
  annotation,
  projectCategory,
  allLocations,
  knownLevels,
  knownRooms,
  checkedLocations,
  onOpenLocationsConfig,
  mediaItems,
  open,
  onClose,
  onSaveAnnotation,
  onDeleteAnnotation,
  lang
}) => {
  const t = translations[lang];
  const locale = lang === 'he' ? 'he-IL' : lang === 'ru' ? 'ru-RU' : 'en-GB';
  const sheetSaveTriggerRef = useRef<(() => Promise<void>) | null>(null);

  if (!annotation) return null;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      variant="sheet"
      titleId="annotation-sheet-title"
      closeLabel={t.close}
      title={
        <div className="sheet-pin-header">
          <span className={`pin-pill status-${annotation.status}`}>#{annotation.pinNumber}</span>
          <span>
            {annotation.documentId
              ? `${t.pinLabel} — ${t.pageOf} ${annotation.pageNumber}`
              : t.projectNoteTitle}
          </span>
        </div>
      }
      subtitle={
        <div className="timestamp-row">
          <Clock size={13} />
          <span className="mono-text">
            {t.createdLabel}: {new Date(annotation.createdAt).toLocaleString(locale)}
          </span>
          {annotation.updatedAt > annotation.createdAt + 2000 && (
            <span className="mono-text muted-sep">
              ({t.updatedLabel}: {new Date(annotation.updatedAt).toLocaleTimeString(locale)})
            </span>
          )}
        </div>
      }
      headerActions={
        <>
          <button
            type="button"
            className="icon-danger-btn"
            aria-label={t.delete}
            title={t.delete}
            onClick={async () => {
              if (window.confirm(t.deleteConfirmPin)) {
                await onDeleteAnnotation(annotation.id);
                onClose();
              }
            }}
          >
            <Trash2 size={16} />
          </button>
          <button
            type="button"
            className="btn-header-save"
            onClick={() => {
              void sheetSaveTriggerRef.current?.();
            }}
          >
            <Check size={15} />
            <span>{t.save}</span>
          </button>
        </>
      }
    >
      <AnnotationEditor
        annotation={annotation}
        projectCategory={projectCategory}
        allLocations={allLocations}
        knownLevels={knownLevels}
        knownRooms={knownRooms}
        checkedLocations={checkedLocations}
        onOpenLocationsConfig={onOpenLocationsConfig}
        mediaItems={mediaItems}
        active={open}
        mode="sheet"
        saveTriggerRef={sheetSaveTriggerRef}
        onClose={onClose}
        onSaveAnnotation={onSaveAnnotation}
        onDeleteAnnotation={onDeleteAnnotation}
        lang={lang}
      />
    </ModalDialog>
  );
};
