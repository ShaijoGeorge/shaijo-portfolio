import { createClient } from 'npm:@supabase/supabase-js@2';
import { createRequestMediaDeletionHandler } from './handler.ts';
Deno.serve(
  createRequestMediaDeletionHandler({
    createClient,
    getEnv: (name) => Deno.env.get(name),
  }),
);
