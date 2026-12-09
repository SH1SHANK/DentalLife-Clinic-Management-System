import { supabase } from "./client.ts"

export async function invokeFunction<T>(
    name: string,
    options?: { method?: "GET" | "POST"; body?: Record<string, unknown> }
  ): Promise<T> {
    if (!supabase) throw new Error("Supabase is not configured.")
    const { data, error } = await supabase.functions.invoke(name, options)
    if (error) throw error
    return data as T
  }
