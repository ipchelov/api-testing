import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { withDatabaseTransaction } from '../../src/db/database'
import type { Task, TaskFields } from '../../src/repositories/tasks.repository'
import { buildTestApp, useTestDatabase } from '../helpers/database'
import { createProject } from '../helpers/projects'

const missingId = '00000000-0000-4000-8000-000000000001'

describe('Tasks API', () => {
  const database = useTestDatabase()
  let app: FastifyInstance
  let adminHeaders: { authorization: string }
  let viewerHeaders: { authorization: string }
  let projectId: string

  beforeEach(async () => {
    app = buildTestApp()
    await app.ready()
    adminHeaders = { authorization: 'Bearer ' + app.jwt.sign({ role: 'admin' }, { sub: 'user_1' }) }
    viewerHeaders = {
      authorization: 'Bearer ' + app.jwt.sign({ role: 'viewer' }, { sub: 'user_2' }),
    }
    const project = await createProject(app, adminHeaders)
    projectId = project.id
  })

  afterEach(async () => {
    if (app) await app.close()
  })

  function taskListUrl(targetProjectId = projectId): string {
    return `/projects/${targetProjectId}/tasks`
  }

  async function createTask(fields: TaskFields = { title: 'Task' }): Promise<Task> {
    const response = await app.inject({
      method: 'POST',
      url: taskListUrl(),
      headers: adminHeaders,
      payload: fields,
    })
    expect(response.statusCode).toBe(201)
    return response.json<Task>()
  }

  it('lets an admin create, read, update, and delete a task', async () => {
    const task = await createTask({ title: `  ${'a'.repeat(120)}  ` })
    expect(task).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      projectId,
      title: 'a'.repeat(120),
      description: null,
      status: 'todo',
      priority: 'medium',
      creatorId: 'user_1',
      assigneeId: null,
    })

    const url = `/tasks/${task.id}`
    const read = await app.inject({ method: 'GET', url, headers: adminHeaders })
    expect(read.statusCode).toBe(200)
    expect(read.json()).toEqual(task)

    const update = await app.inject({
      method: 'PATCH',
      url,
      headers: adminHeaders,
      payload: { title: ' Updated ', status: 'in_progress', priority: 'high' },
    })
    expect(update.statusCode).toBe(200)
    expect(update.json()).toEqual({
      ...task,
      title: 'Updated',
      status: 'in_progress',
      priority: 'high',
    })

    const deleted = await app.inject({ method: 'DELETE', url, headers: adminHeaders })
    expect(deleted.statusCode).toBe(204)
    expect(deleted.body).toBe('')

    const readAfterDelete = await app.inject({ method: 'GET', url, headers: adminHeaders })
    expect(readAfterDelete.statusCode).toBe(404)
  })

  it('accepts explicit status and priority on task creation', async () => {
    const task = await createTask({ title: 'Finished work', status: 'done', priority: 'low' })
    expect(task).toMatchObject({ status: 'done', priority: 'low' })
  })

  it.each([
    { scenario: 'preserves the description when omitted', payload: { title: 'Renamed' } },
    { scenario: 'replaces the description', payload: { description: 'New details' } },
    { scenario: 'clears the description with null', payload: { description: null } },
    { scenario: 'preserves the assignee when omitted', payload: { status: 'done' } },
    { scenario: 'replaces the assignee', payload: { assigneeId: 'user_1' } },
    { scenario: 'clears the assignee with null', payload: { assigneeId: null } },
  ])('PATCH $scenario', async ({ payload }) => {
    const initialFields = { title: 'Task', description: 'Old details', assigneeId: 'user_2' }
    const task = await createTask(initialFields)
    expect(task).toMatchObject(initialFields)
    const url = `/tasks/${task.id}`
    const expectedTask = { ...task, ...payload }

    const update = await app.inject({
      method: 'PATCH',
      url,
      headers: adminHeaders,
      payload,
    })
    expect(update.statusCode).toBe(200)
    expect(update.json()).toEqual(expectedTask)

    const read = await app.inject({ method: 'GET', url, headers: adminHeaders })
    expect(read.statusCode).toBe(200)
    expect(read.json()).toEqual(expectedTask)
  })

  it('returns an empty list for a project without tasks', async () => {
    const response = await app.inject({ method: 'GET', url: taskListUrl(), headers: viewerHeaders })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual([])
  })

  it('lists only the requested project tasks in ID order for a viewer', async () => {
    const otherProject = await createProject(app, adminHeaders, 'Other project')
    const otherProjectTaskId = '00000000-0000-4000-8000-000000000001'
    const lowerTaskId = '00000000-0000-4000-8000-000000000002'
    const higherTaskId = '00000000-0000-4000-8000-000000000003'
    await withDatabaseTransaction(database.pool, 'api_testing_test', async (client) => {
      await client.query(
        `INSERT INTO public.tasks (id, project_id, title, creator_id)
         VALUES ($1, $2, 'Higher ID', 'user_1'),
                ($3, $2, 'Lower ID', 'user_1'),
                ($4, $5, 'Other project task', 'user_1')`,
        [higherTaskId, projectId, lowerTaskId, otherProjectTaskId, otherProject.id]
      )
    })

    const response = await app.inject({ method: 'GET', url: taskListUrl(), headers: viewerHeaders })
    expect(response.statusCode).toBe(200)
    expect(response.json<Task[]>().map((task) => task.id)).toEqual([lowerTaskId, higherTaskId])
  })

  it('lets a viewer read a task by ID', async () => {
    const task = await createTask()
    const response = await app.inject({
      method: 'GET',
      url: `/tasks/${task.id}`,
      headers: viewerHeaders,
    })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual(task)
  })

  it.each(['POST', 'PATCH', 'DELETE'] as const)(
    'returns 403 for viewer %s and preserves tasks',
    async (method) => {
      const task = await createTask({ title: 'Assigned task', assigneeId: 'user_2' })
      const requestByMethod = {
        POST: { url: taskListUrl(), payload: { title: "Viewer's Task" } },
        PATCH: { url: `/tasks/${task.id}`, payload: { title: "Viewer's Task" } },
        DELETE: { url: `/tasks/${task.id}`, payload: undefined },
      }
      const response = await app.inject({
        method,
        headers: viewerHeaders,
        ...requestByMethod[method],
      })
      expect(response.statusCode).toBe(403)

      const list = await app.inject({ method: 'GET', url: taskListUrl(), headers: adminHeaders })
      expect(list.statusCode).toBe(200)
      expect(list.json()).toEqual([task])
    }
  )

  it('returns 403 for an invalid viewer PATCH before request validation', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: '/tasks/not-a-uuid',
      headers: viewerHeaders,
      payload: {},
    })
    expect(response.statusCode).toBe(403)
  })

  it('returns 401 when listing tasks without a token', async () => {
    const response = await app.inject({ method: 'GET', url: taskListUrl() })
    expect(response.statusCode).toBe(401)
  })

  it('returns 401 when creating a task with an invalid token', async () => {
    const response = await app.inject({
      method: 'POST',
      url: taskListUrl(),
      headers: { authorization: 'Bearer invalid-token' },
      payload: { title: 'Task' },
    })
    expect(response.statusCode).toBe(401)
  })

  it.each([
    { reason: 'blank title', payload: { title: '  ' } },
    { reason: 'title longer than 120 characters', payload: { title: 'a'.repeat(121) } },
    {
      reason: 'description longer than 2,000 characters',
      payload: { title: 'Task', description: 'a'.repeat(2001) },
    },
    { reason: 'NUL in description', payload: { title: 'Task', description: 'Details\0' } },
    { reason: 'invalid status', payload: { title: 'Task', status: 'closed' } },
    { reason: 'invalid priority', payload: { title: 'Task', priority: 'urgent' } },
    { reason: 'client-supplied creator ID', payload: { title: 'Task', creatorId: 'user_2' } },
    { reason: 'unknown assignee', payload: { title: 'Task', assigneeId: 'missing_user' } },
  ])('returns 400 when creating a task with $reason', async ({ payload }) => {
    const response = await app.inject({
      method: 'POST',
      url: taskListUrl(),
      headers: adminHeaders,
      payload,
    })
    expect(response.statusCode).toBe(400)
  })

  it('returns 400 when patching a task with an empty body', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: `/tasks/${missingId}`,
      headers: adminHeaders,
      payload: {},
    })
    expect(response.statusCode).toBe(400)
  })

  it('returns 400 when PATCH tries to move a task to another project', async () => {
    const task = await createTask()
    const otherProject = await createProject(app, adminHeaders, 'Other project')
    const url = `/tasks/${task.id}`

    const response = await app.inject({
      method: 'PATCH',
      url,
      headers: adminHeaders,
      payload: { title: 'Moved task', projectId: otherProject.id },
    })
    expect(response.statusCode).toBe(400)

    const read = await app.inject({ method: 'GET', url, headers: adminHeaders })
    expect(read.statusCode).toBe(200)
    expect(read.json()).toEqual(task)
  })

  it('returns 400 for an unknown assignee in PATCH and preserves the task', async () => {
    const task = await createTask({ title: 'Task', assigneeId: 'user_2' })
    const url = `/tasks/${task.id}`
    const response = await app.inject({
      method: 'PATCH',
      url,
      headers: adminHeaders,
      payload: { assigneeId: 'missing_user' },
    })
    expect(response.statusCode).toBe(400)
    expect(response.json()).toEqual({ error: 'Bad Request', message: 'Assignee not found' })

    const read = await app.inject({ method: 'GET', url, headers: adminHeaders })
    expect(read.statusCode).toBe(200)
    expect(read.json()).toEqual(task)
  })

  it.each([
    { resource: 'task', url: '/tasks/not-a-uuid' },
    { resource: 'project task list', url: '/projects/not-a-uuid/tasks' },
  ])('returns 400 when reading a $resource with an invalid UUID', async ({ url }) => {
    const response = await app.inject({ method: 'GET', url, headers: adminHeaders })
    expect(response.statusCode).toBe(400)
  })

  it.each([
    { method: 'GET', payload: undefined },
    { method: 'POST', payload: { title: 'Task' } },
  ] as const)(
    'returns 404 for $method on the task collection of a missing project',
    async ({ method, payload }) => {
      const missingProjectId = '00000000-0000-4000-8000-000000000001'
      const response = await app.inject({
        method,
        url: taskListUrl(missingProjectId),
        headers: adminHeaders,
        payload,
      })
      expect(response.statusCode).toBe(404)
      expect(response.json()).toEqual({ error: 'Not Found', message: 'Project not found' })
    }
  )

  it.each([
    { method: 'GET', payload: undefined },
    { method: 'PATCH', payload: { title: 'Task' } },
    { method: 'DELETE', payload: undefined },
  ] as const)('returns 404 for $method on a missing task', async ({ method, payload }) => {
    const response = await app.inject({
      method,
      url: `/tasks/${missingId}`,
      headers: adminHeaders,
      payload,
    })
    expect(response.statusCode).toBe(404)
    expect(response.json()).toEqual({ error: 'Not Found', message: 'Task not found' })
  })

  it('returns 409 when deleting a project with tasks and preserves both records', async () => {
    const task = await createTask()
    const url = `/projects/${projectId}`
    const response = await app.inject({ method: 'DELETE', url, headers: adminHeaders })
    expect(response.statusCode).toBe(409)
    expect(response.json()).toEqual({ error: 'Conflict', message: 'Project has tasks' })

    const project = await app.inject({ method: 'GET', url, headers: adminHeaders })
    expect(project.statusCode).toBe(200)
    expect(project.json()).toMatchObject({ id: projectId })
    const list = await app.inject({ method: 'GET', url: taskListUrl(), headers: adminHeaders })
    expect(list.statusCode).toBe(200)
    expect(list.json()).toEqual([task])
  })
})
