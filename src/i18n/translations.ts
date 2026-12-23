import { AnnotationCategory, AnnotationStatus, Language } from '../types';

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
  noDrawingsHint: string;
  pages: string;
  pageOf: string;
  pinsCount: string;
  openPins: string;
  allRemarks: string;
  searchPlaceholder: string;
  searchInDrawing: string;
  addPinMode: string;
  addPinActiveHint: string;
  tapDrawingToPlace: string;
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
  noMediaYet: string;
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
  cloudModalDesc: string;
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
  cloudSetupHintGDrive: string;
  cloudSetupHintOneDrive: string;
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
  mobileQrHint: string;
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
  locationsModalHint: string;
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
  desktopPrepTitle: string;
  dropFilesHint: string;
  dropActiveOverlay: string;
  inspectorPanelTitle: string;
  toggleInspectorBtn: string;
  sheetPinsListTitle: string;
  noPinsOnSheetYet: string;
  desktopPlacePinHint: string;
  selectPinToInspectHint: string;
  filterAllSources: string;
  filterProjectNotesOnly: string;
  filterAllLocations: string;
  summaryTotal: string;
  exportFilteredReport: string;
  reportFilterScopeLabel: string;
  ctrlEnterSaveHint: string;
  statuses: Record<AnnotationStatus, string>;
}

