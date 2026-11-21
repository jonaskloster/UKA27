# Tilbakemeldinger («Meld feil eller idé»)

Knappen nede i høyre hjørne (`src/ui/feedback.ts`) tar et skjermbilde av det personen ser, lar dem tegne
på det og skrive hva det gjelder. Med hver tilbakemelding følger:

- **bilde**: skjermbildet med tegningen (JPG, høyst 1600 px bredt)
- **lenke**: «hopp hit», åpner siden i samme modus, sted, dag/kveld, valgt lokale og kameravinkel
  (`?til=…&kam=…`, se slutten av `src/main.ts`)
- **tilstand**: det samme pluss litt til (snitt, konsert, gåmodus, Mimrestund osv.) som JSON
- **teknisk**: nettleser, skjermstørrelse, språk og de siste feilmeldingene i konsollen

## Hvor det lagres

| Når | Hvor |
|---|---|
| `VITE_SUPABASE_URL` og `VITE_SUPABASE_KEY` er satt | Supabase (dev og publisert bygg) |
| Ikke satt, dev-serveren | `tilbakemeldinger/` i prosjektmappa (JSON + JPG, ikke i git) |
| Ikke satt, publisert bygg | Knappen vises ikke |

## Sette opp Supabase (én gang, ca. 5 min)

1. Lag en gratis konto og et nytt prosjekt på <https://supabase.com> (region: Stockholm/eu-north-1).
2. Åpne **SQL Editor**, lim inn og kjør:

   ```sql
   create table public.tilbakemeldinger (
     id uuid primary key,
     opprettet timestamptz not null default now(),
     type text not null check (type in ('feil', 'ide')),
     tekst text not null check (char_length(tekst) <= 4000),
     navn text check (char_length(navn) <= 120),
     lenke text check (char_length(lenke) <= 2000),
     bilde text,
     tilstand jsonb,
     teknisk jsonb,
     status text not null default 'ny' check (status in ('ny', 'ser på', 'fikset', 'avvist'))
   );

   -- Besøkende kan bare legge inn nye rader, ikke lese, endre eller slette.
   alter table public.tilbakemeldinger enable row level security;
   grant insert on public.tilbakemeldinger to anon;
   create policy "alle kan sende" on public.tilbakemeldinger
     for insert to anon with check (status = 'ny');

   -- Privat bøtte for skjermbildene (høyst 3 MB, bare JPG). Besøkende kan laste opp, ikke se.
   insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
   values ('tilbakemeldinger', 'tilbakemeldinger', false, 3145728, array['image/jpeg']);
   create policy "alle kan laste opp skjermbilder" on storage.objects
     for insert to anon with check (bucket_id = 'tilbakemeldinger');
   ```

3. Under **Project Settings → API Keys**: kopier prosjekt-URL-en og den **publishable**-nøkkelen
   (`sb_publishable_…`, eller den gamle `anon`-nøkkelen). Aldri `secret`/`service_role`.
4. Lag `.env.local` i prosjektmappa (ligger i `.gitignore`):

   ```
   VITE_SUPABASE_URL=https://<prosjekt>.supabase.co
   VITE_SUPABASE_KEY=sb_publishable_...
   ```

   Start dev-serveren på nytt. Ved publisering settes de samme to variablene i byggemiljøet
   (Netlify/GitHub Actions).

Den publiserbare nøkkelen er laget for å ligge åpent i nettleseren; det er reglene over som bestemmer
hva den får lov til, og den kan bare legge inn tilbakemeldinger.

## Lese tilbakemeldingene

- **Table Editor → tilbakemeldinger**: én rad per tilbakemelding. Sorter på `opprettet`, sett `status`
  når du har sett på eller fikset noe. `lenke` åpner siden der personen var.
- **Storage → tilbakemeldinger**: skjermbildene, i én mappe per dag. Filnavnet er radens `id`
  (stien står i `bilde`).
