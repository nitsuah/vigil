import { NextRequest, NextResponse, after } from 'next/server';
import { auth } from '@/auth';
import type { AgentTaskRecord } from '@/lib/agent-bridge';
import {
  cancelTask,
  drainQueue,
  enqueueTask,
  getTask,
  listTasks,
  QueueFullError,
  runtimeConfigured,
  type TaskPriority,
} from '@/lib/agent-queue';
import { getNeonClient, ensureSchema } from '@/lib/db';
import logger from '@/lib/log';

export const runtime = 'nodejs';

type TaskRecord = AgentTaskRecord;

interface TaskSubmission {
  type: string;
  payload: TaskRecord;
  priority: TaskPriority;
  meta?: TaskRecord;
}

interface ValidationResult {
  success: boolean;
  data?: TaskSubmission;
  errors?: string[];
}

const VALID_PRIORITIES: readonly TaskPriority[] = ['low', 'normal', 'high'];

const isRecord = (value: unknown): value is TaskRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const parseTask = (value: unknown): ValidationResult => {
  if (!isRecord(value)) {
    return { success: false, errors: ['Request body must be a JSON object'] };
  }

  const errors: string[] = [];
  const { type, payload, priority, meta } = value;

  if (typeof type !== 'string') {
    errors.push('type must be a string');
  }

  if (!isRecord(payload)) {
    errors.push('payload must be an object');
  }

  const priorityValue = priority === undefined ? 'normal' : priority;
  if (typeof priorityValue !== 'string' || !VALID_PRIORITIES.includes(priorityValue as TaskPriority)) {
    errors.push('priority must be one of: low, normal, high');
  }
  const normalizedPriority = (
    VALID_PRIORITIES.includes(priorityValue as TaskPriority) ? priorityValue : 'normal'
  ) as TaskPriority;

  if (meta !== undefined && !isRecord(meta)) {
    errors.push('meta must be an object when provided');
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      type: type as string,
      payload: payload as TaskRecord,
      priority: normalizedPriority,
      ...(meta !== undefined ? { meta: meta as TaskRecord } : {}),
    },
  };
};

/** Reserved: these carry a server-built prompt and need write access to the repo. */
const RESERVED_TYPE = /^journeys-/;

/** The signed-in caller, keyed on the stable GitHub id, never the optional email. */
async function caller() {
  const session = await auth();
  if (!session?.user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  if (!session.userId) {
    return { error: NextResponse.json({ error: 'Unauthorized - sign in again' }, { status: 401 }) };
  }
  return { userId: session.userId, email: session.user.email };
}

const unavailable = (error: unknown) => {
  logger.warn('[agent-tasks] Queue unavailable:', error);
  return NextResponse.json({ success: false, error: 'The task queue is unavailable' }, { status: 503 });
};

/** Sends waiting tasks once the response is out. */
const drainAfterResponse = (userId: string) =>
  after(async () => {
    try {
      await drainQueue(userId);
    } catch (error) {
      logger.warn('[agent-tasks] Failed to drain the queue:', error);
    }
  });

export async function POST(req: NextRequest) {
  const who = await caller();
  if (who.error) return who.error;

  const result = parseTask(await req.json().catch(() => null));
  if (!result.success) {
    return NextResponse.json({ error: 'Invalid task format', details: result.errors }, { status: 400 });
  }
  if (RESERVED_TYPE.test(result.data!.type)) {
    return NextResponse.json(
      { error: 'Start journeys runs from /api/repos/[name]/journeys/agent' },
      { status: 400 }
    );
  }

  try {
    const task = await enqueueTask({ ...result.data!, userId: who.userId, email: who.email });
    drainAfterResponse(who.userId);
    return NextResponse.json(
      { task, status: 'accepted', queuedAt: task.createdAt, runtimeConfigured: runtimeConfigured() },
      { status: 202 }
    );
  } catch (error) {
    if (error instanceof QueueFullError) return NextResponse.json({ error: error.message }, { status: 429 });
    return unavailable(error);
  }
}

export async function GET(req: NextRequest) {
  const who = await caller();
  if (who.error) return who.error;
  const params = req.nextUrl.searchParams;

  // Session receipts: what left the queue.
  if (params.get('receipts') === 'true') {
    try {
      const db = getNeonClient();
      await ensureSchema(db);
      // Receipts written before ownership was keyed on the stable id have no
      // submitted_by_id. Claim the caller's own legacy rows (matching email,
      // never overwriting an existing id) so they stay visible to them.
      if (who.email) {
        await db`
          UPDATE agent_task_receipts SET submitted_by_id = ${who.userId}
          WHERE submitted_by_id IS NULL AND submitted_by_email = ${who.email}
        `;
      }
      const rows = await db`
        SELECT task_id, type, priority, status, result, error, motor_pool_session_id,
               submitted_by_email, created_at, queued_at, started_at, completed_at
        FROM agent_task_receipts
        WHERE submitted_by_id = ${who.userId}
        ORDER BY created_at DESC
        LIMIT 100
      `;
      return NextResponse.json({ success: true, receipts: rows }, { status: 200 });
    } catch (error) {
      logger.warn('[agent-tasks] Failed to read receipts:', error);
      return NextResponse.json({ success: false, error: 'Failed to read receipts' }, { status: 500 });
    }
  }

  try {
    const taskId = params.get('id');
    if (taskId) {
      const task = await getTask(who.userId, taskId);
      if (!task) return NextResponse.json({ error: 'Task not found' }, { status: 404 });
      return NextResponse.json({ success: true, task }, { status: 200 });
    }

    const tasks = await listTasks(who.userId, params.get('repo'));
    // Looking at the queue retries what is waiting.
    if (tasks.some((t) => t.status === 'queued' || t.status === 'in_progress')) drainAfterResponse(who.userId);

    const summary = tasks.reduce(
      (acc, task) => {
        acc.total += 1;
        acc.byStatus[task.status] = (acc.byStatus[task.status] || 0) + 1;
        return acc;
      },
      { total: 0, byStatus: {} as Record<string, number> }
    );
    return NextResponse.json(
      { success: true, tasks, summary, runtimeConfigured: runtimeConfigured() },
      { status: 200 }
    );
  } catch (error) {
    return unavailable(error);
  }
}

/** Cancel a task that is still waiting. */
export async function DELETE(req: NextRequest) {
  const who = await caller();
  if (who.error) return who.error;
  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });
  try {
    if (!(await cancelTask(who.userId, id))) {
      return NextResponse.json({ error: 'No waiting task with that id' }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return unavailable(error);
  }
}
