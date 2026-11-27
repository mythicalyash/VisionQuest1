'use client';

import type {
  AgentCard,
  AgentMessageEvent,
  AgentStatusEvent,
  HandoffEvent,
  LibraryNote,
  LibraryNoteReadEvent,
  TaskEvent,
} from '@vision-house/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  fetchAgents,
  fetchLibraryNotes,
  fetchTaskRecord,
  getServerUrl,
  submitTaskPrompt,
} from '@/lib/agentsApi';
import { useAgentStore } from '@/store/agentStore';

interface ServerToClientEvents {
  'agents:snapshot': (agents: AgentCard[]) => void;
  'agent:status': (event: AgentStatusEvent) => void;
  'agent:message': (event: AgentMessageEvent) => void;
  'task:event': (event: TaskEvent) => void;
  'task:handoff': (event: HandoffEvent) => void;
  'library:note_added': (note: LibraryNote) => void;
  'library:note_read': (event: LibraryNoteReadEvent) => void;
}

interface ClientToServerEvents {
  'agents:request': () => void;
}

const HYDRATE_ON_STATUSES = new Set([
  'assigned',
  'done',
  'needs_review',
  'failed',
]);

const TERMINAL_TASK_STATUSES = new Set(['done', 'needs_review', 'failed']);

/** Connect via Socket.io, expose prompt submission & reconnect controls, and sync live backend events. */
export function useAgentEvents() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestedPromptsRef = useRef<Set<string>>(new Set());
  const socketRef =
    useRef<Socket<ServerToClientEvents, ClientToServerEvents> | null>(null);
  const mountedRef = useRef(true);

  const hydrateAgents = useAgentStore((s) => s.hydrateAgents);
  const hydrateLibraryNotes = useAgentStore((s) => s.hydrateLibraryNotes);
  const applyTaskEvent = useAgentStore((s) => s.applyTaskEvent);
  const applyAgentStatus = useAgentStore((s) => s.applyAgentStatus);
  const applyAgentMessage = useAgentStore((s) => s.applyAgentMessage);
  const applyHandoffEvent = useAgentStore((s) => s.applyHandoffEvent);
  const applyLibraryNoteAdded = useAgentStore((s) => s.applyLibraryNoteAdded);
  const applyLibraryNoteRead = useAgentStore((s) => s.applyLibraryNoteRead);
  const setTaskPrompt = useAgentStore((s) => s.setTaskPrompt);
  const hydrateTaskRecord = useAgentStore((s) => s.hydrateTaskRecord);
  const beginTaskSubmission = useAgentStore((s) => s.beginTaskSubmission);
  const completeTaskSubmission = useAgentStore((s) => s.completeTaskSubmission);
  const failTaskSubmission = useAgentStore((s) => s.failTaskSubmission);
  const setSocketStatus = useAgentStore((s) => s.setSocketStatus);

  const fetchAndHydrateTask = useCallback(
    (taskId: string, signal?: AbortSignal) => {
      void fetchTaskRecord(taskId, signal)
        .then((record) => {
          if (record && mountedRef.current) {
            hydrateTaskRecord(record);
          }
        })
        .catch(() => {
          // Transient fetch errors leave existing Socket.io state intact.
        });
    },
    [hydrateTaskRecord],
  );

  const refreshAgentCards = useCallback(
    (signal?: AbortSignal) => {
      void fetchAgents(signal)
        .then((cards) => {
          if (mountedRef.current) {
            hydrateAgents(cards);
          }
        })
        .catch(() => {
          // Transient fetch errors leave existing agent card state intact.
        });
    },
    [hydrateAgents],
  );

  const ensureTaskPrompt = useCallback(
    (taskId: string | undefined, signal?: AbortSignal) => {
      if (!taskId || requestedPromptsRef.current.has(taskId)) {
        return;
      }
      requestedPromptsRef.current.add(taskId);

      void fetchTaskRecord(taskId, signal)
        .then((record) => {
          if (record && mountedRef.current) {
            setTaskPrompt(record.taskId, record.prompt);
          }
        })
        .catch(() => {
          requestedPromptsRef.current.delete(taskId);
        });
    },
    [setTaskPrompt],
  );

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const [cards, notes] = await Promise.all([
          fetchAgents(signal),
          fetchLibraryNotes(signal).catch(() => []),
        ]);
        if (!mountedRef.current) {
          return;
        }
        hydrateAgents(cards);
        hydrateLibraryNotes(notes);
        for (const card of cards) {
          ensureTaskPrompt(card.currentTaskId, signal);
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (mountedRef.current) {
          setError(
            err instanceof Error ? err.message : 'Unable to reach backend',
          );
        }
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    },
    [ensureTaskPrompt, hydrateAgents, hydrateLibraryNotes],
  );

  const reconnect = useCallback(() => {
    setSocketStatus('connecting');
    void refresh();
    socketRef.current?.connect();
  }, [refresh, setSocketStatus]);

  const submitPrompt = useCallback(
    async (rawPrompt: string): Promise<boolean> => {
      const trimmed = rawPrompt.trim();
      if (!trimmed) {
        failTaskSubmission('Please enter a prompt before submitting.');
        return false;
      }

      beginTaskSubmission(trimmed);
      try {
        const submitted = await submitTaskPrompt(trimmed);
        if (!mountedRef.current) {
          return false;
        }
        completeTaskSubmission(submitted.taskId, trimmed, submitted.status);
        fetchAndHydrateTask(submitted.taskId);
        return true;
      } catch (err: unknown) {
        if (mountedRef.current) {
          failTaskSubmission(
            err instanceof Error ? err.message : 'Failed to submit task',
          );
        }
        return false;
      }
    },
    [
      beginTaskSubmission,
      completeTaskSubmission,
      failTaskSubmission,
      fetchAndHydrateTask,
    ],
  );

  useEffect(() => {
    mountedRef.current = true;
    const controller = new AbortController();
    setSocketStatus('connecting');
    void refresh(controller.signal);

    const serverUrl = getServerUrl();
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(
      serverUrl,
      {
        transports: ['websocket', 'polling'],
      },
    );
    socketRef.current = socket;

    socket.on('connect', () => {
      setSocketStatus('connected');
    });

    socket.io.on('reconnect_attempt', () => {
      setSocketStatus('connecting');
    });

    socket.on('disconnect', (reason) => {
      setSocketStatus(
        'disconnected',
        reason === 'io client disconnect' ? undefined : reason,
      );
    });

    socket.on('connect_error', (err) => {
      setSocketStatus('disconnected', err.message);
    });

    socket.on('agents:snapshot', (cards) => {
      hydrateAgents(cards);
      for (const card of cards) {
        ensureTaskPrompt(card.currentTaskId, controller.signal);
      }
    });

    socket.on('task:event', (event) => {
      applyTaskEvent(event);
      ensureTaskPrompt(event.taskId, controller.signal);
      if (HYDRATE_ON_STATUSES.has(event.status)) {
        fetchAndHydrateTask(event.taskId, controller.signal);
      }
      if (TERMINAL_TASK_STATUSES.has(event.status)) {
        refreshAgentCards(controller.signal);
      }
    });

    socket.on('agent:status', (event) => {
      applyAgentStatus(event);
      ensureTaskPrompt(event.currentTaskId, controller.signal);
    });

    socket.on('agent:message', (event) => {
      applyAgentMessage(event);
    });

    socket.on('task:handoff', (event) => {
      applyHandoffEvent(event);
    });

    socket.on('library:note_added', (note) => {
      applyLibraryNoteAdded(note);
    });

    socket.on('library:note_read', (event) => {
      applyLibraryNoteRead(event);
    });

    return () => {
      mountedRef.current = false;
      controller.abort();
      socketRef.current = null;
      setSocketStatus('disconnected');
      socket.disconnect();
    };
  }, [
    applyAgentMessage,
    applyAgentStatus,
    applyHandoffEvent,
    applyLibraryNoteAdded,
    applyLibraryNoteRead,
    applyTaskEvent,
    ensureTaskPrompt,
    fetchAndHydrateTask,
    hydrateAgents,
    refresh,
    refreshAgentCards,
    setSocketStatus,
  ]);

  return { loading, error, refresh, reconnect, submitPrompt };
}
