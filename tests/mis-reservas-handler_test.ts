import { createHandler } from "../supabase/functions/mis-reservas/handler.ts";
const origin = "https://example.invalid";
const phone = "+56900000000";
const token = "a".repeat(64);
const id = "00000000-0000-4000-8000-000000000001";
function equal(a: unknown,b: unknown) { if (JSON.stringify(a)!==JSON.stringify(b)) throw new Error("Assertion failed"); }
Deno.test("private handler with fake adapters only", async () => {
 const calls: unknown[] = [];
 const deliveries: unknown[] = [];
 const rpc = async (name:string,args:Record<string,unknown>) => {
  calls.push([name,args]);
  if(name==="generate_booking_access_code") return "123456";
  if(name==="verify_booking_access_code") return token;
  if(name==="get_my_bookings") return [];
  return true;
 };
 const handler = createHandler(rpc,origin,async (p,c)=>{deliveries.push([p,c]);});
 const request = (body:unknown, auth="", from=origin) => handler(new Request(origin,{method:"POST",headers:{origin:from,authorization:auth},body:JSON.stringify(body)}));
 equal((await request({action:"list"})).status,401);
 equal((await request({action:"list"},"Bearer "+token,"https://other.invalid")).status,403);
 equal((await request({action:"request_code",phone:"bad"})).status,400);
 equal(calls.length,0);
 const issued=await request({action:"request_code",phone});
 equal(issued.status,202); equal(await issued.json(),{ok:true});
 equal(deliveries,[[phone,"123456"]]);
 equal(await (await request({action:"verify",phone,code:"123456"})).json(),{token});
 equal(await (await request({action:"list"},"Bearer "+token)).json(),{bookings:[]});
 for(const action of ["cancel","cancel_group","reschedule"]) {
  equal((await request({action,id,start:"2027-01-01T10:00:00-03:00"},"Bearer "+token)).status,200);
 }
 equal(calls.map(c=>(c as unknown[])[0]),["generate_booking_access_code","verify_booking_access_code","get_my_bookings","cancel_my_booking","cancel_my_group_booking","reschedule_my_booking"]);
 equal(calls[3],["cancel_my_booking",{p_token:token,p_appointment_id:id}]);
 equal(calls[4],["cancel_my_group_booking",{p_token:token,p_group_id:id}]);
 equal(calls[5],["reschedule_my_booking",{p_token:token,p_appointment_id:id,p_new_start:"2027-01-01T10:00:00-03:00"}]);
 const disabled=createHandler(rpc,origin);
 equal((await disabled(new Request(origin,{method:"POST",headers:{origin},body:JSON.stringify({action:"request_code",phone})}))).status,503);
 equal(calls.length,6);
});

Deno.test("body byte limit and malformed input never invoke adapters", async () => {
 let calls=0;
 const handler=createHandler(async()=>{calls++;return true;},origin,async()=>{calls++;});
 const send=(body:BodyInit)=>handler(new Request(origin,{method:"POST",headers:{origin},body}));
 equal((await send("x".repeat(4097))).status,413);
 equal((await send(JSON.stringify({action:"list",padding:"é".repeat(2100)}))).status,413);
 equal((await send(new Uint8Array([0xff]))).status,400);
 equal((await send("[]")).status,400);
 equal((await send("{")).status,400);
 equal(calls,0);
});

Deno.test("invalid credentials and identifiers do not reach mutation RPCs", async () => {
 const calls: string[] = [];
 const handler = createHandler(async (name) => { calls.push(name); return false; }, origin, async () => {});
 const send = (body: unknown, auth = "Bearer " + token) => handler(new Request(origin, {method:"POST", headers:{origin,authorization:auth},body:JSON.stringify(body)}));
 for (const action of ["cancel","cancel_group","reschedule"]) {
  equal((await send({action,id}, "Bearer invalid")).status,401);
  equal((await send({action,id:"invalid"})).status,400);
 }
 equal((await send({action:"reschedule",id,start:"invalid"})).status,400);
 equal((await send({action:"verify",phone,code:"abc"})).status,400);
 equal(calls,[]);
 for (const action of ["cancel","cancel_group","reschedule"]) {
  const response = await send({action,id,start:"2027-01-01T10:00:00-03:00"});
  equal(response.status,409);
  equal(await response.json(),{error:"No fue posible modificar la reserva"});
  equal(response.headers.get("cache-control"),"no-store");
 }
 equal(calls,["cancel_my_booking","cancel_my_group_booking","reschedule_my_booking"]);
});
