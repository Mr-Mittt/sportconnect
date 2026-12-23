/** Mirrors the server's `FeedbackAdminResponse` (FEEDBACK-1). `senderName` and `avatarUrl` are null when the sender's row is gone. */
export interface AdminFeedbackItem {
  id: string;
  userId: string;
  senderName: string | null;
  avatarUrl: string | null;
  message: string;
  /** The route the user was on when they sent it: plain text, never a link. */
  pagePath: string;
  createdAt: string;
}

/** The page of `GET /api/admin/feedback` (Spring's `Page`: `number` is 0-based). */
export interface AdminFeedbackPage {
  content: AdminFeedbackItem[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
  first: boolean;
  last: boolean;
}

export const ADMIN_FEEDBACK_PAGE_SIZE = 20;
