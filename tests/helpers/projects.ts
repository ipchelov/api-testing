import type { FastifyInstance } from 'fastify'
import { expect } from 'vitest'

type Project = { id: string; name: string; description: string | null; creatorId: string }

export async function createProject(
  app: FastifyInstance,
  adminHeaders: { authorization: string },
  name = 'Project'
): Promise<Project> {
  const response = await app.inject({
    method: 'POST',
    url: '/projects',
    headers: adminHeaders,
    payload: { name },
  })
  expect(response.statusCode).toBe(201)
  return response.json<Project>()
}
