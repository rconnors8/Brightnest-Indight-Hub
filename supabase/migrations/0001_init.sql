-- Golf Beer League Tracker - initial schema, RLS policies, and RPCs

create extension if not exists "pgcrypto";

-- ============================================================
-- Tables
-- ============================================================

create table matches (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  match_code text unique not null,        -- short shareable code, e.g. 6 uppercase chars
  course_name text,
  owner_user_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table teams (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references matches(id) on delete cascade,
  team_name text not null,
  members_label text,                     -- optional free text, e.g. "Mike & Dave"
  owner_user_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table hole_scores (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams(id) on delete cascade,
  hole_number int not null check (hole_number between 1 and 18),
  strokes int not null check (strokes between 1 and 10),
  par int check (par between 3 and 5),
  submitted_at timestamptz not null default now(),
  unique (team_id, hole_number)   -- makes scores immutable: resubmitting a hole is rejected outright
);

create table beer_logs (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams(id) on delete cascade,
  logged_at timestamptz not null default now()
);

create index teams_match_id_idx on teams(match_id);
create index hole_scores_team_id_idx on hole_scores(team_id);
create index beer_logs_team_id_idx on beer_logs(team_id);
create index matches_match_code_idx on matches(match_code);

-- ============================================================
-- Row Level Security
-- ============================================================

alter table matches enable row level security;
alter table teams enable row level security;
alter table hole_scores enable row level security;
alter table beer_logs enable row level security;

-- matches: public read, authenticated insert as owner, no update/delete
create policy "matches_select_all" on matches
  for select using (true);

create policy "matches_insert_own" on matches
  for insert to authenticated
  with check (owner_user_id = auth.uid());

-- teams: public read, no direct insert (must go through join_team RPC), no update/delete
create policy "teams_select_all" on teams
  for select using (true);

-- hole_scores: public read, insert only by the owning team's rep, no update/delete
create policy "hole_scores_select_all" on hole_scores
  for select using (true);

create policy "hole_scores_insert_own_team" on hole_scores
  for insert to authenticated
  with check (
    exists (
      select 1 from teams
      where teams.id = hole_scores.team_id
        and teams.owner_user_id = auth.uid()
    )
  );

-- beer_logs: public read, no direct insert (must go through log_beer RPC), no update/delete
create policy "beer_logs_select_all" on beer_logs
  for select using (true);

-- ============================================================
-- RPCs (security definer, atomic cap enforcement)
-- ============================================================

-- Joins a team, enforcing the 8-team cap. If this Google account already
-- owns a team in this match, returns that team instead of creating a duplicate.
create or replace function join_team(p_match_id uuid, p_team_name text, p_members_label text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
  v_team_id uuid;
begin
  if auth.uid() is null then
    raise exception 'must be signed in';
  end if;

  select id into v_team_id from teams where match_id = p_match_id and owner_user_id = auth.uid();
  if v_team_id is not null then
    return v_team_id;
  end if;

  select count(*) into v_count from teams where match_id = p_match_id;
  if v_count >= 8 then
    raise exception 'match is full';
  end if;

  insert into teams (match_id, team_name, members_label, owner_user_id)
  values (p_match_id, p_team_name, p_members_label, auth.uid())
  returning id into v_team_id;

  return v_team_id;
end;
$$;

-- Logs a beer, enforcing the 30-beer cap atomically.
create or replace function log_beer(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
  v_owner uuid;
begin
  if auth.uid() is null then
    raise exception 'must be signed in';
  end if;

  select owner_user_id into v_owner from teams where id = p_team_id;
  if v_owner is distinct from auth.uid() then
    raise exception 'not your team';
  end if;

  select count(*) into v_count from beer_logs where team_id = p_team_id;
  if v_count >= 30 then
    raise exception 'beer cap reached';
  end if;

  insert into beer_logs (team_id) values (p_team_id);
end;
$$;

grant execute on function join_team(uuid, text, text) to authenticated;
grant execute on function log_beer(uuid) to authenticated;
