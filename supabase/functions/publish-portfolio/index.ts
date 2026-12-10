import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  createPublishPortfolioHandler,
  type SupabaseClientLike,
} from './handler.ts';

const handler = createPublishPortfolioHandler({
  createSupabaseClient: (url, key, options) =>
    createClient(url, key, options) as unknown as SupabaseClientLike,
  getEnv: (name) => Deno.env.get(name),
});

Deno.serve(handler);
