-- The crawler queue retains raw submissions. This table holds reviewed editorial occurrences.
create table public.discovery_occurrences (
  id uuid primary key default gen_random_uuid(),
  series_slug text not null check (series_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(trim(title)) > 0),
  category text not null check (category in (
    'Market', 'Food truck pop-up', 'Concert', 'Packers game', 'Tailgate',
    'Bar crawl', 'Wine walk', 'Food & drink', 'Community'
  )),
  event_date date not null,
  start_time time not null,
  end_time time check (end_time is null or end_time > start_time),
  venue text not null check (length(trim(venue)) > 0),
  address text not null check (length(trim(address)) > 0),
  city text not null check (length(trim(city)) > 0),
  latitude double precision,
  longitude double precision,
  organizer text not null check (length(trim(organizer)) > 0),
  source_url text not null check (source_url ~* '^https://[^[:space:]]+$'),
  checked_on date not null,
  status text not null default 'draft' check (status in ('draft', 'published', 'cancelled')),
  published_at timestamptz,
  check (
    (latitude is null and longitude is null)
    or (latitude is not null and longitude is not null and latitude between -90 and 90 and longitude between -180 and 180)
  ),
  check (status = 'draft' or (published_at is not null and latitude is not null and longitude is not null))
);

-- Start time distinguishes independently ticketed sessions at the same venue on the same day.
create unique index discovery_occurrences_dedupe on public.discovery_occurrences (
  regexp_replace(lower(title), '[^[:alnum:]]+', '', 'g'),
  event_date, start_time,
  regexp_replace(lower(venue), '[^[:alnum:]]+', '', 'g'),
  regexp_replace(lower(city), '[^[:alnum:]]+', '', 'g')
);
create index discovery_occurrences_date on public.discovery_occurrences (event_date, start_time)
  where status = 'published';
create index discovery_occurrences_series on public.discovery_occurrences (series_slug, event_date);

alter table public.discovery_occurrences enable row level security;
revoke all on public.discovery_occurrences from anon, authenticated;
grant select on public.discovery_occurrences to anon, authenticated;
grant insert on public.discovery_occurrences to authenticated;
grant update (
  series_slug, title, category, event_date, start_time, end_time, venue, address, city,
  latitude, longitude, organizer, source_url, checked_on, status, published_at
) on public.discovery_occurrences to authenticated;
grant all on public.discovery_occurrences to service_role;

create policy "Read public discovery occurrences"
  on public.discovery_occurrences for select to anon, authenticated
  using (status in ('published', 'cancelled'));
create policy "Admins read discovery drafts"
  on public.discovery_occurrences for select to authenticated
  using (public.is_admin(auth.uid()));
create policy "Admins stage discovery drafts"
  on public.discovery_occurrences for insert to authenticated
  with check (public.is_admin(auth.uid()) and status = 'draft' and published_at is null);
create policy "Admins manage discovery publication"
  on public.discovery_occurrences for update to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));