export const translations: Record<Language, TranslationDictionary> = {
  ru: {
    appTitle: 'Picuah',
    appSubtitle: 'Строительный контроль на объекте',
    projects: 'Объекты',
    newProject: 'Новый объект',
    projectName: 'Название объекта',
    projectCode: 'Шифр проекта',
    projectLocation: 'Адрес / площадка',
    createProject: 'Создать объект',
    cancel: 'Отмена',
    save: 'Сохранить',
    delete: 'Удалить',
    close: 'Закрыть',
    uploadPdf: 'Загрузить чертёж PDF',
    uploadingPdf: 'Обработка PDF...',
    drawingsRegister: 'Ведомость чертежей',
    noDrawingsYet: 'Чертежи ещё не загружены',
    noDrawingsHint: 'Загрузите PDF-план этажа, опалубочный или арматурный чертёж для расстановки отметок на площадке.',
    pages: 'л.',
    pageOf: 'Лист',
    pinsCount: 'отметок',
    openPins: 'открыто',
    allRemarks: 'Реестр отметок',
    searchPlaceholder: 'Поиск по всем отметкам, тексту, шифру листа...',
    searchInDrawing: 'Фильтр отметок на чертеже...',
    addPinMode: 'Поставить отметку',
    addPinActiveHint: 'Коснитесь точки на чертеже',
    tapDrawingToPlace: 'Нажмите в нужное место плана (или удерживайте палец на чертеже), чтобы поставить отметку',
    pinLabel: 'Отметка',
    createdLabel: 'Создано',
    updatedLabel: 'Изменено',
    statusLabel: 'Статус',
    categoryLabel: 'Раздел контроля',
    remarkTextLabel: 'Содержание замечания',
    remarkPlaceholder: 'Начните вводить текст — появятся варианты из типовых и прошлых отметок...',
    autocompleteTitle: 'Подходящие формулировки из базы отметок',
    saveAsTemplate: 'В типовые',
    templatePinned: 'Типовая ★',
    usageCountShort: 'исп.',
    mediaSection: 'Фото, видео и голосовые записи',
    takePhoto: 'Фото',
    recordVideo: 'Видео',
    recordAudio: 'Аудио',
    stopRecording: 'Стоп',
    uploadMedia: 'Из галереи',
    recordingInProgress: 'Идёт запись...',
    noMediaYet: 'Прикрепите фото дефекта, видео или запишите голосовой комментарий',
    exportReport: 'Отчёт PDF',
    generatingReport: 'Сборка PDF...',
    cloudSync: 'Облако',
    syncNow: 'Синхронизировать',
    syncing: 'Синхронизация...',
    offlineReady: 'Доступно офлайн',
    onlineStatus: 'В сети',
    offlineStatus: 'Офлайн-режим',
    backToDrawings: 'К чертежам',
    zoomIn: 'Приблизить',
    zoomOut: 'Отдалить',
    resetZoom: 'По экрану',
    filterAll: 'Все статусы',
    withMediaOnly: 'С фото/видео/аудио',
    noMatchingRemarks: 'Отметки по заданному запросу не найдены',
    jumpToPin: 'Показать на плане',
    deleteConfirmPin: 'Удалить эту отметку и прикреплённые медиафайлы?',
    deleteConfirmDoc: 'Удалить чертёж со всеми его отметками?',
    cloudModalTitle: 'Облачная синхронизация (Google Drive и Microsoft OneDrive)',
    cloudModalDesc: 'Все чертежи, отметки и медиа всегда сохраняются локально на устройстве (IndexedDB) для работы без связи и синхронизируются с выбранным облаком.',
    googleDriveTitle: 'Google Drive',
    oneDriveTitle: 'Microsoft OneDrive / SharePoint',
    clientIdLabel: 'OAuth Client ID приложения',
    tenantIdLabel: 'Tenant ID (или common)',
    connectAccount: 'Подключить аккаунт',
    connectedAs: 'Подключено',
    disconnect: 'Отключить',
    syncSuccess: 'Данные и медиа успешно синхронизированы с облаком',
    exportBackupJson: 'Экспорт проекта (.picuah.zip)',
    importBackupJson: 'Открыть проект (.picuah.zip)',
    shareViaSystem: 'Отправить через OneDrive / Drive / WhatsApp',
    cloudSetupHintGDrive: 'Укажите Web OAuth Client ID из Google Cloud Console (Drive API scope: drive.file).',
    cloudSetupHintOneDrive: 'Укажите Application (client) ID из Microsoft Entra / Azure Portal (SPA redirect на текущий адрес, права Files.ReadWrite).',
    lastSynced: 'Последняя синхронизация',
    neverSynced: 'Только локально на устройстве',
    demoDrawingBadge: 'Демо-план',
    categoryPlaceholder: 'Например: ОВ/ВК, Спринклеры, Конструктив...',
    quickNote: 'Заметка',
    quickCard: 'Карточка',
    quickNotePlaceholder: 'Введите текст заметки...',
    quickSavedToast: 'Сохранено в отметку',
    mobileQrBtn: 'Телефон',
    mobileQrTitle: 'Открыть Picuah на iPhone / Android',
    mobileQrHint: 'Наведите камеру телефона на QR-код. На iPhone в Safari нажмите «Поделиться → На экран Домой», чтобы установить приложение с постоянным офлайн-хранилищем.',
    copyLink: 'Копировать ссылку',
    linkCopied: 'Ссылка скопирована',
    enterFullscreen: 'На весь экран',
    exitFullscreen: 'Обычный вид',
    exportProjectBtn: 'Экспорт проекта',
    shareProjectBtn: 'Отправить',
    openProjectBtn: 'Открыть проект',
    exportingProject: 'Упаковка...',
    importingProject: 'Загрузка...',
    projectImportedToast: 'Проект открыт',
    projectExportedToast: 'Файл проекта сохранён',
    projectNoteTitle: 'Заметка проекта',
    addProjectNoteBtn: 'Заметка',
    projectNoteTag: 'Объект',
    openNoteCardBtn: 'Открыть',
    locationsBtn: 'Локации',
    locationsModalTitle: 'Локации для обследования',
    locationsModalHint: 'Подготовьте общий список локаций и отметьте галочками те, которые проверяются в текущем обследовании — они будут доступны в выпадающем списке при создании заметки с главной страницы.',
    addLocationPlaceholder: 'Локация (можно с тегами: Лифтовой холл | Корп. А | Эт. 3 | #МОП)',
    addLocationBtn: 'Добавить',
    noLocationsYet: 'Список локаций пуст. Добавьте вручную или загрузите готовый файл (.csv, .txt, .json).',
    selectAllLocations: 'Отметить все',
    clearAllLocations: 'Снять все',
    noteLocationLabel: 'Локация',
    noteLocationNone: '— Выберите локацию —',
    configureLocationsLink: 'Настроить список локаций',
    uploadLocationsFileBtn: 'Загрузить из файла',
    downloadLocationsTemplateBtn: 'Шаблон CSV',
    exportLocationsCsvBtn: 'Выгрузить CSV',
    locationsFormatHelpTitle: 'Формат файла и поддерживаемые теги',
    locationsFilterPlaceholder: 'Фильтр по названию, этажу, тегу...',
    locationsTagAll: 'Все',
    selectFilteredLocations: 'Отметить найденные',
    clearFilteredLocations: 'Снять с найденных',
    locationsImportedToast: 'Загружено локаций',
    activeWalkLocationLabel: 'Локация обхода',
    activeWalkLocationNone: '— Без привязки к локации —',
    moreActionsBtn: 'Меню и настройки',
    mobileMenuPrepSection: 'Обмен проектом и файлы',
    mobileMenuProjectSection: 'Настройки объекта',
    mobileMenuAppSection: 'Облако, QR и язык',
    desktopPrepTitle: 'Подготовка объекта и обмен со стройкой',
    dropFilesHint: 'Перетащите сюда PDF-чертежи, файл локаций (.csv/.txt) или пакет проекта с телефона (.picuah.zip / .pdf)',
    dropActiveOverlay: 'Отпустите файлы для загрузки в проект',
    inspectorPanelTitle: 'Инспектор чертежа',
    toggleInspectorBtn: 'Инспектор',
    sheetPinsListTitle: 'Отметки чертежа',
    noPinsOnSheetYet: 'На этом чертеже пока нет отметок.',
    desktopPlacePinHint: 'Удерживайте кнопку мыши или дважды кликните на плане, чтобы поставить отметку.',
    selectPinToInspectHint: 'Выберите отметку на плане или в списке выше, чтобы прослушать аудио, посмотреть фото и отредактировать текст для отчёта.',
    filterAllSources: 'Все чертежи и заметки',
    filterProjectNotesOnly: 'Только заметки объекта',
    filterAllLocations: 'Все локации',
    summaryTotal: 'Всего',
    exportFilteredReport: 'Отчёт по выборке',
    reportFilterScopeLabel: 'Выборка отчёта',
    ctrlEnterSaveHint: 'Ctrl+Enter — сохранить',
    statuses: {
      open: 'Замечание открыто',
      in_progress: 'В устранении',
      resolved: 'Устранено'
    }
  },
  he: {
    appTitle: 'Picuah',
    appSubtitle: 'פיקוח עליון ובקרת איכות באתר',
    projects: 'פרויקטים',
    newProject: 'פרויקט חדש',
    projectName: 'שם הפרויקט',
    projectCode: 'מספר פרויקט',
    projectLocation: 'כתובת / אתר',
    createProject: 'צור פרויקט',
    cancel: 'ביטול',
    save: 'שמור',
    delete: 'מחק',
    close: 'סגור',
    uploadPdf: 'העלאת תוכנית PDF',
    uploadingPdf: 'מעבד PDF...',
    drawingsRegister: 'רשימת תוכניות',
    noDrawingsYet: 'טרם הועלו תוכניות',
    noDrawingsHint: 'העלה תוכנית קונסטרוקציה, תפסנות או אדריכלות (PDF) לסימון הערות בשטח.',
    pages: 'עמ׳',
    pageOf: 'גיליון',
    pinsCount: 'הערות',
    openPins: 'פתוחות',
    allRemarks: 'יומן הערות וליקויים',
    searchPlaceholder: 'חיפוש בכל ההערות, טקסט, מספר תוכנית...',
    searchInDrawing: 'סינון הערות בתוכנית...',
    addPinMode: 'הוסף סימון',
    addPinActiveHint: 'גע בנקודה בתוכנית',
    tapDrawingToPlace: 'לחץ על המיקום המדויק בתוכנית (או לחיצה ארוכה) להוספת סימון פיקוח',
    pinLabel: 'סימון',
    createdLabel: 'נוצר',
    updatedLabel: 'עודכן',
    statusLabel: 'סטטוס',
    categoryLabel: 'תחום בקרה',
    remarkTextLabel: 'פירוט ההערה / הליקוי',
    remarkPlaceholder: 'התחל להקליד — יוצגו הצעות מהערות קודמות ותקניות...',
    autocompleteTitle: 'השלמה אוטומטית ממאגר ההערות',
    saveAsTemplate: 'שמור כתקנית',
    templatePinned: 'תקנית ★',
    usageCountShort: 'שימושים',
    mediaSection: 'תיעוד תמונות, וידאו והקלטות קול',
    takePhoto: 'צילום',
    recordVideo: 'וידאו',
    recordAudio: 'הקלטה',
    stopRecording: 'עצור',
    uploadMedia: 'מהגלריה',
    recordingInProgress: 'מקליט כעת...',
    noMediaYet: 'צרף תמונה מהשטח, סרטון קצר או הקלטה קולית',
    exportReport: 'דו"ח PDF',
    generatingReport: 'מפיק דו"ח...',
    cloudSync: 'ענן',
    syncNow: 'סנכרן כעת',
    syncing: 'מסנכרן...',
    offlineReady: 'זמין אופליין',
    onlineStatus: 'מקוון',
    offlineStatus: 'מצב אופליין',
    backToDrawings: 'לתוכניות',
    zoomIn: 'הגדל',
    zoomOut: 'הקטן',
    resetZoom: 'התאם למסך',
    filterAll: 'כל הסטטוסים',
    withMediaOnly: 'עם מדיה בלבד',
    noMatchingRemarks: 'לא נמצאו הערות התואמות לחיפוש',
    jumpToPin: 'הצג בתוכנית',
    deleteConfirmPin: 'האם למחוק סימון זה ואת קבצי המדיה שלו?',
    deleteConfirmDoc: 'האם למחוק את התוכנית וכל ההערות שבה?',
    cloudModalTitle: 'סנכרון ענן (Google Drive ו-Microsoft OneDrive)',
    cloudModalDesc: 'כל התוכניות והתיעוד נשמרים מקומית במכשיר לעבודה ללא קליטה ומסתנכרנים לענן הנבחר.',
    googleDriveTitle: 'Google Drive',
    oneDriveTitle: 'Microsoft OneDrive / SharePoint',
    clientIdLabel: 'מזהה אפליקציה (OAuth Client ID)',
    tenantIdLabel: 'Tenant ID (או common)',
    connectAccount: 'חבר חשבון',
    connectedAs: 'מחובר',
    disconnect: 'נתק',
    syncSuccess: 'הנתונים והמדיה סונכרנו בהצלחה לענן',
    exportBackupJson: 'ייצוא פרויקט (.picuah.zip)',
    importBackupJson: 'פתיחת פרויקט (.picuah.zip)',
    shareViaSystem: 'שיתוף מהיר ל-OneDrive / Drive / WhatsApp',
    cloudSetupHintGDrive: 'הזן OAuth Web Client ID מ-Google Cloud Console (הרשאת drive.file).',
    cloudSetupHintOneDrive: 'הזן Application Client ID מ-Microsoft Entra (סוג SPA עם הרשאת Files.ReadWrite).',
    lastSynced: 'סנכרון אחרון',
    neverSynced: 'שמור מקומית במכשיר בלבד',
    demoDrawingBadge: 'תוכנית לדוגמה',
    categoryPlaceholder: 'לדוגמה: אינסטלציה, ספרינקלרים, קונסטרוקציה...',
    quickNote: 'הערה',
    quickCard: 'כרטיסייה',
    quickNotePlaceholder: 'הקלד הערה מהירה...',
    quickSavedToast: 'נשמר בסימון',
    mobileQrBtn: 'נייד',
    mobileQrTitle: 'פתיחת Picuah באייפון / אנדרואיד',
    mobileQrHint: 'סרוק את קוד ה-QR במצלמת הטלפון. באייפון (Safari) לחץ על "שיתוף ← הוסף למסך הבית" להתקנת האפליקציה ושמירת הנתונים אופליין.',
    copyLink: 'העתק קישור',
    linkCopied: 'הקישור הועתק',
    enterFullscreen: 'מסך מלא',
    exitFullscreen: 'תצוגה רגילה',
    exportProjectBtn: 'ייצוא פרויקט',
    shareProjectBtn: 'שיתוף',
    openProjectBtn: 'פתח פרויקט',
    exportingProject: 'אורז...',
    importingProject: 'טוען...',
    projectImportedToast: 'הפרויקט נטען',
    projectExportedToast: 'קובץ הפרויקט נשמר',
    projectNoteTitle: 'הערת פרויקט',
    addProjectNoteBtn: 'הערה',
    projectNoteTag: 'פרויקט',
    openNoteCardBtn: 'פתח',
    locationsBtn: 'מיקומים',
    locationsModalTitle: 'מיקומים לבדיקה בפרויקט',
    locationsModalHint: 'הכן רשימת מיקומים וסמן ב-V את המיקומים שייבדקו בסיור הנוכחי — הם יופיעו ברשימה הנפתחת בעת יצירת הערת פרויקט.',
    addLocationPlaceholder: 'מיקום (אפשר עם תגיות: לובי מעליות | מגדל א | קומה 3 | #ציבורי)',
    addLocationBtn: 'הוסף',
    noLocationsYet: 'רשימת המיקומים ריקה. הוסף ידנית או טען מקובץ (.csv, .txt, .json).',
    selectAllLocations: 'סמן הכל',
    clearAllLocations: 'נקה הכל',
    noteLocationLabel: 'מיקום',
    noteLocationNone: '— בחר מיקום —',
    configureLocationsLink: 'ערוך רשימת מיקומים',
    uploadLocationsFileBtn: 'טען מקובץ',
    downloadLocationsTemplateBtn: 'תבנית CSV',
    exportLocationsCsvBtn: 'ייצוא CSV',
    locationsFormatHelpTitle: 'מבנה הקובץ ותגיות נתמכות',
    locationsFilterPlaceholder: 'סינון לפי שם, קומה, תגית...',
    locationsTagAll: 'הכל',
    selectFilteredLocations: 'סמן מסוננים',
    clearFilteredLocations: 'נקה מסוננים',
    locationsImportedToast: 'נטענו מיקומים',
    activeWalkLocationLabel: 'מיקום בסיור',
    activeWalkLocationNone: '— ללא שיוך מיקום —',
    moreActionsBtn: 'תפריט והגדרות',
    mobileMenuPrepSection: 'שיתוף פרויקט וקבצים',
    mobileMenuProjectSection: 'הגדרות פרויקט',
    mobileMenuAppSection: 'ענן, QR ושפה',
    desktopPrepTitle: 'הכנת פרויקט וסנכרון עם השטח',
    dropFilesHint: 'גרור לכאן תוכניות PDF, קובץ מיקומים (.csv/.txt) או חבילת פרויקט מהנייד (.picuah.zip / .pdf)',
    dropActiveOverlay: 'שחרר קבצים לטעינה לפרויקט',
    inspectorPanelTitle: 'מבקר תוכנית',
    toggleInspectorBtn: 'מבקר',
    sheetPinsListTitle: 'סימונים בתוכנית',
    noPinsOnSheetYet: 'אין עדיין סימונים בתוכנית זו.',
    desktopPlacePinHint: 'לחיצה ארוכה או לחיצה כפולה על התוכנית להוספת סימון.',
    selectPinToInspectHint: 'בחר סימון בתוכנית או ברשימה למעלה להאזנה להקלטות, צפייה בתמונות ועריכת נוסח הדו"ח.',
    filterAllSources: 'כל התוכניות וההערות',
    filterProjectNotesOnly: 'הערות פרויקט בלבד',
    filterAllLocations: 'כל המיקומים',
    summaryTotal: 'סה"כ',
    exportFilteredReport: 'דו"ח לפי סינון',
    reportFilterScopeLabel: 'חתך דו"ח',
    ctrlEnterSaveHint: 'Ctrl+Enter לשמירה',
    statuses: {
      open: 'פתוח לטיפול',
      in_progress: 'בביצוע תיקון',
      resolved: 'תוקן ואושר'
    }
  },
  en: {
    appTitle: 'Picuah',
    appSubtitle: 'Field Construction Supervision',
    projects: 'Projects',
    newProject: 'New project',
    projectName: 'Project name',
    projectCode: 'Project code',
    projectLocation: 'Site location',
    createProject: 'Create project',
    cancel: 'Cancel',
    save: 'Save',
    delete: 'Delete',
    close: 'Close',
    uploadPdf: 'Upload PDF drawing',
    uploadingPdf: 'Processing PDF...',
    drawingsRegister: 'Drawing register',
    noDrawingsYet: 'No PDF drawings uploaded',
    noDrawingsHint: 'Upload a structural, formwork, rebar, or architectural PDF plan to place field pins.',
    pages: 'sh.',
    pageOf: 'Sheet',
    pinsCount: 'pins',
    openPins: 'open',
    allRemarks: 'Remarks log',
    searchPlaceholder: 'Search across all remarks, text, sheet code...',
    searchInDrawing: 'Filter pins on sheet...',
    addPinMode: 'Place pin',
    addPinActiveHint: 'Tap spot on drawing',
    tapDrawingToPlace: 'Tap the exact location on the drawing (or long-press anywhere) to drop an inspection pin',
    pinLabel: 'Pin',
    createdLabel: 'Created',
    updatedLabel: 'Updated',
    statusLabel: 'Status',
    categoryLabel: 'Discipline',
    remarkTextLabel: 'Inspection finding',
    remarkPlaceholder: 'Start typing — matching standard & previous remarks will appear...',
    autocompleteTitle: 'Suggested standard & past remarks',
    saveAsTemplate: 'Pin template',
    templatePinned: 'Standard ★',
    usageCountShort: 'uses',
    mediaSection: 'Photos, video & voice notes',
    takePhoto: 'Photo',
    recordVideo: 'Video',
    recordAudio: 'Audio',
    stopRecording: 'Stop',
    uploadMedia: 'Gallery',
    recordingInProgress: 'Recording...',
    noMediaYet: 'Capture a site photo, short video, or voice memo',
    exportReport: 'PDF report',
    generatingReport: 'Building PDF...',
    cloudSync: 'Cloud',
    syncNow: 'Sync now',
    syncing: 'Syncing...',
    offlineReady: 'Offline ready',
    onlineStatus: 'Online',
    offlineStatus: 'Offline mode',
    backToDrawings: 'Drawings',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    resetZoom: 'Fit sheet',
    filterAll: 'All statuses',
    withMediaOnly: 'With media only',
    noMatchingRemarks: 'No remarks match the current search filter',
    jumpToPin: 'Locate on plan',
    deleteConfirmPin: 'Delete this pin and all attached media?',
    deleteConfirmDoc: 'Delete this PDF drawing and all its pins?',
    cloudModalTitle: 'Cloud Sync (Google Drive & Microsoft OneDrive)',
    cloudModalDesc: 'All drawings, pins, and media are stored offline-first in IndexedDB and synced with your selected cloud drive.',
    googleDriveTitle: 'Google Drive',
    oneDriveTitle: 'Microsoft OneDrive / SharePoint',
    clientIdLabel: 'OAuth Application Client ID',
    tenantIdLabel: 'Tenant ID (or common)',
    connectAccount: 'Connect account',
    connectedAs: 'Connected',
    disconnect: 'Disconnect',
    syncSuccess: 'Project drawings, remarks, and media synced to cloud',
    exportBackupJson: 'Export project (.picuah.zip)',
    importBackupJson: 'Open project (.picuah.zip)',
    shareViaSystem: 'Share to OneDrive / Drive / WhatsApp',
    cloudSetupHintGDrive: 'Enter your Google Cloud Web OAuth Client ID (with drive.file scope enabled).',
    cloudSetupHintOneDrive: 'Enter your Microsoft Entra SPA Client ID (with Files.ReadWrite delegated permission).',
    lastSynced: 'Last synced',
    neverSynced: 'Stored locally on device',
    demoDrawingBadge: 'Sample plan',
    categoryPlaceholder: 'e.g. MEP, Sprinklers, Structural...',
    quickNote: 'Note',
    quickCard: 'Full card',
    quickNotePlaceholder: 'Type quick note...',
    quickSavedToast: 'Saved to pin',
    mobileQrBtn: 'Mobile',
    mobileQrTitle: 'Open Picuah on iPhone / Android',
    mobileQrHint: 'Scan this QR code with your phone camera. On iPhone in Safari tap "Share → Add to Home Screen" for full offline storage.',
    copyLink: 'Copy link',
    linkCopied: 'Link copied',
    enterFullscreen: 'Full screen',
    exitFullscreen: 'Exit full screen',
    exportProjectBtn: 'Export project',
    shareProjectBtn: 'Share',
    openProjectBtn: 'Open project',
    exportingProject: 'Packing...',
    importingProject: 'Loading...',
    projectImportedToast: 'Project opened',
    projectExportedToast: 'Project package saved',
    projectNoteTitle: 'Project note',
    addProjectNoteBtn: 'Note',
    projectNoteTag: 'Project',
    openNoteCardBtn: 'Open',
    locationsBtn: 'Locations',
    locationsModalTitle: 'Inspection locations',
    locationsModalHint: 'Prepare your location list and check the ones inspected on this visit — checked locations appear in the dropdown when creating a project note.',
    addLocationPlaceholder: 'Location (optional tags: Lobby | Bldg A | Floor 3 | #MEP)',
    addLocationBtn: 'Add',
    noLocationsYet: 'No locations yet. Add manually or upload a file (.csv, .txt, .json).',
    selectAllLocations: 'Check all',
    clearAllLocations: 'Uncheck all',
    noteLocationLabel: 'Location',
    noteLocationNone: '— Select location —',
    configureLocationsLink: 'Configure locations',
    uploadLocationsFileBtn: 'Load from file',
    downloadLocationsTemplateBtn: 'CSV template',
    exportLocationsCsvBtn: 'Export CSV',
    locationsFormatHelpTitle: 'File format & supported tags',
    locationsFilterPlaceholder: 'Filter by name, floor, tag...',
    locationsTagAll: 'All',
    selectFilteredLocations: 'Check shown',
    clearFilteredLocations: 'Uncheck shown',
    locationsImportedToast: 'Locations imported',
    activeWalkLocationLabel: 'Walk location',
    activeWalkLocationNone: '— No location preset —',
    moreActionsBtn: 'Menu & settings',
    mobileMenuPrepSection: 'Project transfer & files',
    mobileMenuProjectSection: 'Project setup',
    mobileMenuAppSection: 'Cloud, QR & language',
    desktopPrepTitle: 'Project preparation & site handoff',
    dropFilesHint: 'Drag & drop PDF drawings, a locations file (.csv/.txt), or a mobile project bundle (.picuah.zip / .pdf)',
    dropActiveOverlay: 'Drop files to import into project',
    inspectorPanelTitle: 'Drawing inspector',
    toggleInspectorBtn: 'Inspector',
    sheetPinsListTitle: 'Drawing pins',
    noPinsOnSheetYet: 'No pins placed on this drawing yet.',
    desktopPlacePinHint: 'Long-press or double-click anywhere on the drawing to place an inspection pin.',
    selectPinToInspectHint: 'Select a pin on the plan or in the list above to play field audio, inspect photos, and edit formal report text.',
    filterAllSources: 'All drawings & notes',
    filterProjectNotesOnly: 'Project notes only',
    filterAllLocations: 'All locations',
    summaryTotal: 'Total',
    exportFilteredReport: 'Filtered PDF report',
    reportFilterScopeLabel: 'Report scope',
    ctrlEnterSaveHint: 'Ctrl+Enter to save',
    statuses: {
      open: 'Open issue',
      in_progress: 'In remediation',
      resolved: 'Resolved'
    }
  }
};
