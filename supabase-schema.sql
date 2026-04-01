create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  full_name text,
  created_at timestamptz not null default timezone('utc', now())
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = excluded.full_name;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default timezone('utc', now()),
  primary key (group_id, user_id)
);

create table if not exists public.group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  email text not null,
  invited_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  invited_at timestamptz not null default timezone('utc', now()),
  accepted_at timestamptz,
  unique (group_id, email)
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  description text not null default '',
  amount_cents integer not null check (amount_cents > 0),
  paid_by_user_id uuid not null references public.profiles(id) on delete restrict,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.expense_participants (
  expense_id uuid not null references public.expenses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  share_cents integer not null check (share_cents >= 0),
  primary key (expense_id, user_id)
);

create table if not exists public.settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  from_user_id uuid not null references public.profiles(id) on delete cascade,
  to_user_id uuid not null references public.profiles(id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  created_by uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  created_at timestamptz not null default timezone('utc', now()),
  check (from_user_id <> to_user_id)
);

create or replace function public.user_is_group_member(target_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members
    where group_id = target_group_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.specific_user_is_group_member(target_group_id uuid, target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members
    where group_id = target_group_id
      and user_id = target_user_id
  );
$$;

create or replace function public.current_user_shares_group_with_user(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members gm_self
    join public.group_members gm_target
      on gm_self.group_id = gm_target.group_id
    where gm_self.user_id = auth.uid()
      and gm_target.user_id = target_user_id
  );
$$;

create or replace function public.accept_group_invite(invite_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  invite_row public.group_invites%rowtype;
  current_email text;
begin
  current_email := lower(coalesce(auth.jwt() ->> 'email', ''));

  select *
  into invite_row
  from public.group_invites
  where id = invite_id
    and status = 'pending'
  for update;

  if invite_row.id is null then
    return;
  end if;

  if lower(invite_row.email) <> current_email then
    raise exception 'Invite does not belong to current user';
  end if;

  insert into public.group_members (group_id, user_id, role)
  values (invite_row.group_id, auth.uid(), 'member')
  on conflict (group_id, user_id) do nothing;

  update public.group_invites
  set status = 'accepted',
      accepted_at = timezone('utc', now())
  where id = invite_id;
end;
$$;

create or replace function public.create_group_with_owner(group_name text, owner_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_group_id uuid;
begin
  if auth.uid() <> owner_user_id then
    raise exception 'Owner must match current user';
  end if;

  insert into public.groups (name, created_by)
  values (trim(group_name), owner_user_id)
  returning id into new_group_id;

  insert into public.group_members (group_id, user_id, role)
  values (new_group_id, owner_user_id, 'owner');

  return new_group_id;
end;
$$;

create or replace function public.delete_group_as_owner(target_group_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.group_members
    where group_id = target_group_id
      and user_id = auth.uid()
      and role = 'owner'
  ) then
    raise exception 'Only the group owner can delete this group';
  end if;

  delete from public.groups
  where id = target_group_id;
end;
$$;

create or replace function public.create_expense_with_participants(
  target_group_id uuid,
  expense_title text,
  expense_description text,
  expense_amount_cents integer,
  payer_user_id uuid,
  participant_shares jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_expense_id uuid;
  participant jsonb;
  share_sum integer := 0;
begin
  if not public.user_is_group_member(target_group_id) then
    raise exception 'You are not a member of this group';
  end if;

  if not public.specific_user_is_group_member(target_group_id, payer_user_id) then
    raise exception 'Payer must belong to the group';
  end if;

  if expense_amount_cents <= 0 then
    raise exception 'Amount must be positive';
  end if;

  if jsonb_array_length(participant_shares) = 0 then
    raise exception 'At least one participant is required';
  end if;

  insert into public.expenses (
    group_id,
    title,
    description,
    amount_cents,
    paid_by_user_id,
    created_by
  )
  values (
    target_group_id,
    trim(expense_title),
    coalesce(expense_description, ''),
    expense_amount_cents,
    payer_user_id,
    auth.uid()
  )
  returning id into new_expense_id;

  for participant in select * from jsonb_array_elements(participant_shares)
  loop
    if not public.specific_user_is_group_member(
      target_group_id,
      (participant ->> 'user_id')::uuid
    ) then
      raise exception 'Every participant must belong to the group';
    end if;

    insert into public.expense_participants (expense_id, user_id, share_cents)
    values (
      new_expense_id,
      (participant ->> 'user_id')::uuid,
      (participant ->> 'share_cents')::integer
    );

    share_sum := share_sum + (participant ->> 'share_cents')::integer;
  end loop;

  if share_sum <> expense_amount_cents then
    raise exception 'Participant shares must equal the expense total';
  end if;

  return new_expense_id;
exception
  when others then
    delete from public.expenses where id = new_expense_id;
    raise;
end;
$$;

create or replace function public.record_settlement(
  target_group_id uuid,
  settlement_from_user_id uuid,
  settlement_to_user_id uuid,
  settlement_amount_cents integer
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_settlement_id uuid;
begin
  if not public.user_is_group_member(target_group_id) then
    raise exception 'You are not a member of this group';
  end if;

  if not public.specific_user_is_group_member(target_group_id, settlement_from_user_id) then
    raise exception 'Payer must belong to the group';
  end if;

  if not public.specific_user_is_group_member(target_group_id, settlement_to_user_id) then
    raise exception 'Recipient must belong to the group';
  end if;

  if settlement_from_user_id = settlement_to_user_id then
    raise exception 'Settlement users must be different';
  end if;

  if settlement_amount_cents <= 0 then
    raise exception 'Settlement amount must be positive';
  end if;

  insert into public.settlements (
    group_id,
    from_user_id,
    to_user_id,
    amount_cents,
    created_by
  )
  values (
    target_group_id,
    settlement_from_user_id,
    settlement_to_user_id,
    settlement_amount_cents,
    auth.uid()
  )
  returning id into new_settlement_id;

  return new_settlement_id;
end;
$$;

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_invites enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_participants enable row level security;
alter table public.settlements enable row level security;

create policy "users can read own profile"
on public.profiles
for select
using (auth.uid() = id);

create policy "group members can read profiles in their groups"
on public.profiles
for select
using (
  public.current_user_shares_group_with_user(id)
);

create policy "users can update own profile"
on public.profiles
for update
using (auth.uid() = id);

create policy "authenticated users can create groups"
on public.groups
for insert
with check (auth.uid() = created_by);

create policy "members can read their groups"
on public.groups
for select
using (public.user_is_group_member(id));

create policy "owners can delete their groups"
on public.groups
for delete
using (
  exists (
    select 1
    from public.group_members
    where group_id = groups.id
      and user_id = auth.uid()
      and role = 'owner'
  )
);

create policy "members can read memberships"
on public.group_members
for select
using (public.user_is_group_member(group_id));

create policy "owners can add memberships"
on public.group_members
for insert
with check (
  exists (
    select 1
    from public.group_members
    where group_id = group_members.group_id
      and user_id = auth.uid()
      and role = 'owner'
  )
  or user_id = auth.uid()
);

create policy "members can read invites"
on public.group_invites
for select
using (
  public.user_is_group_member(group_id)
  or lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
);

create policy "members can create invites"
on public.group_invites
for insert
with check (
  public.user_is_group_member(group_id)
  and invited_by = auth.uid()
);

create policy "members can read expenses"
on public.expenses
for select
using (public.user_is_group_member(group_id));

create policy "members can create expenses"
on public.expenses
for insert
with check (
  public.user_is_group_member(group_id)
  and public.specific_user_is_group_member(group_id, paid_by_user_id)
);

create policy "members can read expense participants"
on public.expense_participants
for select
using (
  exists (
    select 1
    from public.expenses
    where id = expense_participants.expense_id
      and public.user_is_group_member(group_id)
  )
);

create policy "members can add expense participants"
on public.expense_participants
for insert
with check (
  exists (
    select 1
    from public.expenses
    where id = expense_participants.expense_id
      and public.user_is_group_member(group_id)
  )
);

create policy "members can read settlements"
on public.settlements
for select
using (public.user_is_group_member(group_id));

create policy "members can create settlements"
on public.settlements
for insert
with check (
  public.user_is_group_member(group_id)
  and public.specific_user_is_group_member(group_id, from_user_id)
  and public.specific_user_is_group_member(group_id, to_user_id)
  and created_by = auth.uid()
);

grant execute on function public.accept_group_invite(uuid) to authenticated;
grant execute on function public.user_is_group_member(uuid) to authenticated;
grant execute on function public.specific_user_is_group_member(uuid, uuid) to authenticated;
grant execute on function public.current_user_shares_group_with_user(uuid) to authenticated;
grant execute on function public.create_group_with_owner(text, uuid) to authenticated;
grant execute on function public.delete_group_as_owner(uuid) to authenticated;
grant execute on function public.create_expense_with_participants(uuid, text, text, integer, uuid, jsonb) to authenticated;
grant execute on function public.record_settlement(uuid, uuid, uuid, integer) to authenticated;
