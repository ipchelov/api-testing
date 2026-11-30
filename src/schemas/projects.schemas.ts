import { textWithoutNul, uuidSchema } from './common.schemas'

const projectProperties = {
  name: { ...textWithoutNul, minLength: 1, maxLength: 120 },
  description: { anyOf: [{ ...textWithoutNul, maxLength: 2000 }, { type: 'null' }] },
} as const

export const createProjectBodySchema = {
  type: 'object',
  required: ['name'],
  additionalProperties: false,
  properties: projectProperties,
} as const

export const updateProjectBodySchema = {
  type: 'object',
  minProperties: 1,
  additionalProperties: false,
  properties: projectProperties,
} as const

export const projectParamsSchema = {
  type: 'object',
  required: ['id'],
  properties: {
    id: uuidSchema,
  },
} as const
