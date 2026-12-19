import type { CatalogItem, Reservation, ReservationStatus } from '../types'

const API_URL = (import.meta.env.VITE_API_URL || '').trim()
const API_TOKEN = (import.meta.env.VITE_API_TOKEN || '').trim()
const RESERVATIONS_KEY = 'parque_neltume_reservas_v2'

function ensureApiUrl(): void {
  if (!API_URL) {
    throw new Error('Falta configurar VITE_API_URL en .env o Vercel')
  }
}

async function getAppsScript<T>(action: 'inventario' | 'prestamos'): Promise<T> {
  ensureApiUrl()
  const url = new URL(API_URL)
  url.searchParams.set('action', action)
  if (API_TOKEN) {
    url.searchParams.set('token', API_TOKEN)
  }

  const res = await fetch(url.toString(), {
    method: 'GET',
    redirect: 'follow',
  })

  if (!res.ok) {
    throw new Error(`Error al consultar ${action} (${res.status})`)
  }

  const data = await res.json()
  if (data && typeof data === 'object' && 'error' in data) {
    throw new Error(String(data.error))
  }

  return data as T
}

async function postAppsScript<T>(payload: Record<string, unknown>): Promise<T> {
  ensureApiUrl()

  const res = await fetch(API_URL, {
    method: 'POST',
    redirect: 'follow',
    // text/plain evita el preflight OPTIONS que Google Apps Script bloquea por CORS
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      token: API_TOKEN,
      ...payload,
    }),
  })

  if (!res.ok) {
    throw new Error(`Error al guardar cambios (${res.status})`)
  }

  const data = await res.json()
  if (data && typeof data === 'object' && 'error' in data) {
    throw new Error(String(data.error))
  }

  return data as T
}

export function saveLocalReservations(reservations: Reservation[]): void {
  try {
    localStorage.setItem(RESERVATIONS_KEY, JSON.stringify(reservations))
  } catch (e) {
    console.warn('No se pudieron guardar las reservas en caché local', e)
  }
}

export async function fetchCatalog(): Promise<CatalogItem[]> {
  return getAppsScript<CatalogItem[]>('inventario')
}

export async function fetchReservations(): Promise<Reservation[]> {
  return getAppsScript<Reservation[]>('prestamos')
}

export async function createReservation(
  data: Omit<Reservation, 'id' | 'status'>
): Promise<Reservation> {
  const newItem: Reservation = {
    ...data,
    id: `res-${Date.now()}`,
    status: 'reservado',
  }

  const created = await postAppsScript<Partial<Reservation>>({
    action: 'crear',
    data: newItem,
  })

  return {
    ...newItem,
    ...created,
  }
}

export async function updateReservationStatus(
  id: string,
  status: ReservationStatus
): Promise<void> {
  await postAppsScript<{ ok: boolean }>({
    action: 'estado',
    id,
    status,
  })
}

export async function updateReservationTime(
  id: string,
  startTime: string,
  endTime: string
): Promise<void> {
  await postAppsScript<{ ok: boolean }>({
    action: 'horario',
    id,
    startTime,
    endTime,
  })
}

export async function returnReservation(id: string): Promise<void> {
  await postAppsScript<{ ok: boolean }>({
    action: 'devolver',
    id,
  })
}