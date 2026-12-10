import { execFile, execFileSync, spawn } from "node:child_process"
import { once } from "node:events"
import { createInterface } from "node:readline"
import { promisify } from "node:util"
import { localSupabase } from "./local-supabase"

const exec = promisify(execFile)

export function localAdminSql() {
  const { stackId } = localSupabase()
  if (!stackId || !/^[a-f0-9]{64}$/.test(stackId)) {
    throw new Error("Administrative tests require a local Supabase Docker stack")
  }
  const container = execFileSync("docker", [
    "ps", "--filter", `label=com.supabase.stack=${stackId}`,
    "--filter", "label=com.supabase.service=database", "--format", "{{.ID}}",
  ], { encoding: "utf8" }).trim()
  if (!/^[a-f0-9]{12,64}$/.test(container)) throw new Error("Expected one local database container")
  const cli = [
    "exec", "-i", container, "psql", "-XqAt", "-U", "postgres", "-d", "postgres",
    "-v", "ON_ERROR_STOP=1",
  ]
  const run = async (sql: string) =>
    (await exec("docker", [...cli, "-c", sql], { timeout: 15_000 })).stdout.trim()

  async function race<T>(first: string, waitingRpc: string, send: () => Promise<T>): Promise<T> {
    if (!/^(?:admin_[a-z_]+|change_clinic_staff|reject_clinic_access_request)$/.test(waitingRpc)) {
      throw new Error("Expected an administrative RPC")
    }
    const holder = spawn("docker", cli, { stdio: ["pipe", "pipe", "pipe"] })
    const exited = once(holder, "close") as Promise<[number | null]>
    const lines = createInterface({ input: holder.stdout })
    let errorOutput = ""
    holder.stderr.setEncoding("utf8").on("data", (chunk: string) => { errorOutput += chunk })

    const locked = new Promise<number>((resolve, reject) => {
      let backendPid = 0
      lines.on("line", (line) => {
        if (line.startsWith("holder:")) backendPid = Number(line.slice(7))
        if (line === "ready" && backendPid > 0) resolve(backendPid)
      })
      void exited.then(() => reject(new Error(errorOutput || "Lock holder closed early")), reject)
    })

    holder.stdin.write(`
      begin;
      set local statement_timeout = '15s';
      set local role service_role;
      set local request.jwt.claims = '{"role":"service_role"}';
      ${first};
      select 'holder:' || pg_backend_pid();
      \\echo ready
    `)

    let contender: Promise<T> | undefined
    try {
      const holderPid = await locked
      contender = send()
      void contender.catch(() => undefined)
      await run(`do $barrier$
        declare deadline timestamptz := clock_timestamp() + interval '12 seconds';
        begin
          loop
            perform pg_stat_clear_snapshot();
            exit when exists (
              select 1 from pg_stat_activity
              where query like '%"public"."${waitingRpc}"%'
                and ${holderPid} = any(pg_blocking_pids(pid))
            );
            if clock_timestamp() >= deadline then
              raise exception 'Expected RPC did not wait on the held transaction';
            end if;
            perform pg_sleep(0.02);
          end loop;
        end $barrier$;`)
      holder.stdin.end("commit;\n\\q\n")
      if ((await exited)[0] !== 0) throw new Error(errorOutput || "Lock holder failed")
      return await contender
    } finally {
      if (!holder.stdin.writableEnded) holder.stdin.end("rollback;\n\\q\n")
      await exited
      await contender?.catch(() => undefined)
    }
  }

  return { run, race }
}

export function uuid(value: string): string {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) {
    throw new Error("Invalid synthetic test UUID")
  }
  return `'${value}'::uuid`
}
