# Tasks API

Target release: v0.6.0

Tasks belong to a PostgreSQL project. Both roles can read tasks across projects. Only
`admin` can create, update, or delete them. Missing or invalid authentication returns
`401`. Writes by `viewer` return `403` before validation or resource lookup and leave
stored data unchanged.

| Endpoint                          | Success                                                        |
| --------------------------------- | -------------------------------------------------------------- |
| `POST /projects/:projectId/tasks` | `201` with the created task                                    |
| `GET /projects/:projectId/tasks`  | `200` with that project's tasks in ascending ID order, or `[]` |
| `GET /tasks/:id`                  | `200` with the task                                            |
| `PATCH /tasks/:id`                | `200` with the updated task                                    |
| `DELETE /tasks/:id`               | `204` without a body                                           |

Responses contain `id`, `projectId`, `title`, `description`, `status`, `priority`,
`creatorId`, and `assigneeId`. The server generates the UUID, takes the project from the
URL and takes the creator from the authenticated user. The body cannot set these fields.

Create requires a title of 1–120 characters after trimming. A description can contain up
to 2,000 characters or be `null`. An assignee must be an existing user of either role or
`null`. Both fields default to `null`. Status can be `todo`, `in_progress`, or `done`
and defaults to `todo`. Priority can be `low`, `medium`, or `high` and defaults to
`medium`. Text fields cannot contain NUL characters. Patch requires at least one editable
field, preserves omitted fields, and clears the description or assignee on explicit
`null`. Transitions between supported statuses are unrestricted.

Invalid input or an unknown assignee returns `400`. A missing project on a nested route or
a missing task returns `404`. Deleting a project with tasks returns `409` and preserves the
project and its tasks. Errors use `{ error, message }`.

Acceptance covers admin CRUD, defaults, creator attribution, scoped and ordered lists,
partial updates and clearing nullable fields, validation and missing references, viewer
reads, rejected writes with no data changes, and project deletion protection. Viewer task
editing, pagination, filtering, and configurable sorting are outside this release.
