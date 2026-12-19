import type { CatalogItem, Reservation, ReservationStatus } from '../types'

const API_URL = (import.meta.env.VITE_API_URL || '').trim()
const API_TOKEN = (import.meta.env.VITE_API_TOKEN || '').trim()
const RESERVATIONS_KEY = 'parque_neltume_reservas_v2'

class ApiBusinessError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ApiBusinessError'
  }
}

function ensureApiUrl(): void {
  if (!API_URL) {
    throw new ApiBusinessError('Falta configurar VITE_API_URL en .env o Vercel')
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function parseJsonResponse<T>(res: Response, contextLabel: string): Promise<T> {
  if (!res.ok) {
    throw new Error(`Error al ${contextLabel} (${res.status})`)
  }

  const text = await res.text()
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error(`Respuesta inválida del servidor al ${contextLabel}`)
  }

  if (data && typeof data === 'object' && 'error' in data) {
    throw new ApiBusinessError(String((data as { error: unknown }).error))
  }

  return data as T
}

async function getAppsScript<T>(action: 'inventario' | 'prestamos'): Promise<T> {
  ensureApiUrl()
  const url = new URL(API_URL)
  url.searchParams.set('action', action)
  if (API_TOKEN) {
    url.searchParams.set('token', API_TOKEN)
  }

  let lastError: unknown
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url.toString(), {
        method: 'GET',
        redirect: 'follow',
      })
      return await parseJsonResponse<T>(res, `consultar ${action}`)
    } catch (err) {
      if (err instanceof ApiBusinessError) throw err
      lastError = err
      if (attempt < 2) await sleep(600 * (attempt + 1))
    }
  }

  throw lastError instanceof Error ? lastError : new Error(`Error al consultar ${action}`)
}

async function postAppsScript<T>(payload: Record<string, unknown>): Promise<T> {
  ensureApiUrl()

  let lastError: unknown
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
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
      return await parseJsonResponse<T>(res, 'guardar cambios')
    } catch (err) {
      // Si el intento anterior sí alcanzó a guardar en Sheets pero se cortó la respuesta,
      // el reintento devolverá "ID duplicado": lo tratamos como éxito.
      if (
        err instanceof ApiBusinessError &&
        attempt > 0 &&
        err.message.toLowerCase().includes('id duplicado')
      ) {
        return { ok: true } as T
      }
      if (err instanceof ApiBusinessError) throw err
      lastError = err
      if (attempt < 2) await sleep(700 * (attempt + 1))
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Error al guardar cambios')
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
  const uniqueSuffix = Math.random().toString(36).slice(2, 6)
  const newItem: Reservation = {
    ...data,
    id: `res-${Date.now()}-${uniqueSuffix}`,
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