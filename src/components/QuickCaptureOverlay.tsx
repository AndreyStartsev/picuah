import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, ImagePlus, Mic, Sparkles, Square, Video, X } from 'lucide-react';
import { Annotation, Language, MediaAttachment, MediaType } from '../types';
import { translations } from '../i18n/translations';
import {
  AutocompleteSuggestion,
  db,
  generateId,
  recordRemarkIntoTemplates,
  searchRemarkSuggestions
} from '../db/database';

export interface QuickCaptureSession {
  mode: 'photo' | 'video' | 'audio' | 'note';
  annotation: Annotation;
  audioStreamPromise?: Promise<MediaStream>;
}

interface QuickCaptureOverlayProps {
  session: QuickCaptureSession | null;
  projectCategory: string;
  lang: Language;
  onComplete: (toastMessage: string) => void;
  onCancel: (deleteAnnotationId?: string) => void;
}

export const QuickCaptureOverlay: React.FC<QuickCaptureOverlayProps> = ({
  session,
  projectCategory,
  lang,
  onComplete,
  onCancel
}) => {
  const t = translations[lang];

  // Note state
  const [noteText, setNoteText] = useState<string>('');
  const [suggestions, setSuggestions] = useState<AutocompleteSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState<boolean>(false);

  // Audio recorder state
  const [isRecordingAudio, setIsRecordingAudio] = useState<boolean>(false);
  const [audioSeconds, setAudioSeconds] = useState<number>(0);
  const audioRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioTimerRef = useRef<number | null>(null);

  // Camera/video state (desktop WebRTC viewfinder fallback)
  const [showLiveCamera, setShowLiveCamera] = useState<boolean>(false);
  const [isRecordingVideo, setIsRecordingVideo] = useState<boolean>(false);
  const [videoSeconds, setVideoSeconds] = useState<number>(0);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const videoRecorderRef = useRef<MediaRecorder | null>(null);
  const videoChunksRef = useRef<Blob[]>([]);
  const videoTimerRef = useRef<number | null>(null);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const isMobileTouch =
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

  const stopStreams = () => {
    if (audioTimerRef.current !== null) {
      window.clearInterval(audioTimerRef.current);
      audioTimerRef.current = null;
    }
    if (videoTimerRef.current !== null) {
      window.clearInterval(videoTimerRef.current);
      videoTimerRef.current = null;
    }
    if (audioRecorderRef.current && audioRecorderRef.current.state !== 'inactive') {
      audioChunksRef.current = [];
      audioRecorderRef.current.stop();
    }
    if (videoRecorderRef.current && videoRecorderRef.current.state !== 'inactive') {
      videoChunksRef.current = [];
      videoRecorderRef.current.stop();
    }
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((tr) => tr.stop());
      cameraStreamRef.current = null;
    }
    setIsRecordingAudio(false);
    setIsRecordingVideo(false);
    setShowLiveCamera(false);
  };

  const saveMedia = async (
    ann: Annotation,
    blob: Blob,
    type: MediaType,
    ext: string,
    durationSec?: number
  ) => {
    const now = Date.now();
    const item: MediaAttachment = {
      id: generateId('med'),
      annotationId: ann.id,
      documentId: ann.documentId,
      projectId: ann.projectId,
      type,
      mimeType:
        blob.type ||
        (type === 'photo' ? 'image/jpeg' : type === 'video' ? 'video/webm' : 'audio/webm'),
      blob,
      fileName: `Pin${ann.pinNumber}_${type}_${now}.${ext}`,
      durationSec,
      createdAt: now,
      syncState: 'pending'
    };
    await db.media.add(item);
    await db.annotations.update(ann.id, { updatedAt: now, syncState: 'pending' });
    onComplete(`${t.quickSavedToast} #${ann.pinNumber}`);
  };

  // Trigger immediate capture when a quick session starts
  useEffect(() => {
    if (!session) {
      stopStreams();
      return;
    }

    setNoteText('');
    setSuggestions([]);
    setShowSuggestions(false);

    const ann = session.annotation;

    if (session.mode === 'audio') {
      (async () => {
        try {
          const stream = session.audioStreamPromise
            ? await session.audioStreamPromise
            : await navigator.mediaDevices.getUserMedia({ audio: true });
          const preferredMime =
            typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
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
              await saveMedia(ann, blob, 'audio', ext, dur);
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
          console.error('Quick audio error:', err);
          alert('Нет доступа к микрофону. Проверьте разрешения браузера.');
          onCancel(ann.id);
        }
      })();
      return;
    }

    if (session.mode === 'photo' || session.mode === 'video') {
      if (isMobileTouch) {
        window.setTimeout(() => {
          if (session.mode === 'photo') photoInputRef.current?.click();
          else videoInputRef.current?.click();
        }, 40);
        return;
      }

      if (navigator.mediaDevices && 'getUserMedia' in navigator.mediaDevices) {
        navigator.mediaDevices
          .getUserMedia({
            video: { facingMode: 'environment' },
            audio: session.mode === 'video'
          })
          .then((stream) => {
            cameraStreamRef.current = stream;
            setShowLiveCamera(true);
            window.setTimeout(() => {
              if (videoPreviewRef.current) {
                videoPreviewRef.current.srcObject = stream;
                videoPreviewRef.current.play().catch(() => {});
              }
            }, 60);
          })
          .catch(() => {
            if (session.mode === 'photo') photoInputRef.current?.click();
            else videoInputRef.current?.click();
          });
      } else {
        if (session.mode === 'photo') photoInputRef.current?.click();
        else videoInputRef.current?.click();
      }
    }

    return () => {
      stopStreams();
    };
  }, [session?.annotation.id, session?.mode]);

  // Autocomplete for quick note (only after user starts typing)
  useEffect(() => {
    if (!session || session.mode !== 'note' || !noteText.trim()) {
      setSuggestions([]);
      return;
    }
    let active = true;
    searchRemarkSuggestions(noteText, projectCategory, 4).then((res) => {
      if (active) setSuggestions(res);
    });
    return () => {
      active = false;
    };
  }, [noteText, projectCategory, session?.mode]);

  if (!session) return null;

  const ann = session.annotation;

  const formatTimer = (sec: number) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>, type: 'photo' | 'video') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) {
      onCancel(ann.id);
      return;
    }
    const ext = file.name.split('.').pop() || (type === 'photo' ? 'jpg' : 'webm');
    await saveMedia(ann, file, type, ext);
  };

  const handleStopAudioAndSave = () => {
    if (audioTimerRef.current !== null) {
      window.clearInterval(audioTimerRef.current);
      audioTimerRef.current = null;
    }
    if (audioRecorderRef.current && audioRecorderRef.current.state !== 'inactive') {
      audioRecorderRef.current.stop();
    }
    setIsRecordingAudio(false);
  };

  const handleSnapLivePhoto = () => {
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
        stopStreams();
        if (blob) {
          await saveMedia(ann, blob, 'photo', 'jpg');
        } else {
          onCancel(ann.id);
        }
      },
      'image/jpeg',
      0.9
    );
  };

  const handleToggleLiveVideo = () => {
    if (isRecordingVideo) {
      if (videoTimerRef.current !== null) {
        window.clearInterval(videoTimerRef.current);
        videoTimerRef.current = null;
      }
      if (videoRecorderRef.current && videoRecorderRef.current.state !== 'inactive') {
        videoRecorderRef.current.stop();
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
      const chunks = [...videoChunksRef.current];
      videoChunksRef.current = [];
      stopStreams();
      if (chunks.length > 0) {
        const mime = recorder.mimeType || 'video/webm';
        const blob = new Blob(chunks, { type: mime });
        const dur = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        await saveMedia(ann, blob, 'video', 'webm', dur);
      } else {
        onCancel(ann.id);
      }
    };

    videoRecorderRef.current = recorder;
    recorder.start();
    setIsRecordingVideo(true);
    setVideoSeconds(0);
    videoTimerRef.current = window.setInterval(() => {
      setVideoSeconds((s) => s + 1);
    }, 1000);
  };

  const handleSaveQuickNote = async () => {
    const clean = noteText.trim();
    if (!clean) {
      onCancel(ann.id);
      return;
    }
    const now = Date.now();
    await db.annotations.update(ann.id, {
      text: clean,
      updatedAt: now,
      syncState: 'pending'
    });
    await recordRemarkIntoTemplates(clean, projectCategory, false);
    onComplete(`${t.quickSavedToast} #${ann.pinNumber}`);
  };

  return (
    <>
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => handleFileChange(e, 'photo')}
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        capture="environment"
        hidden
        onChange={(e) => handleFileChange(e, 'video')}
      />

      {/* Quick Audio Floating Bar */}
      {session.mode === 'audio' && (
        <div className="quick-capture-bar is-audio" role="status">
          <span className="pin-pill status-open">#{ann.pinNumber}</span>
          <div className="quick-rec-info">
            <Mic size={16} className="rec-pulse-icon" />
            <span>
              {t.recordingInProgress} <strong className="mono-text">{formatTimer(audioSeconds)}</strong>
            </span>
          </div>
          <div className="quick-bar-actions">
            <button
              type="button"
              className="btn-primary btn-danger"
              disabled={!isRecordingAudio}
              onClick={handleStopAudioAndSave}
            >
              <Square size={15} />
              <span>{t.stopRecording}</span>
            </button>
            <button
              type="button"
              className="icon-tool-btn"
              onClick={() => {
                stopStreams();
                onCancel(ann.id);
              }}
              aria-label={t.cancel}
            >
              <X size={17} />
            </button>
          </div>
        </div>
      )}

      {/* Quick Note Floating Input Bar */}
      {session.mode === 'note' && (
        <div className="quick-capture-bar is-note">
          <div className="quick-note-header">
            <span className="pin-pill status-open">#{ann.pinNumber}</span>
            <span className="field-label">{t.quickNote}</span>
            <div className="quick-note-header-actions">
              <button
                type="button"
                className="btn-header-save"
                onClick={handleSaveQuickNote}
              >
                <Check size={15} />
                <span>{t.save}</span>
              </button>
              <button
                type="button"
                className="icon-tool-btn"
                onClick={() => onCancel(ann.id)}
                aria-label={t.cancel}
              >
                <X size={17} />
              </button>
            </div>
          </div>

          {showSuggestions && noteText.trim().length > 0 && suggestions.length > 0 && (
            <div className="autocomplete-panel">
              <div className="autocomplete-header">
                <Sparkles size={13} />
                <span>{t.autocompleteTitle}</span>
              </div>
              <div className="autocomplete-list">
                {suggestions.map((sug) => (
                  <button
                    key={sug.id}
                    type="button"
                    className="autocomplete-item"
                    onClick={() => {
                      setNoteText(sug.text);
                      setShowSuggestions(false);
                    }}
                  >
                    <span className="ac-text">{sug.text}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <textarea
            className="remark-textarea quick-note-textarea"
            rows={4}
            autoFocus
            value={noteText}
            placeholder={t.quickNotePlaceholder}
            onChange={(e) => {
              setNoteText(e.target.value);
              setShowSuggestions(e.target.value.trim().length > 0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                handleSaveQuickNote();
              } else if (e.key === 'Escape') {
                onCancel(ann.id);
              }
            }}
          />
        </div>
      )}

      {/* Quick Live Camera / Video Overlay (Desktop & Tablet browser viewfinder) */}
      {(session.mode === 'photo' || session.mode === 'video') && showLiveCamera && (
        <div className="quick-capture-bar is-camera">
          <div className="quick-note-header">
            <span className="pin-pill status-open">#{ann.pinNumber}</span>
            <span className="field-label">
              {session.mode === 'photo' ? t.takePhoto : t.recordVideo}
            </span>
            <button
              type="button"
              className="icon-tool-btn"
              style={{ marginInlineStart: 'auto' }}
              onClick={() => {
                stopStreams();
                onCancel(ann.id);
              }}
              aria-label={t.cancel}
            >
              <X size={17} />
            </button>
          </div>
          <video ref={videoPreviewRef} muted playsInline className="live-video-preview" />
          <div className="quick-bar-actions">
            {session.mode === 'photo' ? (
              <button type="button" className="btn-primary" onClick={handleSnapLivePhoto}>
                <Camera size={16} />
                <span>{t.takePhoto}</span>
              </button>
            ) : (
              <button
                type="button"
                className={`btn-primary ${isRecordingVideo ? 'btn-danger' : ''}`}
                onClick={handleToggleLiveVideo}
              >
                {isRecordingVideo ? <Square size={16} /> : <Video size={16} />}
                <span>
                  {isRecordingVideo
                    ? `${t.stopRecording} (${formatTimer(videoSeconds)})`
                    : t.recordVideo}
                </span>
              </button>
            )}
            <button
              type="button"
              className="btn-secondary-compact"
              onClick={() => {
                stopStreams();
                if (session.mode === 'photo') photoInputRef.current?.click();
                else videoInputRef.current?.click();
              }}
            >
              <ImagePlus size={15} />
              <span>{t.uploadMedia}</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
};
