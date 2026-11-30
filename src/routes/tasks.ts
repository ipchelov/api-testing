import { randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { authenticateRequest, unauthorizedResponse } from '../auth/authenticate'
import { isForeignKeyViolation } from '../db/database'
import type { ProjectsRepository } from '../repositories/projects.repository'
import type { TaskFields, TasksRepository } from '../repositories/tasks.repository'
import type { UsersRepository } from '../repositories/users.repository'
import {
  createTaskBodySchema,
  taskParamsSchema,
  taskProjectParamsSchema,
  updateTaskBodySchema,
} from '../schemas/tasks.schemas'

type TaskParams = { id: string }
type TaskProjectParams = { projectId: string }

const projectNotFound = { error: 'Not Found', message: 'Project not found' }
const taskNotFound = { error: 'Not Found', message: 'Task not found' }
const assigneeNotFound = { error: 'Bad Request', message: 'Assignee not found' }
const taskCreatorId = Symbol('taskCreatorId')

async function trimTaskTitle(request: FastifyRequest) {
  const body = request.body
  if (body && typeof body === 'object' && 'title' in body && typeof body.title === 'string') {
    body.title = body.title.trim()
  }
}

export function registerTasksRoutes(
  app: FastifyInstance,
  tasksRepository: TasksRepository,
  projectsRepository: ProjectsRepository,
  usersRepository: UsersRepository
) {
  app.register(async (tasks) => {
    tasks.decorateRequest(taskCreatorId)
    tasks.addHook('onRequest', async (request, reply) => {
      const authResult = await authenticateRequest(
        app,
        request.headers.authorization,
        usersRepository
      )
      if (authResult === null) {
        return reply.code(401).send(unauthorizedResponse)
      }

      const isRead = request.method === 'GET' || request.method === 'HEAD'
      if (!isRead && authResult.tokenRole !== 'admin') {
        return reply.code(403).send({ error: 'Forbidden', message: 'Insufficient permissions' })
      }

      request.setDecorator(taskCreatorId, authResult.user.id)
    })

    tasks.post<{ Params: TaskProjectParams; Body: TaskFields }>(
      '/projects/:projectId/tasks',
      {
        schema: { params: taskProjectParamsSchema, body: createTaskBodySchema },
        preValidation: trimTaskTitle,
      },
      async (request, reply) => {
        try {
          const task = await tasksRepository.create(
            randomUUID(),
            request.params.projectId,
            request.getDecorator<string>(taskCreatorId),
            request.body
          )
          return reply.code(201).send(task)
        } catch (error) {
          if (isForeignKeyViolation(error, 'tasks_project_fk')) {
            return reply.code(404).send(projectNotFound)
          }
          if (isForeignKeyViolation(error, 'tasks_assignee_fk')) {
            return reply.code(400).send(assigneeNotFound)
          }
          throw error
        }
      }
    )

    tasks.get<{ Params: TaskProjectParams }>(
      '/projects/:projectId/tasks',
      { schema: { params: taskProjectParamsSchema } },
      async (request, reply) => {
        const { projectId } = request.params
        const projectTasks = await tasksRepository.listByProjectId(projectId)
        if (projectTasks.length === 0 && !(await projectsRepository.findById(projectId))) {
          return reply.code(404).send(projectNotFound)
        }
        return projectTasks
      }
    )

    tasks.get<{ Params: TaskParams }>(
      '/tasks/:id',
      { schema: { params: taskParamsSchema } },
      async (request, reply) => {
        const task = await tasksRepository.findById(request.params.id)
        if (!task) return reply.code(404).send(taskNotFound)
        return task
      }
    )

    tasks.patch<{ Params: TaskParams; Body: Partial<TaskFields> }>(
      '/tasks/:id',
      {
        schema: { params: taskParamsSchema, body: updateTaskBodySchema },
        preValidation: trimTaskTitle,
      },
      async (request, reply) => {
        try {
          const task = await tasksRepository.update(request.params.id, request.body)
          if (!task) return reply.code(404).send(taskNotFound)
          return task
        } catch (error) {
          if (isForeignKeyViolation(error, 'tasks_assignee_fk')) {
            return reply.code(400).send(assigneeNotFound)
          }
          throw error
        }
      }
    )

    tasks.delete<{ Params: TaskParams }>(
      '/tasks/:id',
      { schema: { params: taskParamsSchema } },
      async (request, reply) => {
        const removed = await tasksRepository.remove(request.params.id)
        if (!removed) return reply.code(404).send(taskNotFound)
        return reply.code(204).send()
      }
    )
  })
}
