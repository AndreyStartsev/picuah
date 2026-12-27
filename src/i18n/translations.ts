import { AnnotationStatus, Language } from '../types';

export interface TranslationDictionary {
  appTitle: string;
  appSubtitle: string;
  projects: string;
  newProject: string;
  projectName: string;
  projectCode: string;
  projectLocation: string;
  createProject: string;
  cancel: string;
  save: string;
  delete: string;
  close: string;
  uploadPdf: string;
  uploadingPdf: string;
  drawingsRegister: string;
  noDrawingsYet: string;
  pages: string;
  pageOf: string;
  pinsCount: string;
  openPins: string;
  allRemarks: string;
  searchPlaceholder: string;
  searchInDrawing: string;
  pinLabel: string;
  createdLabel: string;
  updatedLabel: string;
  statusLabel: string;
  categoryLabel: string;
  remarkTextLabel: string;
  remarkPlaceholder: string;
  autocompleteTitle: string;
  saveAsTemplate: string;
  templatePinned: string;
  usageCountShort: string;
  mediaSection: string;
  takePhoto: string;
  recordVideo: string;
  recordAudio: string;
  stopRecording: string;
  uploadMedia: string;
  recordingInProgress: string;
  exportReport: string;
  generatingReport: string;
  cloudSync: string;
  syncNow: string;
  syncing: string;
  offlineReady: string;
  onlineStatus: string;
  offlineStatus: string;
  backToDrawings: string;
  zoomIn: string;
  zoomOut: string;
  resetZoom: string;
  filterAll: string;
  withMediaOnly: string;
  noMatchingRemarks: string;
  jumpToPin: string;
  deleteConfirmPin: string;
  deleteConfirmDoc: string;
  cloudModalTitle: string;
  googleDriveTitle: string;
  oneDriveTitle: string;
  clientIdLabel: string;
  tenantIdLabel: string;
  connectAccount: string;
  connectedAs: string;
  disconnect: string;
  syncSuccess: string;
  exportBackupJson: string;
  importBackupJson: string;
  shareViaSystem: string;
  lastSynced: string;
  neverSynced: string;
  demoDrawingBadge: string;
  categoryPlaceholder: string;
  quickNote: string;
  quickCard: string;
  quickNotePlaceholder: string;
  quickSavedToast: string;
  mobileQrBtn: string;
  mobileQrTitle: string;
  copyLink: string;
  linkCopied: string;
  enterFullscreen: string;
  exitFullscreen: string;
  exportProjectBtn: string;
  shareProjectBtn: string;
  openProjectBtn: string;
  exportingProject: string;
  importingProject: string;
  projectImportedToast: string;
  projectExportedToast: string;
  projectNoteTitle: string;
  addProjectNoteBtn: string;
  projectNoteTag: string;
  openNoteCardBtn: string;
  locationsBtn: string;
  locationsModalTitle: string;
  addLocationPlaceholder: string;
  addLocationBtn: string;
  noLocationsYet: string;
  selectAllLocations: string;
  clearAllLocations: string;
  noteLocationLabel: string;
  noteLocationNone: string;
  configureLocationsLink: string;
  uploadLocationsFileBtn: string;
  downloadLocationsTemplateBtn: string;
  exportLocationsCsvBtn: string;
  locationsFormatHelpTitle: string;
  locationsFilterPlaceholder: string;
  locationsTagAll: string;
  selectFilteredLocations: string;
  clearFilteredLocations: string;
  locationsImportedToast: string;
  activeWalkLocationLabel: string;
  activeWalkLocationNone: string;
  moreActionsBtn: string;
  mobileMenuPrepSection: string;
  mobileMenuProjectSection: string;
  mobileMenuAppSection: string;
  dropActiveOverlay: string;
  inspectorPanelTitle: string;
  toggleInspectorBtn: string;
  sheetPinsListTitle: string;
  noPinsOnSheetYet: string;
  filterAllSources: string;
  filterProjectNotesOnly: string;
  filterAllLocations: string;
  summaryTotal: string;
  exportFilteredReport: string;
  reportFilterScopeLabel: string;
  ctrlEnterSaveHint: string;
  roomLabel: string;
  levelLabel: string;
  axesLabel: string;
  filterAllLevels: string;
  customValueOption: string;
  openListTab: string;
  copyAllBtn: string;
  copyItemLabel: string;
  copyPhotoLabel: string;
  copiedShort: string;
  copyFailedShort: string;
  noOpenRemarks: string;
  includeInProgress: string;
  statuses: Record<AnnotationStatus, string>;
}

