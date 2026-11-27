export type MeetingStatus =
  | "idle"
  | "created"
  | "processing"
  | "completed"
  | "failed";

export interface Meeting {
  id: string;
  meeting_id: string;
  title?: string;
  status?: string;
  created_at?: string;
  started_at?: string;
  ended_at?: string;
}

export interface TranscriptLine {
  id?: string;
  time: string;
  speaker: string;
  speakerId?: string;
  text: string;
}

export interface ActionItem {
  id: string | number;
  action: string;
  owner: string;
  deadline: string;
  status: "Pending" | "Completed";
}

export interface Decision {
  id: string | number;
  decision: string;
  by: string;
  time: string;
}

export interface MeetingResult {
  meeting_id?: string;
  status?: string;
  transcript?: unknown[];
  actions?: unknown[];
  action_items?: unknown[];
  decisions?: unknown[];
}

export interface WebSocketEvent {
  event: string;
  data?: any;
  message?: string;
}
