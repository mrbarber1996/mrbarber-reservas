// Undeployed handler. Inject server-only RPC and verified delivery adapters.
type Rpc = (name: string, args: Record<string, unknown>) => Promise<unknown>;
type Delivery = (phone: string, code: string) => Promise<void>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function createHandler(rpc: Rpc, origin: string, deliver?: Delivery) {
  return async (req: Request): Promise<Response> => {
    const headers = {"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin","Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"content-type, authorization","Access-Control-Allow-Methods":"POST, OPTIONS"};
    const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), {status, headers});
    if (req.headers.get("origin") !== origin) return reply(403,{error:"Acceso no permitido"});
    if (req.method === "OPTIONS") return new Response(null,{status:204,headers});
    if (req.method !== "POST") return reply(405,{error:"Metodo no permitido"});
    try {
      // Bound bytes before buffering; do not trust Content-Length.
      const reader = req.body?.getReader();
      const decoder = new TextDecoder("utf-8", {fatal:true});
      let raw = "", bytes = 0;
      if (reader) {
        try {
          while (true) {
            const {done,value} = await reader.read();
            if (done) break;
            bytes += value.byteLength;
            if (bytes > 4096) {
              await reader.cancel().catch(() => {});
              return reply(413,{error:"Solicitud demasiado grande"});
            }
            raw += decoder.decode(value,{stream:true});
          }
          raw += decoder.decode();
        } finally {
          reader.releaseLock();
        }
      }
      const b = JSON.parse(raw);
      if (!b || typeof b !== "object" || Array.isArray(b)) return reply(400,{error:"Solicitud invalida"});
      if (b.action === "request_code" || b.action === "verify") {
        if (!deliver) return reply(503,{error:"Acceso aun no habilitado"});
        if (typeof b.phone !== "string" || !/^\+569[0-9]{8}$/.test(b.phone)) return reply(400,{error:"Numero invalido"});
        if (b.action === "request_code") {
          // Adapter must resolve an already verified destination server-side.
          // Never return the code or accept a destination from the caller.
          const code = await rpc("generate_booking_access_code",{p_phone:b.phone});
          if (typeof code !== "string" || !/^[0-9]{6}$/.test(code)) throw new Error("Invalid code");
          await deliver(b.phone,code);
          return reply(202,{ok:true});
        }
        if (typeof b.code !== "string" || !/^[0-9]{6}$/.test(b.code)) return reply(400,{error:"Codigo invalido"});
        const token = await rpc("verify_booking_access_code",{p_phone:b.phone,p_code:b.code});
        return typeof token === "string" && /^[a-f0-9]{64}$/.test(token) ? reply(200,{token}) : reply(401,{error:"Codigo invalido o vencido"});
      }
      const token = req.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
      if (!token) return reply(401,{error:"Sesion invalida"});
      if (b.action === "list") return reply(200,{bookings:await rpc("get_my_bookings",{p_token:token})});
      if (typeof b.id !== "string" || !uuid.test(b.id)) return reply(400,{error:"Reserva invalida"});
      let ok: unknown;
      if (b.action === "cancel") ok = await rpc("cancel_my_booking",{p_token:token,p_appointment_id:b.id});
      else if (b.action === "cancel_group") ok = await rpc("cancel_my_group_booking",{p_token:token,p_group_id:b.id});
      else if (b.action === "reschedule") {
        if (typeof b.start !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(b.start) || !Number.isFinite(Date.parse(b.start))) return reply(400,{error:"Horario invalido"});
        ok = await rpc("reschedule_my_booking",{p_token:token,p_appointment_id:b.id,p_new_start:b.start});
      } else return reply(400,{error:"Accion invalida"});
      return ok === true ? reply(200,{ok:true}) : reply(409,{error:"No fue posible modificar la reserva"});
    } catch {
      return reply(400,{error:"No fue posible completar la solicitud"});
    }
  };
}
// Before deployment: add gateway rate limits,
// verified contact resolution and uniform code-request responses; test all
// authorization and concurrency paths. No production entrypoint included.
