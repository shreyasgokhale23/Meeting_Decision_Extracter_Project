"use client";

import { useCallback, useEffect, useRef } from "react";
import type { WebSocketEvent } from "@/types/meeting";
import { connectMeetingWebSocket } from "@/lib/websocket";

interface Options {
  meetingId?: string;
  onEvent: (event: WebSocketEvent) => void;
  onError?: (error: Event) => void;
}

export function useWebSocket({
  meetingId,
  onEvent,
  onError,
}: Options) {
  const socketRef = useRef<WebSocket | null>(null);
  const onEventRef = useRef(onEvent);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const disconnect = useCallback(() => {
    socketRef.current?.close();
    socketRef.current = null;
  }, []);

  useEffect(() => {
    if (!meetingId) return;

    disconnect();

    const socket = connectMeetingWebSocket(
      meetingId,
      (event) => onEventRef.current(event),
      (error) => onErrorRef.current?.(error),
      () => {
        socketRef.current = null;
      }
    );

    socketRef.current = socket;

    return () => {
      socket.close();
      if (socketRef.current === socket) {
        socketRef.current = null;
      }
    };
  }, [meetingId, disconnect]);

  return {
    disconnect,
    isConnected: socketRef.current?.readyState === WebSocket.OPEN,
  };
}
