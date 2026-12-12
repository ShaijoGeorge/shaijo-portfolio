import { createClient } from 'npm:@supabase/supabase-js@2';
import { createCleanupMediaHandler } from './handler.ts';
Deno.serve(
  createCleanupMediaHandler({
    createClient,
    getEnv: (name) => Deno.env.get(name),
  }),
);
