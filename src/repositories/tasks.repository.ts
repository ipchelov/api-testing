import type { Pool } from 'pg'
import type { taskPriorities, taskStatuses } from '../schemas/tasks.schemas'

export type TaskFields = {
  title: string
  description?: string | null
  status?: (typeof taskStatuses)[number]
  priority?: (typeof taskPriorities)[number]
  assigneeId?: string | null
}

export type Task = {
  id: string
  projectId: string
  creatorId: string
} & Required<TaskFields>

const taskColumns = `id, project_id AS "projectId", title, description,
  status, priority, creator_id AS "creatorId", assignee_id AS "assigneeId"`

export function createTasksRepository(pool: Pool) {
  return {
    async create(
      id: string,
      projectId: string,
      creatorId: string,
      fields: TaskFields
    ): Promise<Task> {
      const result = await pool.query<Task>(
        `INSERT INTO public.tasks (id, project_id, creator_id, title, description, status, priority, assignee_id)
         VALUES ($1, $2, $3, $4, $5, COALESCE($6, 'todo'), COALESCE($7, 'medium'), $8)
         RETURNING ${taskColumns}`,
        [
          id,
          projectId,
          creatorId,
          fields.title,
          fields.description ?? null,
          fields.status ?? null,
          fields.priority ?? null,
          fields.assigneeId ?? null,
        ]
      )
      return result.rows[0]
    },

    async listByProjectId(projectId: string): Promise<Task[]> {
      const result = await pool.query<Task>(
        `SELECT ${taskColumns} FROM public.tasks WHERE project_id = $1 ORDER BY id ASC`,
        [projectId]
      )
      return result.rows
    },

    async findById(id: string): Promise<Task | undefined> {
      const result = await pool.query<Task>(
        `SELECT ${taskColumns} FROM public.tasks WHERE id = $1`,
        [id]
      )
      return result.rows[0]
    },

    async update(id: string, fields: Partial<TaskFields>): Promise<Task | undefined> {
      const result = await pool.query<Task>(
        `UPDATE public.tasks
         SET title = COALESCE($2, title),
             description = CASE WHEN $3::boolean THEN $4::text ELSE description END,
             status = COALESCE($5, status),
             priority = COALESCE($6, priority),
             assignee_id = CASE WHEN $7::boolean THEN $8::text ELSE assignee_id END
         WHERE id = $1 RETURNING ${taskColumns}`,
        [
          id,
          fields.title ?? null,
          fields.description !== undefined,
          fields.description ?? null,
          fields.status ?? null,
          fields.priority ?? null,
          fields.assigneeId !== undefined,
          fields.assigneeId ?? null,
        ]
      )
      return result.rows[0]
    },

    async remove(id: string): Promise<boolean> {
      const result = await pool.query('DELETE FROM public.tasks WHERE id = $1', [id])
      return result.rowCount === 1
    },
  }
}

export type TasksRepository = ReturnType<typeof createTasksRepository>
