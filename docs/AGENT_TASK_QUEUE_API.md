# Agent Task Queue API

> 🧭 [vigil](../README.md) · [Features](../FEATURES.md) · [Roadmap](../ROADMAP.md) · [Tasks](../TASKS.md) · [Changelog](../CHANGELOG.md) · [Metrics](../METRICS.md) <!-- nav -->

Defines the contract for authenticated agent task submission, queueing, execution, and task-status retrieval.

## Lifecycle

Tasks are stored in the `agent_tasks` table. Vigil never runs a task itself; it delivers it to the agent runtime named by `MOTOR_POOL_URL`.

| Status        | Meaning                                                                                                           |
| ------------- | ----------------------------------------------------------------------------------------------------------------- |
| `queued`      | Waiting. Stays here while no runtime is configured or reachable.                                                  |
| `in_progress` | Being sent.                                                                                                       |
| `dispatched`  | The runtime accepted it. Vigil does not learn the outcome of the run.                                             |
| `failed`      | The runtime rejected it, or it may or may not have reached the runtime. Not retried, so work is never sent twice. |
| `cancelled`   | Cancelled while still queued.                                                                                     |

A task goes back to the queue only when nothing can have arrived: no runtime configured, DNS failure, connection refused, or a 404, 429 or 503 answer. On Cloudflare Workers a refused connection looks like a dropped one, so it is not retried.

Waiting tasks are sent after a task is submitted and after the queue is read. A user can have 50 waiting at once.

## Endpoint

- **POST /api/agent/tasks**
  - Submit a task. Types starting `journeys-` are reserved (see below).
- **GET /api/agent/tasks?id=<taskId>**
  - Retrieve one task by id.
- **GET /api/agent/tasks** (optional `?repo=owner/name`)
  - Up to 100 of the caller's tasks, waiting ones first then newest, plus status counts.
- **GET /api/agent/tasks?receipts=true**
  - Records of tasks that left the queue.
- **DELETE /api/agent/tasks?id=<taskId>**
  - Cancel a queued task.
- **POST /api/repos/[name]/journeys/agent**
  - Queue a `/journeys` mode: `{ fullName, mode: "review" | "adopt" | "fix", issue?, feature? }`. Needs write access. `fix` needs `issue`; `adopt` with `feature` adds one journey. The server writes the prompt.

### Request Body

```
{
  "type": "string",           // Task type identifier (required)
  "payload": { ... },           // Task-specific payload (required, object)
  "priority": "normal",        // Priority: low | normal | high (optional, default: normal)
  "meta": { ... }               // Optional metadata (object)
}
```

### Responses

- **202 Accepted** (POST): `{ task, status: 'accepted', queuedAt, runtimeConfigured }`
- **200 OK**: `{ success: true, task }` or `{ success: true, tasks, summary, runtimeConfigured }`
- **400** invalid task, **401** not signed in, **403** no write access (journeys), **404** not found, **429** queue full, **503** queue unavailable
