import { createClient } from 'npm:@supabase/supabase-js@2';
import { createPromoteMediaHandler } from './handler.ts';
Deno.serve(createPromoteMediaHandler({ createClient, getEnv: (name) => Deno.env.get(name) }));
