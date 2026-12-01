/**
 * EduAI v3.0 — Resumable WebSocket Client Utility.
 * Manages WebSocket connection, turn_epoch fencing, and RESUME state recovery.
 */

import { getApiBaseUrl } from "@/lib/api";

export interface WSMessage {
  type: string;
  turn_epoch: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: any;
}

export type WSCallback = (msg: WSMessage) => void;

export class EduWebSocketClient {
  private ws: WebSocket | null = null;
  private url: string;
  private studentId: string;
  private sessionId: string;
  private lastAckedSeq: number = 0;
  private onMessageCallback: WSCallback;
  private reconnectAttempts: number = 0;
  private maxReconnectAttempts: number = 3;
  private manuallyClosed: boolean = false;
  private reconnectTimer: number | null = null;

  constructor(sessionId: string, studentId: string, onMessage: WSCallback) {
    this.sessionId = sessionId;
    this.studentId = studentId;
    this.onMessageCallback = onMessage;

    const apiBase = getApiBaseUrl();
    const wsBase = apiBase.replace(/^https:/, "wss:").replace(/^http:/, "ws:");
    this.url = `${wsBase}/api/v1/ws/session/${encodeURIComponent(sessionId)}?student_id=${encodeURIComponent(studentId)}`;
  }

  public connect(): void {
    this.manuallyClosed = false;
    try {
      this.ws = new WebSocket(this.url);

      this.ws.onopen = () => {
        this.reconnectAttempts = 0;
        this.send("resume", { last_acked_seq: this.lastAckedSeq });
      };

      this.ws.onmessage = (event) => {
        try {
          const msg: WSMessage = JSON.parse(event.data);
          if (msg.payload && typeof msg.payload.seq === "number") {
            this.lastAckedSeq = Math.max(this.lastAckedSeq, msg.payload.seq);
          }
          this.onMessageCallback(msg);
        } catch {
          // Ignore malformed frame
        }
      };

      this.ws.onclose = () => {
        if (!this.manuallyClosed) {
          this.handleReconnect();
        }
      };

      this.ws.onerror = () => {
        // Handled cleanly via onclose fallback
      };
    } catch {
      this.handleReconnect();
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public send(actionOrType: string, payload: Record<string, any> = {}): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ action: actionOrType.toLowerCase(), ...payload }));
    }
  }

  public disconnect(): void {
    this.manuallyClosed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  private handleReconnect(): void {
    if (this.manuallyClosed) return;
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 8000);
      this.reconnectTimer = window.setTimeout(() => this.connect(), delay);
    }
  }
}
