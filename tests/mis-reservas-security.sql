-- Run with an administrative test connection; no customer data or writes.
-- Each row must return passed=true. Never grant anon access to make tests pass.
BEGIN READ ONLY;
SELECT proname AS test, NOT has_function_privilege('anon', p.oid, 'EXECUTE')
 AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE') AS passed
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND proname IN ('generate_booking_access_code','verify_booking_access_code','get_my_bookings','cancel_my_booking','cancel_my_group_booking','reschedule_my_booking')
ORDER BY proname;
SELECT count(*)=6 AS private_rpc_count_ok
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND proname IN ('generate_booking_access_code','verify_booking_access_code','get_my_bookings','cancel_my_booking','cancel_my_group_booking','reschedule_my_booking');
SELECT public.verify_booking_access_code('invalid','000000') IS NULL AS invalid_phone_rejected,
 public.cancel_my_booking('invalid','00000000-0000-0000-0000-000000000000') IS FALSE AS invalid_cancel_rejected,
 public.cancel_my_group_booking('invalid','00000000-0000-0000-0000-000000000000') IS FALSE AS invalid_group_cancel_rejected,
 public.reschedule_my_booking('invalid','00000000-0000-0000-0000-000000000000',NULL) IS FALSE AS invalid_reschedule_rejected;
ROLLBACK;
