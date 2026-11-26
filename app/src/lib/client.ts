'use client';

export type ApiResult<T = Record<string, unknown>> = { ok: boolean; status: number; data: T & { error?: string } };

export async function api<T = Record<string, unknown>>(path: string, init?: { method?: string; body?: unknown }): Promise<ApiResult<T>> {
  try {
    const r = await fetch(path, { method: init?.method ?? 'GET', headers: init?.body ? { 'Content-Type': 'application/json' } : undefined, body: init?.body ? JSON.stringify(init.body) : undefined, cache: 'no-store' });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 && typeof window !== 'undefined' && !path.startsWith('/api/auth/')) window.location.href = '/entrar';   // expired session; a wrong PIN must not reload the login page
    return { ok: r.ok, status: r.status, data };
  } catch { return { ok: false, status: 0, data: { error: 'network' } as never }; }
}

/** Staff-facing error text (Spanish). */
export function errText(code?: string): string {
  switch (code) {
    case 'no_table_available': return 'No hay mesa libre a esa hora para ese grupo. Prueba otra zona u otra hora, o elige las mesas a mano.';
    case 'table_unavailable': return 'Alguna de las mesas elegidas ya está ocupada o bloqueada a esa hora.';
    case 'no_service_at_time': return 'Ese día u hora no hay servicio. Si quieres abrir esa fecha, usa «Abrir fechas» en Gestión.';
    case 'party_size_out_of_range': return 'Ese número de personas no es válido.';
    case 'contact': return 'El teléfono o el email no parecen válidos.';
    case 'name': return 'Escribe el nombre.';
    case 'conflicts_with_reservations': return 'Hay reservas en esas mesas a esas horas.';
    case 'forbidden': return 'Tu usuario no puede hacer esto.';
    case 'not_allowed': return 'Esa acción no se puede hacer en el estado actual de la reserva.';
    case 'network': return 'Sin conexión. Inténtalo de nuevo.';
    default: return 'No se ha podido completar. Inténtalo de nuevo.';
  }
}
