CREATE TABLE public.tasks (
  id uuid PRIMARY KEY,
  project_id uuid NOT NULL CONSTRAINT tasks_project_fk REFERENCES public.projects (id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120 AND title = btrim(title)),
  description text CHECK (char_length(description) <= 2000),
  status text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'done')),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  creator_id text NOT NULL REFERENCES public.users (id) ON DELETE RESTRICT,
  assignee_id text CONSTRAINT tasks_assignee_fk REFERENCES public.users (id) ON DELETE RESTRICT
);

CREATE INDEX tasks_project_id_idx ON public.tasks (project_id);
