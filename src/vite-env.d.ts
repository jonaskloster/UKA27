/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase-prosjektet for tilbakemeldinger (docs/tilbakemelding.md). */
  readonly VITE_SUPABASE_URL?: string;
  /** Den publiserbare nøkkelen (sb_publishable_… eller anon). Den er laget for å ligge i nettleseren. */
  readonly VITE_SUPABASE_KEY?: string;
}
