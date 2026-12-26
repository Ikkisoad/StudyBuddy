export type ToolType = 'select' | 'pen' | 'highlighter' | 'text' | 'eraser';

export type ViewMode = 'single' | 'continuous';


/** A tab the user made in the library, to keep some of their books in. */
export interface BookTab {
  id: string;
  name: string;
  /** Tabs are shown from the lowest to the highest */
  order: number;
}

export type LibraryFilter = 'all' | 'reading' | 'completed' | 'unstarted';

export type LibrarySort = 'recent' | 'title' | 'progress' | 'added';

export type LibraryLayout = 'grid' | 'list';

export type DocumentSourceType = 'pdf' | 'images' | 'text';

export interface HomeworkPage {
  page: number;
  done: boolean;
  /** When it was ticked, in ms since 1970. Missing on pages ticked before this was kept. */
  doneAt?: number;
  /** Study time spent on the page before it was ticked. Missing until the timer has counted some. */
  ms?: number;
}

/** A finished page that has left the homework list, kept for the history. */
export interface FinishedHomework {
  page: number;
  /** As on HomeworkPage */
  doneAt?: number;
  ms?: number;
}

export interface PdfMeta {
  id: string;
  title: string;
  /** Original filename or folder name as imported */
  fileName: string;
  /** Raw title extracted from PDF metadata, if any */
  pdfInfoTitle?: string;
  /** Defaults to 'pdf' for backward compatibility with existing records */
  sourceType?: DocumentSourceType;
  fileSize: number;
  pageCount: number;
  /** 1-indexed page where the user last stopped */
  lastPage: number;
  /** Highest page reached (for optional tracking) */
  maxPageReached: number;
  /** Array of 1-indexed bookmarked page numbers */
  bookmarks: number[];
  homeworkPages?: HomeworkPage[];
  /** Ticked pages that were cleared or removed from the list. Ticked pages still on it are not repeated here. */
  homeworkHistory?: FinishedHomework[];
  /** Number of pages that currently have at least one annotation */
  annotatedPages: number[];
  /** The user's tab this book is in. Every book is also in the Library tab. */
  tabId?: string;
  /** Optional short study note or category tag */
  tag?: string;
  addedAt: number;
  lastOpenedAt: number;
  /** Restored from a backup, but its file has not been added to this library yet */
  needsFile?: boolean;
  /** Data URL of the rendered first-page thumbnail */
  thumbnailDataUrl?: string;
}

export interface StrokePoint {
  /** Normalized X coordinate [0..1] relative to rendered page width */
  x: number;
  /** Normalized Y coordinate [0..1] relative to rendered page height */
  y: number;
  /** Pointer pressure [0..1] */
  p: number;
}

export interface StrokeAnnotation {
  id: string;
  type: 'stroke';
  tool: 'pen' | 'highlighter';
  color: string;
  /** Stroke width normalized relative to page width (e.g. 0.003) */
  width: number;
  opacity: number;
  points: StrokePoint[];
  createdAt: number;
}

export interface TextAnnotation {
  id: string;
  type: 'text';
  /** Notes without an anchor use their top-left corner. */
  anchor?: 'center' | 'left-center';
  /** Normalized X coordinate of the anchor [0..1] */
  x: number;
  /** Normalized Y coordinate of the anchor [0..1] */
  y: number;
  text: string;
  color: string;
  /** Font size normalized relative to page width (e.g. 0.022) */
  fontSize: number;
  createdAt: number;
  updatedAt: number;
}

export type Annotation = StrokeAnnotation | TextAnnotation;

/** Pages are numbered from 1. An answer sheet uses the matching page number with a prefix. */
export type AnnotationPage = number | `answer:${number}`;

export interface PageAnnotationsRecord {
  /** Composite key: `${pdfId}:${pageNumber}` */
  key: string;
  pdfId: string;
  pageNumber: AnnotationPage;
  annotations: Annotation[];
  updatedAt: number;
}

/** Time studied on one day with one book. */
export interface StudyTimeRecord {
  /** Composite key: `${day}:${pdfId}` */
  key: string;
  /** The user's own calendar day, such as '2026-12-21' */
  day: string;
  /** Empty when no book was open */
  pdfId: string;
  ms: number;
}

export interface StudyBackup {
  version: 1;
  exportedAt: number;
  pdfs: Array<Omit<PdfMeta, 'thumbnailDataUrl'>>;
  annotations: PageAnnotationsRecord[];
  /** Missing in backups from before version 1.3 */
  tabs?: BookTab[];
  /** Missing in backups from before version 1.5 */
  studyTime?: StudyTimeRecord[];
}
