import { textWithoutNul, uuidSchema } from './common.schemas'

export const taskStatuses = ['todo', 'in_progress', 'done'] as const
export const taskPriorities = ['low', 'medium', 'high'] as const

const taskProperties = {
  title: { ...textWithoutNul, minLength: 1, maxLength: 120 },
  description: { anyOf: [{ ...textWithoutNul, maxLength: 2000 }, { type: 'null' }] },
  status: { type: 'string', enum: taskStatuses },
  priority: { type: 'string', enum: taskPriorities },
  assigneeId: { anyOf: [{ ...textWithoutNul, minLength: 1 }, { type: 'null' }] },
} as const

export const createTaskBodySchema = {
  type: 'object',
  required: ['title'],
  additionalProperties: false,
  properties: taskProperties,
} as const

export const updateTaskBodySchema = {
  type: 'object',
  minProperties: 1,
  additionalProperties: false,
  properties: taskProperties,
} as const

export const taskProjectParamsSchema = {
  type: 'object',
  required: ['projectId'],
  properties: { projectId: uuidSchema },
} as const

export const taskParamsSchema = {
  type: 'object',
  required: ['id'],
  properties: { id: uuidSchema },
} as const
