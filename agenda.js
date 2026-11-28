
const URL = 'https://jkcfcfkfrhbstdsogfcf.supabase.co';

const KEY = 'sb_publishable_62E1s1mOWelEuP4LMGjhjw_PTF7nrYX';

async function consultar(ruta, opciones = {}) {
  const respuesta = await fetch(
    URL + '/rest/v1/' + ruta,
    {
      ...opciones,
      headers: {
        apikey: KEY,
        'Content-Type': 'application/json',
        ...opciones.headers
      }
    }
  );

  const datos = await respuesta.json();

  if (!respuesta.ok) {
    throw new Error(datos.message || 'Error de conexión');
  }

  return datos;
}

function rpc(funcion, parametros) {
  return consultar('rpc/' + funcion, {
    method: 'POST',
    body: JSON.stringify(parametros)
  });
}

export async function cargarServicios() {
  return consultar(
    'services?select=*&active=eq.true'
  );
}

export async function cargarBarberos() {
  return consultar(
    'barbers?select=id,name&active=eq.true&order=name.asc'
  );
}

export function horaChile(inicio) {
  return new Date(inicio).toLocaleTimeString('es-CL', {
    timeZone: 'America/Santiago',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

export async function cargarHoras(
  fecha,
  servicio,
  barbero = null
) {
  const horas = await rpc('available_slots', {
    p_date: fecha,
    p_service_id: servicio,
    p_barber_id: barbero
  });

  return horas.map(hora => ({
    ...hora,
    hora_local: horaChile(hora.slot_start)
  }));
}

export async function crearReserva(
  servicio,
  barbero,
  inicio,
  nombre,
  telefono,
  correo
) {
  return rpc('book_with_token', {
    p_service_id: servicio,
    p_barber_id: barbero,
    p_start_at: inicio,
    p_customer_name: nombre.trim(),
    p_customer_phone: telefono.trim(),
    p_customer_email: correo.trim()
  });
}

export async function buscarAsignacion(
  inicio,
  personas
) {
  return rpc('find_group_assignment', {
    p_start: inicio,
    p_members: personas
  });
}

export async function buscarConsecutivas(
  inicio,
  barbero,
  personas
) {
  return rpc('find_consecutive_assignment', {
    p_start: inicio,
    p_barber_id: barbero,
    p_members: personas
  });
}

export async function cargarHorasFamiliares(
  fecha,
  personas,
  modalidad,
  barbero = null
) {
  const datos = await rpc(
    'available_family_slots',
    {
      p_date: fecha,
      p_members: personas,
      p_mode: modalidad,
      p_barber_id: barbero
    }
  );

  return datos.map(h => ({
    slot_start: h.slot_start,
    hora_local: horaChile(h.slot_start),
    barber_id: h.assignment[0].barber_id,
    asignacion: h.assignment
  }));
}

export async function crearReservaFamiliar(
  inicio,
  telefono,
  correo,
  personas,
  modalidad,
  barbero = null
) {
  return rpc('book_group_with_tokens', {
    p_start: inicio,
    p_customer_phone: telefono.trim(),
    p_customer_email: correo.trim(),
    p_members: personas,
    p_mode: modalidad,
    p_barber_id: barbero
  });
}

export async function cancelarReserva(token) {
  return rpc('cancel_booking', {
    p_token: token
  });
}

export async function cancelarReservaFamiliar(token) {
  return rpc('cancel_group_booking', {
    p_token: token
  });
}
