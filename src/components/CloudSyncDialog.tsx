import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Download,
  HardDrive,
  RefreshCw,
  Share2,
  Upload
} from 'lucide-react';
import { CloudSettings, Language, Project } from '../types';
import { translations } from '../i18n/translations';
import {
  authenticateGoogleDrive,
  authenticateMicrosoftOneDrive,
  exportProjectPortableBundle,
  exportProjectShareableContainer,
  getCloudSettings,
  importProjectPortableBundle,
  syncProjectToCloud,
  updateCloudSettings
} from '../services/cloudSync';
import { ModalDialog } from './ModalDialog';

interface CloudSyncDialogProps {
  open: boolean;
  onClose: () => void;
  activeProject: Project | null;
  onImportedProject: (projectId: string) => void;
  lang: Language;
}

export const CloudSyncDialog: React.FC<CloudSyncDialogProps> = ({
  open,
  onClose,
  activeProject,
  onImportedProject,
  lang
}) => {
  const t = translations[lang];
  const locale = lang === 'he' ? 'he-IL' : lang === 'ru' ? 'ru-RU' : 'en-GB';

  const [settings, setSettings] = useState<CloudSettings | null>(null);
  const [googleClientId, setGoogleClientId] = useState<string>('');
  const [msClientId, setMsClientId] = useState<string>('');
  const [msTenantId, setMsTenantId] = useState<string>('common');
  const [busyProvider, setBusyProvider] = useState<'gdrive' | 'onedrive' | 'bundle' | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setStatusMsg(null);
    getCloudSettings().then((s) => {
      setSettings(s);
      setGoogleClientId(s.googleClientId || '');
      setMsClientId(s.microsoftClientId || '');
      setMsTenantId(s.microsoftTenantId || 'common');
    });
  }, [open]);

  const handleConnectGoogle = async () => {
    try {
      setBusyProvider('gdrive');
      setStatusMsg(null);
      await updateCloudSettings({ googleClientId: googleClientId.trim() });
      const auth = await authenticateGoogleDrive(googleClientId);
      const next = await updateCloudSettings({
        activeProvider: 'gdrive',
        googleClientId: googleClientId.trim(),
        googleAccessToken: auth.accessToken,
        googleTokenExpiry: Date.now() + auth.expiresIn * 1000,
        googleUserEmail: auth.email || 'Google Account'
      });
      setSettings(next);
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Google Drive auth error'
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleConnectOneDrive = async () => {
    try {
      setBusyProvider('onedrive');
      setStatusMsg(null);
      await updateCloudSettings({
        microsoftClientId: msClientId.trim(),
        microsoftTenantId: msTenantId.trim() || 'common'
      });
      const auth = await authenticateMicrosoftOneDrive(msClientId, msTenantId);
      const next = await updateCloudSettings({
        activeProvider: 'onedrive',
        microsoftClientId: msClientId.trim(),
        microsoftTenantId: msTenantId.trim() || 'common',
        microsoftAccessToken: auth.accessToken,
        microsoftTokenExpiry: Date.now() + auth.expiresIn * 1000,
        microsoftUserEmail: auth.email || 'Microsoft 365 Account'
      });
      setSettings(next);
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'OneDrive auth error'
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleSync = async (provider: 'gdrive' | 'onedrive') => {
    if (!activeProject) return;
    try {
      setBusyProvider(provider);
      setStatusMsg(null);
      const summary = await syncProjectToCloud(activeProject, provider);
      const refreshed = await getCloudSettings();
      setSettings(refreshed);
      setStatusMsg({
        type: 'ok',
        text: `${t.syncSuccess} (${summary.folderLabel}, +${summary.uploadedFiles})`
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Cloud sync error'
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleExportBundle = async (useSystemShare: boolean) => {
    if (!activeProject) return;
    try {
      setBusyProvider('bundle');
      const file = useSystemShare
        ? await exportProjectShareableContainer(activeProject.id)
        : await exportProjectPortableBundle(activeProject.id);
      if (
        useSystemShare &&
        typeof navigator !== 'undefined' &&
        'canShare' in navigator &&
        navigator.canShare({ files: [file] })
      ) {
        try {
          await navigator.share({
            title: activeProject.name,
            files: [file]
          });
          return;
        } catch (shareErr) {
          if (shareErr instanceof Error && shareErr.name === 'AbortError') return;
        }
      }
      const url = URL.createObjectURL(file);
      const a = window.document.createElement('a');
      a.href = url;
      a.download = file.name;
      window.document.body.appendChild(a);
      a.click();
      window.document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Bundle export failed'
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleImportBundle = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setBusyProvider('bundle');
      const summary = await importProjectPortableBundle(file);
      onImportedProject(summary.projectId);
      setStatusMsg({
        type: 'ok',
        text: `${t.projectImportedToast}: ${summary.projectName}`
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Import failed'
      });
    } finally {
      setBusyProvider(null);
      e.target.value = '';
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      titleId="cloud-sync-title"
      title={t.cloudModalTitle}
      subtitle={t.cloudModalDesc}
      closeLabel={t.close}
    >
      <div className="cloud-modal-stack">
        {statusMsg && (
          <div className={`sync-alert ${statusMsg.type === 'ok' ? 'is-ok' : 'is-err'}`}>
            {statusMsg.text}
          </div>
        )}

        <div className="cloud-providers-grid">
          {/* Provider 1: Microsoft OneDrive / SharePoint */}
          <section className="provider-panel">
            <div className="provider-header">
              <Cloud size={19} />
              <h2>{t.oneDriveTitle}</h2>
            </div>
            <p className="provider-hint">{t.cloudSetupHintOneDrive}</p>

            <label className="field-label" htmlFor="ms-client-id">
              {t.clientIdLabel}
            </label>
            <input
              id="ms-client-id"
              type="text"
              dir="ltr"
              className="field-input mono-text"
              placeholder="00000000-0000-0000-0000-000000000000"
              value={msClientId}
              onChange={(e) => setMsClientId(e.target.value)}
            />

            <label className="field-label" htmlFor="ms-tenant-id">
              {t.tenantIdLabel}
            </label>
            <input
              id="ms-tenant-id"
              type="text"
              dir="ltr"
              className="field-input mono-text"
              placeholder="common"
              value={msTenantId}
              onChange={(e) => setMsTenantId(e.target.value)}
            />

            {settings?.microsoftAccessToken ? (
              <div className="provider-connected-box">
                <div className="connected-badge">
                  <CheckCircle2 size={15} />
                  <span>
                    {t.connectedAs}: <strong>{settings.microsoftUserEmail}</strong>
                  </span>
                </div>
                <div className="provider-btn-row">
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={busyProvider !== null || !activeProject}
                    onClick={() => handleSync('onedrive')}
                  >
                    <RefreshCw size={15} className={busyProvider === 'onedrive' ? 'spin' : ''} />
                    <span>{busyProvider === 'onedrive' ? t.syncing : t.syncNow}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={async () => {
                      const next = await updateCloudSettings({
                        microsoftAccessToken: undefined,
                        microsoftUserEmail: undefined
                      });
                      setSettings(next);
                    }}
                  >
                    {t.disconnect}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="btn-secondary-full"
                disabled={busyProvider !== null}
                onClick={handleConnectOneDrive}
              >
                <Cloud size={15} />
                <span>{t.connectAccount} (Microsoft 365)</span>
              </button>
            )}
          </section>

          {/* Provider 2: Google Drive */}
          <section className="provider-panel">
            <div className="provider-header">
              <HardDrive size={19} />
              <h2>{t.googleDriveTitle}</h2>
            </div>
            <p className="provider-hint">{t.cloudSetupHintGDrive}</p>

            <label className="field-label" htmlFor="g-client-id">
              {t.clientIdLabel}
            </label>
            <input
              id="g-client-id"
              type="text"
              dir="ltr"
              className="field-input mono-text"
              placeholder="1234567890-abc.apps.googleusercontent.com"
              value={googleClientId}
              onChange={(e) => setGoogleClientId(e.target.value)}
            />

            {settings?.googleAccessToken ? (
              <div className="provider-connected-box">
                <div className="connected-badge">
                  <CheckCircle2 size={15} />
                  <span>
                    {t.connectedAs}: <strong>{settings.googleUserEmail}</strong>
                  </span>
                </div>
                <div className="provider-btn-row">
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={busyProvider !== null || !activeProject}
                    onClick={() => handleSync('gdrive')}
                  >
                    <RefreshCw size={15} className={busyProvider === 'gdrive' ? 'spin' : ''} />
                    <span>{busyProvider === 'gdrive' ? t.syncing : t.syncNow}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={async () => {
                      const next = await updateCloudSettings({
                        googleAccessToken: undefined,
                        googleUserEmail: undefined
                      });
                      setSettings(next);
                    }}
                  >
                    {t.disconnect}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="btn-secondary-full"
                disabled={busyProvider !== null}
                onClick={handleConnectGoogle}
              >
                <HardDrive size={15} />
                <span>{t.connectAccount} (Google)</span>
              </button>
            )}
          </section>
        </div>

        {/* Direct File / Mobile App Bridge (works immediately without OAuth Client IDs) */}
        <section className="portable-sync-bar">
          <div className="portable-meta">
            <span className="mono-text">
              {settings?.lastSyncAt
                ? `${t.lastSynced}: ${new Date(settings.lastSyncAt).toLocaleString(locale)}`
                : t.neverSynced}
            </span>
          </div>
          <div className="portable-actions">
            <input
              ref={importInputRef}
              type="file"
              accept=".zip,.pdf,.json,application/zip,application/pdf,application/json"
              hidden
              onChange={handleImportBundle}
            />
            <button
              type="button"
              className="btn-secondary-compact"
              onClick={() => handleExportBundle(true)}
              disabled={!activeProject || busyProvider !== null}
            >
              <Share2 size={15} />
              <span>{t.shareViaSystem}</span>
            </button>
            <button
              type="button"
              className="btn-secondary-compact"
              onClick={() => handleExportBundle(false)}
              disabled={!activeProject || busyProvider !== null}
            >
              <Download size={15} />
              <span>{t.exportBackupJson}</span>
            </button>
            <button
              type="button"
              className="btn-secondary-compact"
              onClick={() => importInputRef.current?.click()}
              disabled={busyProvider !== null}
            >
              <Upload size={15} />
              <span>{t.importBackupJson}</span>
            </button>
          </div>
        </section>
      </div>
    </ModalDialog>
  );
};