export const translations: Record<Language, TranslationDictionary> = {
  ru: {
    appTitle: 'Picuah',
    appSubtitle: 'Строительный контроль',
    projects: 'Объекты',
    newProject: 'Новый объект',
    projectName: 'Название объекта',
    projectCode: 'Шифр',
    projectLocation: 'Адрес',
    createProject: 'Создать',
    cancel: 'Отмена',
    save: 'Сохранить',
    delete: 'Удалить',
    close: 'Закрыть',
    uploadPdf: 'Загрузить план PDF',
    uploadingPdf: 'Загрузка PDF...',
    drawingsRegister: 'Планы',
    noDrawingsYet: 'Нет планов',
    pages: 'л.',
    pageOf: 'Лист',
    pinsCount: 'заметок',
    openPins: 'открыто',
    allRemarks: 'Заметки',
    searchPlaceholder: 'Поиск...',
    searchInDrawing: 'Поиск...',
    pinLabel: 'Заметка',
    createdLabel: 'Создано',
    updatedLabel: 'Изменено',
    statusLabel: 'Статус',
    categoryLabel: 'Раздел',
    remarkTextLabel: 'Текст заметки',
    remarkPlaceholder: '',
    autocompleteTitle: 'Типовые',
    saveAsTemplate: 'В типовые',
    templatePinned: 'Типовая ★',
    usageCountShort: '×',
    mediaSection: 'Медиа',
    takePhoto: 'Фото',
    recordVideo: 'Видео',
    recordAudio: 'Аудио',
    stopRecording: 'Стоп',
    uploadMedia: 'Галерея',
    recordingInProgress: 'Запись',
    exportReport: 'Отчёт PDF',
    generatingReport: 'Сборка PDF...',
    cloudSync: 'Облако',
    syncNow: 'Синхронизировать',
    syncing: 'Синхронизация...',
    offlineReady: 'Офлайн',
    onlineStatus: 'В сети',
    offlineStatus: 'Офлайн',
    backToDrawings: 'Планы',
    zoomIn: 'Приблизить',
    zoomOut: 'Отдалить',
    resetZoom: 'По экрану',
    filterAll: 'Все статусы',
    withMediaOnly: 'С медиа',
    noMatchingRemarks: 'Нет заметок',
    jumpToPin: 'На план',
    deleteConfirmPin: 'Удалить заметку?',
    deleteConfirmDoc: 'Удалить план со всеми заметками?',
    cloudModalTitle: 'Облако',
    googleDriveTitle: 'Google Drive',
    oneDriveTitle: 'Microsoft OneDrive',
    clientIdLabel: 'Client ID',
    tenantIdLabel: 'Tenant ID',
    connectAccount: 'Подключить',
    connectedAs: 'Подключено',
    disconnect: 'Отключить',
    syncSuccess: 'Синхронизировано',
    exportBackupJson: 'Сохранить проект (.picuah.pdf)',
    importBackupJson: 'Открыть проект (.picuah.pdf)',
    shareViaSystem: 'Поделиться',
    lastSynced: 'Синхронизация',
    neverSynced: 'Локально',
    demoDrawingBadge: 'Демо',
    categoryPlaceholder: '',
    quickNote: 'Заметка',
    quickCard: 'Карточка',
    quickNotePlaceholder: '',
    quickSavedToast: 'Сохранено',
    mobileQrBtn: 'QR',
    mobileQrTitle: 'QR-код',
    copyLink: 'Копировать ссылку',
    linkCopied: 'Скопировано',
    enterFullscreen: 'Весь экран',
    exitFullscreen: 'Обычный вид',
    exportProjectBtn: 'Сохранить проект',
    shareProjectBtn: 'Поделиться',
    openProjectBtn: 'Открыть проект',
    exportingProject: 'Упаковка...',
    importingProject: 'Загрузка...',
    projectImportedToast: 'Проект открыт',
    projectExportedToast: 'Сохранено',
    projectNoteTitle: 'Заметка объекта',
    addProjectNoteBtn: 'Заметка',
    projectNoteTag: 'Объект',
    openNoteCardBtn: 'Открыть',
    locationsBtn: 'Локации',
    locationsModalTitle: 'Локации',
    addLocationPlaceholder: 'Новая локация',
    addLocationBtn: 'Добавить',
    noLocationsYet: 'Список пуст',
    selectAllLocations: 'Все',
    clearAllLocations: 'Снять все',
    noteLocationLabel: 'Локация',
    noteLocationNone: '— Локация —',
    configureLocationsLink: 'Список',
    uploadLocationsFileBtn: 'Из файла',
    downloadLocationsTemplateBtn: 'Шаблон CSV',
    exportLocationsCsvBtn: 'Экспорт CSV',
    locationsFormatHelpTitle: 'Формат файла',
    locationsFilterPlaceholder: 'Фильтр...',
    locationsTagAll: 'Все',
    selectFilteredLocations: 'Отметить найденные',
    clearFilteredLocations: 'Снять найденные',
    locationsImportedToast: 'Локации загружены',
    activeWalkLocationLabel: 'Локация',
    activeWalkLocationNone: '— Локация —',
    moreActionsBtn: 'Меню',
    mobileMenuPrepSection: 'Файлы и обмен',
    mobileMenuProjectSection: 'Объект',
    mobileMenuAppSection: 'Приложение',
    dropActiveOverlay: 'Отпустите файлы',
    inspectorPanelTitle: 'Инспектор',
    toggleInspectorBtn: 'Инспектор',
    sheetPinsListTitle: 'Заметки',
    noPinsOnSheetYet: 'Нет заметок',
    filterAllSources: 'Все планы и заметки',
    filterProjectNotesOnly: 'Заметки объекта',
    filterAllLocations: 'Все локации',
    summaryTotal: 'Всего',
    exportFilteredReport: 'Отчёт PDF',
    reportFilterScopeLabel: 'Фильтр',
    ctrlEnterSaveHint: 'Ctrl+Enter',
    roomLabel: 'Помещение',
    levelLabel: 'Уровень',
    axesLabel: 'Оси',
    filterAllLevels: 'Все уровни',
    customValueOption: '+ Ввести...',
    openListTab: 'Список',
    copyAllBtn: 'Копировать всё',
    copyItemLabel: 'Копировать',
    copyPhotoLabel: 'Копировать фото',
    copiedShort: 'Скопировано',
    copyFailedShort: 'Ошибка',
    noOpenRemarks: 'Нет открытых заметок',
    includeInProgress: '+ В работе',
    statuses: {
      open: 'Открыто',
      in_progress: 'В работе',
      resolved: 'Устранено'
    }
  },
  he: {
    appTitle: 'Picuah',
    appSubtitle: 'פיקוח עליון',
    projects: 'פרויקטים',
    newProject: 'פרויקט חדש',
    projectName: 'שם הפרויקט',
    projectCode: 'קוד',
    projectLocation: 'כתובת',
    createProject: 'צור',
    cancel: 'ביטול',
    save: 'שמור',
    delete: 'מחק',
    close: 'סגור',
    uploadPdf: 'העלאת תוכנית PDF',
    uploadingPdf: 'טוען PDF...',
    drawingsRegister: 'תוכניות',
    noDrawingsYet: 'אין תוכניות',
    pages: 'עמ׳',
    pageOf: 'גיליון',
    pinsCount: 'הערות',
    openPins: 'פתוחות',
    allRemarks: 'הערות',
    searchPlaceholder: 'חיפוש...',
    searchInDrawing: 'חיפוש...',
    pinLabel: 'הערה',
    createdLabel: 'נוצר',
    updatedLabel: 'עודכן',
    statusLabel: 'סטטוס',
    categoryLabel: 'תחום',
    remarkTextLabel: 'תוכן ההערה',
    remarkPlaceholder: '',
    autocompleteTitle: 'תקניות',
    saveAsTemplate: 'לתקניות',
    templatePinned: 'תקנית ★',
    usageCountShort: '×',
    mediaSection: 'מדיה',
    takePhoto: 'צילום',
    recordVideo: 'וידאו',
    recordAudio: 'הקלטה',
    stopRecording: 'עצור',
    uploadMedia: 'גלריה',
    recordingInProgress: 'מקליט',
    exportReport: 'דו"ח PDF',
    generatingReport: 'מפיק PDF...',
    cloudSync: 'ענן',
    syncNow: 'סנכרן',
    syncing: 'מסנכרן...',
    offlineReady: 'אופליין',
    onlineStatus: 'מקוון',
    offlineStatus: 'אופליין',
    backToDrawings: 'תוכניות',
    zoomIn: 'הגדל',
    zoomOut: 'הקטן',
    resetZoom: 'למסך',
    filterAll: 'כל הסטטוסים',
    withMediaOnly: 'עם מדיה',
    noMatchingRemarks: 'אין הערות',
    jumpToPin: 'לתוכנית',
    deleteConfirmPin: 'למחוק הערה זו?',
    deleteConfirmDoc: 'למחוק את התוכנית וכל ההערות?',
    cloudModalTitle: 'ענן',
    googleDriveTitle: 'Google Drive',
    oneDriveTitle: 'Microsoft OneDrive',
    clientIdLabel: 'Client ID',
    tenantIdLabel: 'Tenant ID',
    connectAccount: 'חבר',
    connectedAs: 'מחובר',
    disconnect: 'נתק',
    syncSuccess: 'סונכרן',
    exportBackupJson: 'שמור פרויקט (.picuah.pdf)',
    importBackupJson: 'פתח פרויקט (.picuah.pdf)',
    shareViaSystem: 'שיתוף',
    lastSynced: 'סנכרון',
    neverSynced: 'מקומי',
    demoDrawingBadge: 'דמו',
    categoryPlaceholder: '',
    quickNote: 'הערה',
    quickCard: 'כרטיסייה',
    quickNotePlaceholder: '',
    quickSavedToast: 'נשמר',
    mobileQrBtn: 'QR',
    mobileQrTitle: 'קוד QR',
    copyLink: 'העתק קישור',
    linkCopied: 'הועתק',
    enterFullscreen: 'מסך מלא',
    exitFullscreen: 'תצוגה רגילה',
    exportProjectBtn: 'שמור פרויקט',
    shareProjectBtn: 'שיתוף',
    openProjectBtn: 'פתח פרויקט',
    exportingProject: 'אורז...',
    importingProject: 'טוען...',
    projectImportedToast: 'הפרויקט נטען',
    projectExportedToast: 'נשמר',
    projectNoteTitle: 'הערת פרויקט',
    addProjectNoteBtn: 'הערה',
    projectNoteTag: 'פרויקט',
    openNoteCardBtn: 'פתח',
    locationsBtn: 'מיקומים',
    locationsModalTitle: 'מיקומים',
    addLocationPlaceholder: 'מיקום חדש',
    addLocationBtn: 'הוסף',
    noLocationsYet: 'הרשימה ריקה',
    selectAllLocations: 'הכל',
    clearAllLocations: 'נקה הכל',
    noteLocationLabel: 'מיקום',
    noteLocationNone: '— מיקום —',
    configureLocationsLink: 'רשימה',
    uploadLocationsFileBtn: 'מקובץ',
    downloadLocationsTemplateBtn: 'תבנית CSV',
    exportLocationsCsvBtn: 'ייצוא CSV',
    locationsFormatHelpTitle: 'מבנה קובץ',
    locationsFilterPlaceholder: 'סינון...',
    locationsTagAll: 'הכל',
    selectFilteredLocations: 'סמן מסוננים',
    clearFilteredLocations: 'נקה מסוננים',
    locationsImportedToast: 'מיקומים נטענו',
    activeWalkLocationLabel: 'מיקום',
    activeWalkLocationNone: '— מיקום —',
    moreActionsBtn: 'תפריט',
    mobileMenuPrepSection: 'קבצים ושיתוף',
    mobileMenuProjectSection: 'פרויקט',
    mobileMenuAppSection: 'אפליקציה',
    dropActiveOverlay: 'שחרר קבצים',
    inspectorPanelTitle: 'מבקר',
    toggleInspectorBtn: 'מבקר',
    sheetPinsListTitle: 'הערות',
    noPinsOnSheetYet: 'אין הערות',
    filterAllSources: 'כל התוכניות וההערות',
    filterProjectNotesOnly: 'הערות פרויקט',
    filterAllLocations: 'כל המיקומים',
    summaryTotal: 'סה"כ',
    exportFilteredReport: 'דו"ח PDF',
    reportFilterScopeLabel: 'סינון',
    ctrlEnterSaveHint: 'Ctrl+Enter',
    roomLabel: 'חדר / חלל',
    levelLabel: 'מפלס',
    axesLabel: 'צירים',
    filterAllLevels: 'כל המפלסים',
    customValueOption: '+ הזן...',
    openListTab: 'רשימה',
    copyAllBtn: 'העתק הכל',
    copyItemLabel: 'העתק',
    copyPhotoLabel: 'העתק תמונה',
    copiedShort: 'הועתק',
    copyFailedShort: 'שגיאה',
    noOpenRemarks: 'אין הערות פתוחות',
    includeInProgress: '+ בטיפול',
    statuses: {
      open: 'פתוח',
      in_progress: 'בטיפול',
      resolved: 'תוקן'
    }
  },
  en: {
    appTitle: 'Picuah',
    appSubtitle: 'Field Supervision',
    projects: 'Projects',
    newProject: 'New project',
    projectName: 'Project name',
    projectCode: 'Code',
    projectLocation: 'Location',
    createProject: 'Create',
    cancel: 'Cancel',
    save: 'Save',
    delete: 'Delete',
    close: 'Close',
    uploadPdf: 'Upload PDF plan',
    uploadingPdf: 'Uploading PDF...',
    drawingsRegister: 'Plans',
    noDrawingsYet: 'No plans',
    pages: 'sh.',
    pageOf: 'Sheet',
    pinsCount: 'notes',
    openPins: 'open',
    allRemarks: 'Notes',
    searchPlaceholder: 'Search...',
    searchInDrawing: 'Search...',
    pinLabel: 'Note',
    createdLabel: 'Created',
    updatedLabel: 'Updated',
    statusLabel: 'Status',
    categoryLabel: 'Discipline',
    remarkTextLabel: 'Note text',
    remarkPlaceholder: '',
    autocompleteTitle: 'Templates',
    saveAsTemplate: 'Template',
    templatePinned: 'Template ★',
    usageCountShort: '×',
    mediaSection: 'Media',
    takePhoto: 'Photo',
    recordVideo: 'Video',
    recordAudio: 'Audio',
    stopRecording: 'Stop',
    uploadMedia: 'Gallery',
    recordingInProgress: 'Recording',
    exportReport: 'PDF report',
    generatingReport: 'Building PDF...',
    cloudSync: 'Cloud',
    syncNow: 'Sync',
    syncing: 'Syncing...',
    offlineReady: 'Offline',
    onlineStatus: 'Online',
    offlineStatus: 'Offline',
    backToDrawings: 'Plans',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    resetZoom: 'Fit',
    filterAll: 'All statuses',
    withMediaOnly: 'With media',
    noMatchingRemarks: 'No notes',
    jumpToPin: 'On plan',
    deleteConfirmPin: 'Delete this note?',
    deleteConfirmDoc: 'Delete this plan and all its notes?',
    cloudModalTitle: 'Cloud',
    googleDriveTitle: 'Google Drive',
    oneDriveTitle: 'Microsoft OneDrive',
    clientIdLabel: 'Client ID',
    tenantIdLabel: 'Tenant ID',
    connectAccount: 'Connect',
    connectedAs: 'Connected',
    disconnect: 'Disconnect',
    syncSuccess: 'Synced',
    exportBackupJson: 'Save project (.picuah.pdf)',
    importBackupJson: 'Open project (.picuah.pdf)',
    shareViaSystem: 'Share',
    lastSynced: 'Synced',
    neverSynced: 'Local',
    demoDrawingBadge: 'Demo',
    categoryPlaceholder: '',
    quickNote: 'Note',
    quickCard: 'Card',
    quickNotePlaceholder: '',
    quickSavedToast: 'Saved',
    mobileQrBtn: 'QR',
    mobileQrTitle: 'QR Code',
    copyLink: 'Copy link',
    linkCopied: 'Copied',
    enterFullscreen: 'Full screen',
    exitFullscreen: 'Exit',
    exportProjectBtn: 'Save project',
    shareProjectBtn: 'Share',
    openProjectBtn: 'Open project',
    exportingProject: 'Packing...',
    importingProject: 'Loading...',
    projectImportedToast: 'Project opened',
    projectExportedToast: 'Saved',
    projectNoteTitle: 'Project note',
    addProjectNoteBtn: 'Note',
    projectNoteTag: 'Project',
    openNoteCardBtn: 'Open',
    locationsBtn: 'Locations',
    locationsModalTitle: 'Locations',
    addLocationPlaceholder: 'New location',
    addLocationBtn: 'Add',
    noLocationsYet: 'Empty list',
    selectAllLocations: 'All',
    clearAllLocations: 'Clear all',
    noteLocationLabel: 'Location',
    noteLocationNone: '— Location —',
    configureLocationsLink: 'List',
    uploadLocationsFileBtn: 'From file',
    downloadLocationsTemplateBtn: 'CSV template',
    exportLocationsCsvBtn: 'Export CSV',
    locationsFormatHelpTitle: 'File format',
    locationsFilterPlaceholder: 'Filter...',
    locationsTagAll: 'All',
    selectFilteredLocations: 'Check shown',
    clearFilteredLocations: 'Uncheck shown',
    locationsImportedToast: 'Locations loaded',
    activeWalkLocationLabel: 'Location',
    activeWalkLocationNone: '— Location —',
    moreActionsBtn: 'Menu',
    mobileMenuPrepSection: 'Files & transfer',
    mobileMenuProjectSection: 'Project',
    mobileMenuAppSection: 'App',
    dropActiveOverlay: 'Drop files',
    inspectorPanelTitle: 'Inspector',
    toggleInspectorBtn: 'Inspector',
    sheetPinsListTitle: 'Notes',
    noPinsOnSheetYet: 'No notes',
    filterAllSources: 'All plans & notes',
    filterProjectNotesOnly: 'Project notes',
    filterAllLocations: 'All locations',
    summaryTotal: 'Total',
    exportFilteredReport: 'PDF report',
    reportFilterScopeLabel: 'Filter',
    ctrlEnterSaveHint: 'Ctrl+Enter',
    roomLabel: 'Room',
    levelLabel: 'Level',
    axesLabel: 'Axes',
    filterAllLevels: 'All levels',
    customValueOption: '+ Custom...',
    openListTab: 'List',
    copyAllBtn: 'Copy all',
    copyItemLabel: 'Copy',
    copyPhotoLabel: 'Copy photo',
    copiedShort: 'Copied',
    copyFailedShort: 'Copy failed',
    noOpenRemarks: 'No open notes',
    includeInProgress: '+ In progress',
    statuses: {
      open: 'Open',
      in_progress: 'In progress',
      resolved: 'Resolved'
    }
  }
};
