import { rejectAccessRequest } from "../_shared/auth-handlers.ts";

Deno.serve(rejectAccessRequest);
