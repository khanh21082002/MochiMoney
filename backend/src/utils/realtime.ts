import { Response } from 'express';
import { NotificationType, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

const userStreams = new Map<string, Set<Response>>();

export function registerSseClient(userId: string, res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let set = userStreams.get(userId);
  if (!set) {
    set = new Set();
    userStreams.set(userId, set);
  }
  set.add(res);

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, ts: Date.now() })}\n\n`);

  const heartbeat = setInterval(() => {
    try {
      res.write(`: ping ${Date.now()}\n\n`);
    } catch {
      cleanup();
    }
  }, 25_000);

  const cleanup = () => {
    clearInterval(heartbeat);
    const current = userStreams.get(userId);
    if (current) {
      current.delete(res);
      if (current.size === 0) {
        userStreams.delete(userId);
      }
    }
  };

  res.on('close', cleanup);
  res.on('error', cleanup);
}

export function pushRealtimeEvent(userId: string, eventName: string, payload: unknown): void {
  const clients = userStreams.get(userId);
  if (!clients || clients.size === 0) return;

  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of Array.from(clients)) {
    try {
      res.write(frame);
    } catch {
      clients.delete(res);
    }
  }
}

export function pushRealtimeEventToMany(
  userIds: Array<string | null | undefined>,
  eventName: string,
  payload: unknown
): void {
  const unique = new Set(userIds.filter((id): id is string => Boolean(id)));
  for (const uid of unique) {
    pushRealtimeEvent(uid, eventName, payload);
  }
}

export interface CreateNotificationInput {
  userId: string;
  type?: NotificationType;
  title: string;
  message: string;
  metadata?: Prisma.InputJsonValue;
}

export async function createAndPushNotification(input: CreateNotificationInput) {
  const created = await prisma.notification.create({
    data: {
      userId: input.userId,
      type: input.type || 'SYSTEM',
      title: input.title,
      message: input.message,
      ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
    },
  });

  pushRealtimeEvent(input.userId, 'notification', created);
  return created;
}

export async function createAndPushNotifications(inputs: CreateNotificationInput[]) {
  if (inputs.length === 0) return [];
  const results = [];
  for (const item of inputs) {
    results.push(await createAndPushNotification(item));
  }
  return results;
}
