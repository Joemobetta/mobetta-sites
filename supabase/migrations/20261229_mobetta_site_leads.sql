-- Mobetta Sites — website preview leads
-- Supabase project: Kindred (ref iiefwegbnvqcerkzciin)
--
-- Apply this in the Supabase SQL editor for project iiefwegbnvqcerkzciin, or as
-- a migration. The Cloudflare Pages Function /api/lead writes here with the
-- service role key (SUPABASE_SERVICE_ROLE_KEY). RLS is on and there are no
-- public policies, so the anon and authenticated roles cannot read or write.
-- This file touches only public.mobetta_site_leads.

create table if not exists public.mobetta_site_leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text,
  business text not null,
  city text,
  phone text not null,
  email text not null,
  services text,
  current_site text,
  message text,
  status text not null default 'new'
);

create index if not exists mobetta_site_leads_created_idx
  on public.mobetta_site_leads (created_at desc);
create index if not exists mobetta_site_leads_status_idx
  on public.mobetta_site_leads (status);

alter table public.mobetta_site_leads enable row level security;

revoke all on table public.mobetta_site_leads from public;
revoke all on table public.mobetta_site_leads from anon, authenticated;
grant all on table public.mobetta_site_leads to service_role;

notify pgrst, 'reload schema';
