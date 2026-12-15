export type ChatbotActionType =
  | 'create_daily_task'
  | 'update_daily_task'
  | 'complete_daily_task'
  | 'apply_leave'
  | 'respond_delegation'
  | 'create_note'
  | 'create_task_from_note_action_item'
  | 'send_mention'
  | 'send_project_chat'
  | 'sync_calendar'
  | 'raise_ceo_token';

export type ChatbotActionStatus =
  | 'pending'
  | 'executed'
  | 'cancelled'
  | 'expired';

export interface ChatbotActionFieldPreview {
  label: string;
  value: string;
}

export interface ChatbotActionProposal {
  id: string;
  actionType: ChatbotActionType;
  title: string;
  description: string;
  userId: string;
  userName: string;
  sessionId: string;
  status: ChatbotActionStatus;
  fields: ChatbotActionFieldPreview[];
  payload: Record<string, unknown>;
  createdAt: string;
  expiresAt: string;
  resolvedAt?: string | null;
  resultSummary?: string | null;
  resultLink?: string | null;
}
