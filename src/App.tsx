import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  Boxes,
  Calendar,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  LayoutGrid,
  List,
  Loader2,
  Minus,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react'
import type { CatalogItem, FilterType, Reservation, ToastMessage, ToastType } from './types'
import {
  createReservation,
  fetchCatalog,
  fetchReservations,
  returnReservation,
  saveLocalReservations,
  updateReservationStatus,
} from './services/api'

interface ReservationRow {
  rowId: string
  itemId: string
  qty: number
}

interface ReservationGroup {
  groupId: string
  entries: Reservation[]
  startTime: string
  endTime: string
  owner: string
  user: string
  status: Reservation['status']
}

function formatNowDateTime(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  return `${d}-${m}-${y} ${hh}:${mm}`
}

function getTodayDateInput(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatDateInputToDMY(isoDate: string): string {
  const match = (isoDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return isoDate.trim()
  const [, y, m, d] = match
  return `${d}-${m}-${y}`
}

function parseDateTimeParts(value: string): { date: string | null; time: string } {
  const trimmed = (value || '').trim()

  // Formato DD-MM-AAAA HH:mm o DD/MM/AAAA HH:mm
  const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})[ T](\d{1,2}:\d{2})(?::\d{2})?$/)
  if (dmyMatch) {
    const [, d, m, y, hhmm] = dmyMatch
    return {
      date: `${d.padStart(2, '0')}-${m.padStart(2, '0')}-${y}`,
      time: hhmm.padStart(5, '0'),
    }
  }

  // Formato AAAA-MM-DD HH:mm o AAAA/MM/DD HH:mm
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}:\d{2})(?::\d{2})?$/)
  if (isoMatch) {
    const [, y, m, d, hhmm] = isoMatch
    return {
      date: `${d.padStart(2, '0')}-${m.padStart(2, '0')}-${y}`,
      time: hhmm.padStart(5, '0'),
    }
  }

  return { date: null, time: trimmed }
}

function formatSchedule(startValue: string, endValue: string) {
  const start = parseDateTimeParts(startValue)
  const end = parseDateTimeParts(endValue)

  return {
    dateLabel: start.date || end.date,
    timeLabel: `${start.time} – ${end.time} hrs`,
  }
}

// Límites fijos de paginación por formato de vista
const LIST_ITEMS_PER_PAGE = 8
const GRID_ITEMS_PER_PAGE = 4

export default function App() {
  const [catalog, setCatalog] = useState<CatalogItem[]>([])
  const [reservations, setReservations] = useState<Reservation[]>([])
  const [activeFilter, setActiveFilter] = useState<FilterType>('todas')
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [currentPage, setCurrentPage] = useState<number>(1)
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  )
  const [isReserveOpen, setIsReserveOpen] = useState(false)
  const [isSummaryOpen, setIsSummaryOpen] = useState(false)

  // Estados de carga y refresco
  const [isInitialLoading, setIsInitialLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [loadingMessage, setLoadingMessage] = useState<string | null>('Cargando...')

  // Bloqueos anti-spam para evitar clics repetidos mientras responde Google Sheets
  const [isSubmitting, setIsSubmitting] = useState(false)
  const isSubmittingRef = useRef(false)
  const [busyGroupIds, setBusyGroupIds] = useState<Record<string, boolean>>({})
  const busyGroupsRef = useRef<Set<string>>(new Set())

  // Campos del formulario de reserva (disposición en 2 pasos)
  const [rows, setRows] = useState<ReservationRow[]>([
    { rowId: 'row-1', itemId: '', qty: 1 },
  ])
  const [reserveDate, setReserveDate] = useState<string>(() => getTodayDateInput())
  const [startTime, setStartTime] = useState<string>('10:00')
  const [endTime, setEndTime] = useState<string>('12:00')
  const [manager, setManager] = useState<string>('')
  const [userGroup, setUserGroup] = useState<string>('')

  // Toast
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  async function loadData(options?: { showUpdatedToast?: boolean }) {
    try {
      const [catData, resData] = await Promise.all([fetchCatalog(), fetchReservations()])
      setCatalog(catData)
      setReservations(resData)
      saveLocalReservations(resData)
      if (options?.showUpdatedToast) {
        showToast('Listado actualizado', 'info')
      }
    } catch {
      showToast('No se pudo conectar con Google Sheets', 'error')
    }
  }

  useEffect(() => {
    async function init() {
      setIsInitialLoading(true)
      setLoadingMessage('Cargando...')
      try {
        await loadData()
      } finally {
        setIsInitialLoading(false)
        setLoadingMessage(null)
      }
    }
    init()
  }, [])

  useEffect(() => {
    function handleResize() {
      setViewportWidth(window.innerWidth)
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  function showToast(message: string, type: ToastType = 'info') {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast({ id: Date.now(), message, type })
    toastTimerRef.current = setTimeout(() => setToast(null), 2500)
  }

  async function handleRefresh() {
    if (isRefreshing || isInitialLoading) return
    setIsRefreshing(true)
    setLoadingMessage('Cargando...')
    try {
      await loadData({ showUpdatedToast: true })
    } finally {
      setIsRefreshing(false)
      if (busyGroupsRef.current.size === 0 && !isSubmittingRef.current) {
        setLoadingMessage(null)
      }
    }
  }

  function getCatalogItem(id: string): CatalogItem {
    return catalog.find((c) => c.id === id) || { id, name: id, total: 0 }
  }

  function getItemStats(itemId: string) {
    const cat = getCatalogItem(itemId)
    const reservado = reservations
      .filter((r) => r.itemId === itemId && r.status === 'reservado')
      .reduce((acc, r) => acc + r.qty, 0)
    const enUso = reservations
      .filter((r) => r.itemId === itemId && r.status === 'enUso')
      .reduce((acc, r) => acc + r.qty, 0)
    const disponible = Math.max(0, cat.total - reservado - enUso)
    return { total: cat.total, disponible, reservado, enUso }
  }

  function updateRowItem(rowId: string, newItemId: string) {
    if (newItemId) {
      const isDuplicate = rows.some((r) => r.rowId !== rowId && r.itemId === newItemId)
      if (isDuplicate) {
        showToast('Ese artículo ya fue agregado a la reserva', 'error')
        return
      }
      const stats = getItemStats(newItemId)
      if (stats.disponible <= 0) {
        showToast('No hay unidades disponibles de ese artículo', 'error')
        return
      }
    }
    setRows((prev) =>
      prev.map((row) => (row.rowId === rowId ? { ...row, itemId: newItemId, qty: 1 } : row))
    )
  }

  function updateRowQty(rowId: string, nextQty: number) {
    setRows((prev) =>
      prev.map((row) => {
        if (row.rowId !== rowId || !row.itemId) return row
        const max = Math.max(1, getItemStats(row.itemId).disponible)
        return { ...row, qty: Math.max(1, Math.min(max, nextQty)) }
      })
    )
  }

  function addRow() {
    const selectableCount = catalog.filter((c) => getItemStats(c.id).disponible > 0).length
    if (rows.length >= selectableCount) return
    setRows((prev) => [...prev, { rowId: `row-${Date.now()}`, itemId: '', qty: 1 }])
  }

  function removeRow(rowId: string) {
    setRows((prev) => {
      if (prev.length <= 1) return prev
      return prev.filter((r) => r.rowId !== rowId)
    })
  }

  async function handleReserve(e: FormEvent) {
    e.preventDefault()
    if (isSubmittingRef.current) return

    if (!reserveDate) {
      showToast('Selecciona la fecha de la reserva', 'error')
      return
    }
    if (!startTime || !endTime) {
      showToast('Selecciona hora de inicio y término', 'error')
      return
    }
    if (startTime >= endTime) {
      showToast('La hora de término debe ser mayor a la de inicio', 'error')
      return
    }
    if (!manager.trim()) {
      showToast('Ingresa el nombre del encargado', 'error')
      return
    }
    if (!userGroup.trim()) {
      showToast('Ingresa el usuario o grupo que utilizará los artículos', 'error')
      return
    }

    const totalsByItem = new Map<string, number>()
    for (const row of rows) {
      if (!row.itemId) {
        showToast('Selecciona un artículo en todas las filas o elimina las vacías', 'error')
        return
      }
      totalsByItem.set(row.itemId, (totalsByItem.get(row.itemId) || 0) + row.qty)
    }

    for (const [itemId, totalQty] of totalsByItem.entries()) {
      const cat = getCatalogItem(itemId)
      const stats = getItemStats(itemId)
      if (stats.disponible <= 0) {
        showToast(`No hay ${cat.name} disponibles`, 'error')
        return
      }
      if (totalQty > stats.disponible) {
        showToast(`Solo hay ${stats.disponible} ${cat.name} disponible(s)`, 'error')
        return
      }
    }

    isSubmittingRef.current = true
    setIsSubmitting(true)
    setLoadingMessage('Cargando...')

    try {
      const owner = manager.trim()
      const user = userGroup.trim()
      const reserveTime = formatNowDateTime()
      const formattedDate = formatDateInputToDMY(reserveDate)
      const startTimestamp = `${formattedDate} ${startTime}`
      const endTimestamp = `${formattedDate} ${endTime}`
      const createdList: Reservation[] = []

      for (const [itemId, totalQty] of totalsByItem.entries()) {
        const created = await createReservation({
          itemId,
          qty: totalQty,
          startTime: startTimestamp,
          endTime: endTimestamp,
          owner,
          user,
          reserveTime,
          returnTime: '',
        })
        createdList.push(created)
      }

      const next = [...createdList.reverse(), ...reservations]
      setReservations(next)
      saveLocalReservations(next)
      setCurrentPage(1)

      const scheduleSummary = `${formattedDate}, ${startTime}–${endTime}`

      setRows([{ rowId: `row-${Date.now()}`, itemId: '', qty: 1 }])
      setReserveDate(getTodayDateInput())
      setManager('')
      setUserGroup('')
      setIsReserveOpen(false)

      if (createdList.length === 1) {
        const only = createdList[0]
        const cat = getCatalogItem(only.itemId)
        showToast(`Reservado: ${only.qty}× ${cat.name} (${scheduleSummary})`, 'reservado')
      } else {
        showToast(
          `Reserva creada con ${createdList.length} tipos de artículo (${scheduleSummary})`,
          'reservado'
        )
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al guardar la reserva'
      showToast(msg, 'error')
    } finally {
      isSubmittingRef.current = false
      setIsSubmitting(false)
      if (busyGroupsRef.current.size === 0) {
        setLoadingMessage(null)
      }
    }
  }

  async function handleMarkGroupAsInUse(group: ReservationGroup) {
    if (busyGroupsRef.current.has(group.groupId)) return

    busyGroupsRef.current.add(group.groupId)
    setBusyGroupIds((prev) => ({ ...prev, [group.groupId]: true }))
    setLoadingMessage('Cargando...')

    try {
      for (const entry of group.entries) {
        await updateReservationStatus(entry.id, 'enUso')
      }
      const targetIds = new Set(group.entries.map((r) => r.id))
      const next = reservations.map((r) =>
        targetIds.has(r.id) ? { ...r, status: 'enUso' as const } : r
      )
      setReservations(next)
      saveLocalReservations(next)
      if (group.entries.length === 1) {
        const only = group.entries[0]
        const cat = getCatalogItem(only.itemId)
        showToast(`${only.qty}× ${cat.name} ahora en uso`, 'enUso')
      } else {
        showToast(`Reserva (${group.entries.length} tipos de artículo) ahora en uso`, 'enUso')
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al actualizar estado'
      showToast(msg, 'error')
    } finally {
      busyGroupsRef.current.delete(group.groupId)
      setBusyGroupIds((prev) => {
        const next = { ...prev }
        delete next[group.groupId]
        return next
      })
      if (busyGroupsRef.current.size === 0 && !isSubmittingRef.current) {
        setLoadingMessage(null)
      }
    }
  }

  async function handleReturnGroupToAvailable(group: ReservationGroup) {
    if (busyGroupsRef.current.has(group.groupId)) return

    busyGroupsRef.current.add(group.groupId)
    setBusyGroupIds((prev) => ({ ...prev, [group.groupId]: true }))
    setLoadingMessage('Cargando...')

    try {
      for (const entry of group.entries) {
        await returnReservation(entry.id)
      }
      const targetIds = new Set(group.entries.map((r) => r.id))
      const next = reservations.filter((r) => !targetIds.has(r.id))
      setReservations(next)
      saveLocalReservations(next)

      if (group.entries.length === 1) {
        const only = group.entries[0]
        const cat = getCatalogItem(only.itemId)
        showToast(`${only.qty}× ${cat.name} devuelto(s) a disponible`, 'disponible')
      } else {
        showToast(
          `Reserva (${group.entries.length} tipos de artículo) devuelta a disponible`,
          'disponible'
        )
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al devolver artículos'
      showToast(msg, 'error')
    } finally {
      busyGroupsRef.current.delete(group.groupId)
      setBusyGroupIds((prev) => {
        const next = { ...prev }
        delete next[group.groupId]
        return next
      })
      if (busyGroupsRef.current.size === 0 && !isSubmittingRef.current) {
        setLoadingMessage(null)
      }
    }
  }

  // Agrupa en una sola tarjeta las reservas hechas juntas usando los datos de Google Sheets
  const groupedReservations: ReservationGroup[] = (() => {
    const groups: ReservationGroup[] = []
    const byKey = new Map<string, ReservationGroup>()

    for (const res of reservations) {
      const reserveTime = (res.reserveTime || '').trim()
      const owner = (res.owner || '').trim()
      const user = (res.user || '').trim()
      const start = (res.startTime || '').trim()
      const end = (res.endTime || '').trim()

      const key = reserveTime
        ? [
            reserveTime,
            start,
            end,
            owner.toLowerCase(),
            user.toLowerCase(),
            res.status,
          ].join('::')
        : res.id

      const existing = byKey.get(key)
      if (existing) {
        existing.entries.push(res)
      } else {
        const group: ReservationGroup = {
          groupId: key,
          entries: [res],
          startTime: start,
          endTime: end,
          owner,
          user,
          status: res.status,
        }
        byKey.set(key, group)
        groups.push(group)
      }
    }

    return groups
  })()

  const reservedCount = groupedReservations.filter((g) => g.status === 'reservado').length
  const inUseCount = groupedReservations.filter((g) => g.status === 'enUso').length
  const filteredReservations = groupedReservations.filter((g) =>
    activeFilter === 'todas' ? true : g.status === activeFilter
  )

  const isDesktop = viewportWidth >= 1024
  const effectiveViewMode = isDesktop ? viewMode : 'grid'
  const itemsPerPage =
    effectiveViewMode === 'list' ? LIST_ITEMS_PER_PAGE : GRID_ITEMS_PER_PAGE
  const totalPages = Math.max(1, Math.ceil(filteredReservations.length / itemsPerPage))
  const safePage = Math.min(currentPage, totalPages)
  const paginatedReservations = filteredReservations.slice(
    (safePage - 1) * itemsPerPage,
    safePage * itemsPerPage
  )

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages)
    }
  }, [currentPage, totalPages])

  const selectableCatalogCount = catalog.filter((c) => getItemStats(c.id).disponible > 0).length
  const canAddMoreRows = rows.length < selectableCatalogCount

  const toastStyles: Record<ToastType, string> = {
    disponible: 'bg-[#8fd14f] text-[#111f16]',
    reservado: 'bg-[#f5b942] text-[#111f16]',
    enUso: 'bg-[#4fb3d9] text-[#07110f]',
    error: 'bg-rose-500 text-white',
    info: 'bg-[#b9d72b] text-[#111f16]',
  }

  const renderToastIcon = (type: ToastType) => {
    switch (type) {
      case 'disponible':
        return <CheckCircle2 className="w-4 h-4 shrink-0" />
      case 'reservado':
        return <CalendarClock className="w-4 h-4 shrink-0" />
      case 'enUso':
        return <Play className="w-4 h-4 shrink-0" />
      case 'error':
        return <AlertCircle className="w-4 h-4 shrink-0" />
      default:
        return <Info className="w-4 h-4 shrink-0" />
    }
  }

  return (
    <div className="min-h-screen py-4 px-5 sm:py-6 sm:px-8 lg:px-10 xl:px-14 flex flex-col items-stretch">
      <main className="w-full max-w-none space-y-5 lg:space-y-6">
        {/* Cabecera Parque Neltume */}
        <header className="flex items-center gap-4 sm:gap-5 px-1 py-2.5 sm:py-3">
          <img
            src="/logo.png"
            alt="Parque Neltume"
            className="h-10 sm:h-12 w-auto object-contain shrink-0"
          />
          <span
            className="h-7 sm:h-8 w-px bg-white/20 shrink-0"
            aria-hidden="true"
          />
          <p className="font-display text-sm sm:text-base font-semibold tracking-[0.08em] text-[#b9d72b] uppercase">
            Reservas de equipamiento
          </p>
        </header>

        {/* Layout Principal */}
        <div className="w-full space-y-4 lg:space-y-5">
          {/* FILA SUPERIOR */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 lg:gap-5 items-stretch">
            <button
              type="button"
              aria-expanded={isReserveOpen}
              onClick={() => setIsReserveOpen((prev) => !prev)}
              className={
                isReserveOpen
                  ? 'font-display w-full min-h-[60px] py-3.5 px-5 rounded-2xl bg-[#264032] hover:bg-[#1f3529] active:scale-[0.99] border border-white/20 text-white font-bold text-xs sm:text-sm uppercase tracking-[0.08em] shadow-lg shadow-black/25 flex items-center justify-center gap-2 transition-all cursor-pointer'
                  : 'font-display w-full min-h-[60px] py-3.5 px-5 rounded-2xl bg-[#b9d72b] hover:bg-[#c4e22e] active:scale-[0.99] text-[#111f16] font-extrabold text-xs sm:text-sm uppercase tracking-[0.08em] shadow-lg shadow-black/25 flex items-center justify-center gap-2 transition-all cursor-pointer'
              }
            >
              {isReserveOpen ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{isReserveOpen ? 'Ocultar formulario' : 'Reservar artículos'}</span>
            </button>

            <button
              type="button"
              aria-expanded={isSummaryOpen}
              onClick={() => setIsSummaryOpen((prev) => !prev)}
              className="w-full min-h-[60px] py-3.5 px-5 rounded-2xl bg-[#264032]/95 hover:bg-[#2c4a3a] active:scale-[0.99] shadow-lg shadow-black/25 flex items-center justify-between gap-2 text-left group transition-all cursor-pointer"
            >
              <span className="font-display flex items-center gap-2 text-xs sm:text-sm font-bold text-[#b9d72b] uppercase tracking-[0.09em]">
                <Boxes className="w-4 h-4" />
                <span>Resumen de inventario</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-white/70 group-hover:text-[#b9d72b] font-medium transition-colors">
                <span>{isSummaryOpen ? 'Ocultar' : 'Ver detalle'}</span>
                <ChevronDown
                  className="w-4 h-4 transition-transform duration-300"
                  style={{ transform: isSummaryOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}
                />
              </span>
            </button>
          </div>

          {/* PANEL DESPLEGABLE 1: FORMULARIO DE RESERVA */}
          <div className={`collapsible-panel ${isReserveOpen ? 'is-open' : ''}`} aria-hidden={!isReserveOpen}>
            <div className="collapsible-inner">
              <section className="bg-[#355543] rounded-3xl shadow-2xl shadow-black/40 p-4 sm:p-6">
                <form onSubmit={handleReserve} className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
                  {/* Paso 1 (Izquierda): Selección de equipos */}
                  <div className="lg:col-span-7 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-[11px] font-bold text-[#b9d72b] uppercase tracking-[0.1em]">
                        1. Equipos a reservar
                      </span>
                      <span className="text-[11px] text-white/60 tabular-nums">
                        {rows.length} {rows.length === 1 ? 'tipo' : 'tipos'}
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {rows.map((row) => {
                        const hasItem = Boolean(row.itemId)
                        const maxForRow = hasItem ? getItemStats(row.itemId).disponible : 0
                        return (
                          <div
                            key={row.rowId}
                            className="bg-[#264032]/55 rounded-2xl p-2.5 flex flex-col sm:flex-row sm:items-center gap-2.5"
                          >
                            {/* Selector de artículo */}
                            <div className="relative flex-1 min-w-0">
                              <select
                                value={row.itemId}
                                disabled={isSubmitting}
                                onChange={(e) => updateRowItem(row.rowId, e.target.value)}
                                aria-label="Seleccionar artículo"
                                className={`w-full bg-[#264032] hover:bg-[#20362a] border border-white/20 rounded-xl py-3 pl-3.5 pr-10 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#b9d72b]/50 focus:border-[#b9d72b] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                                  hasItem ? 'text-white' : 'text-white/60'
                                }`}
                              >
                                <option value="">Seleccionar artículo</option>
                                {catalog.map((cat) => {
                                  const stats = getItemStats(cat.id)
                                  const isSelectedElsewhere = rows.some(
                                    (other) => other.rowId !== row.rowId && other.itemId === cat.id
                                  )
                                  const isOutOfStock = stats.disponible <= 0
                                  const isDisabled = isSelectedElsewhere || isOutOfStock
                                  return (
                                    <option key={cat.id} value={cat.id} disabled={isDisabled}>
                                      {cat.name} —{' '}
                                      {isSelectedElsewhere
                                        ? 'ya seleccionado'
                                        : isOutOfStock
                                          ? 'sin stock'
                                          : `${stats.disponible} disp.`}
                                    </option>
                                  )
                                })}
                              </select>
                              <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#b9d72b]">
                                <ChevronDown className="w-4 h-4" />
                              </div>
                            </div>

                            {/* Cantidad + Máx + Quitar en línea */}
                            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                              <div
                                className={`inline-flex items-center bg-[#264032] border border-white/15 rounded-xl p-1 transition-opacity ${
                                  hasItem && !isSubmitting ? 'opacity-100' : 'opacity-45'
                                }`}
                              >
                                <button
                                  type="button"
                                  disabled={!hasItem || isSubmitting}
                                  onClick={() => updateRowQty(row.rowId, row.qty - 1)}
                                  aria-label="Disminuir cantidad"
                                  className="w-9 h-9 rounded-lg bg-[#355543] hover:bg-[#3f644f] active:scale-95 text-white flex items-center justify-center transition-all cursor-pointer disabled:cursor-not-allowed disabled:hover:bg-[#355543]"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <input
                                  type="number"
                                  min={1}
                                  disabled={!hasItem || isSubmitting}
                                  value={row.qty}
                                  onChange={(e) => {
                                    const val = parseInt(e.target.value, 10)
                                    updateRowQty(row.rowId, Number.isFinite(val) && val > 0 ? val : 1)
                                  }}
                                  aria-label="Cantidad a reservar"
                                  className="w-12 text-center bg-transparent text-base font-bold text-white focus:outline-none tabular-nums disabled:cursor-not-allowed"
                                />
                                <button
                                  type="button"
                                  disabled={!hasItem || isSubmitting}
                                  onClick={() => updateRowQty(row.rowId, row.qty + 1)}
                                  aria-label="Aumentar cantidad"
                                  className="w-9 h-9 rounded-lg bg-[#355543] hover:bg-[#3f644f] active:scale-95 text-white flex items-center justify-center transition-all cursor-pointer disabled:cursor-not-allowed disabled:hover:bg-[#355543]"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <button
                                type="button"
                                disabled={!hasItem || isSubmitting}
                                onClick={() => updateRowQty(row.rowId, Math.max(1, maxForRow))}
                                className="font-display h-11 px-3 rounded-xl bg-[#264032] hover:bg-[#1f3529] active:scale-95 border border-[#b9d72b]/45 text-[#b9d72b] text-[11px] font-bold uppercase tracking-[0.06em] transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-[#264032]"
                              >
                                Máx
                              </button>

                              {rows.length > 1 && (
                                <button
                                  type="button"
                                  disabled={isSubmitting}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    removeRow(row.rowId)
                                  }}
                                  aria-label="Quitar artículo"
                                  className="w-11 h-11 shrink-0 rounded-xl bg-[#264032] hover:bg-rose-500/20 border border-white/15 hover:border-rose-400/40 text-white/70 hover:text-rose-300 flex items-center justify-center transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>

                    <button
                      type="button"
                      disabled={!canAddMoreRows || isSubmitting}
                      onClick={addRow}
                      className="font-display w-full py-2.5 px-4 rounded-xl bg-[#264032]/75 hover:bg-[#264032] active:scale-[0.99] border border-dashed border-[#b9d72b]/45 hover:border-[#b9d72b] text-[#b9d72b] text-xs font-bold uppercase tracking-[0.06em] inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-[#264032]/75 disabled:hover:border-[#b9d72b]/45"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Agregar otro artículo</span>
                    </button>
                  </div>

                  {/* Paso 2 (Derecha): Fecha, horario, encargado, usuario/grupo y acciones */}
                  <div className="lg:col-span-5 bg-[#264032]/55 rounded-2xl p-4 space-y-3.5">
                    <span className="font-display block text-[11px] font-bold text-[#b9d72b] uppercase tracking-[0.1em]">
                      2. Fecha, horario y responsables
                    </span>

                    <div className="space-y-2.5">
                      <div>
                        <label
                          htmlFor="reserveDateInput"
                          className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-white/70 mb-1"
                        >
                          Fecha de actividad <span className="text-[#b9d72b]">*</span>
                        </label>
                        <input
                          id="reserveDateInput"
                          type="date"
                          disabled={isSubmitting}
                          value={reserveDate}
                          onChange={(e) => setReserveDate(e.target.value)}
                          aria-label="Fecha de actividad"
                          required
                          className="w-full bg-[#264032] border border-white/20 rounded-xl px-3 py-2.5 text-sm font-semibold text-white [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#b9d72b]/50 focus:border-[#b9d72b] disabled:opacity-50"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label
                            htmlFor="startTimeInput"
                            className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-white/70 mb-1"
                          >
                            Hora de inicio <span className="text-[#b9d72b]">*</span>
                          </label>
                          <input
                            id="startTimeInput"
                            type="time"
                            disabled={isSubmitting}
                            value={startTime}
                            onChange={(e) => setStartTime(e.target.value)}
                            aria-label="Hora de inicio"
                            required
                            className="w-full bg-[#264032] border border-white/20 rounded-xl px-3 py-2.5 text-sm font-semibold text-white [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:[filter:none]! [&::-webkit-calendar-picker-indicator]:cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#b9d72b]/50 focus:border-[#b9d72b] disabled:opacity-50"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="endTimeInput"
                            className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-white/70 mb-1"
                          >
                            Hora de término <span className="text-[#b9d72b]">*</span>
                          </label>
                          <input
                            id="endTimeInput"
                            type="time"
                            disabled={isSubmitting}
                            value={endTime}
                            onChange={(e) => setEndTime(e.target.value)}
                            aria-label="Hora de término"
                            required
                            className="w-full bg-[#264032] border border-white/20 rounded-xl px-3 py-2.5 text-sm font-semibold text-white [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:[filter:none]! [&::-webkit-calendar-picker-indicator]:cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#b9d72b]/50 focus:border-[#b9d72b] disabled:opacity-50"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor="managerInput"
                          className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-white/70 mb-1"
                        >
                          Nombre del encargado <span className="text-[#b9d72b]">*</span>
                        </label>
                        <input
                          id="managerInput"
                          type="text"
                          required
                          disabled={isSubmitting}
                          maxLength={48}
                          value={manager}
                          onChange={(e) => setManager(e.target.value)}
                          placeholder="Ej: Guía Juan Pérez"
                          className="w-full bg-[#264032] border border-white/20 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-[#b9d72b]/50 focus:border-[#b9d72b] disabled:opacity-50"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="userGroupInput"
                          className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-white/70 mb-1"
                        >
                          Usuario o grupo <span className="text-[#b9d72b]">*</span>
                        </label>
                        <input
                          id="userGroupInput"
                          type="text"
                          required
                          disabled={isSubmitting}
                          maxLength={48}
                          value={userGroup}
                          onChange={(e) => setUserGroup(e.target.value)}
                          placeholder="Ej: Grupo Sendero, Familia Rojas"
                          className="w-full bg-[#264032] border border-white/20 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-[#b9d72b]/50 focus:border-[#b9d72b] disabled:opacity-50"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2.5 pt-1">
                      <button
                        type="submit"
                        disabled={selectableCatalogCount === 0 || isSubmitting}
                        className="font-display w-full py-3.5 px-4 rounded-xl bg-[#b9d72b] hover:bg-[#c4e22e] active:scale-[0.98] text-[#111f16] font-extrabold text-xs sm:text-sm uppercase tracking-[0.08em] shadow-md shadow-black/25 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <CalendarCheck2 className="w-4 h-4" />
                        <span>
                          {isSubmitting
                            ? 'Guardando...'
                            : selectableCatalogCount > 0
                              ? 'Confirmar reserva'
                              : 'Sin stock disponible'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => setIsReserveOpen(false)}
                        className="font-display py-3.5 px-4 rounded-xl bg-[#264032] hover:bg-[#1f3529] active:scale-[0.98] border border-white/15 text-white/85 hover:text-white font-bold text-xs uppercase tracking-[0.06em] transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                </form>
              </section>
            </div>
          </div>

          {/* PANEL DESPLEGABLE 2: RESUMEN DE INVENTARIO */}
          <div className={`collapsible-panel ${isSummaryOpen ? 'is-open' : ''}`} aria-hidden={!isSummaryOpen}>
            <div className="collapsible-inner">
              <section className="bg-[#264032]/95 rounded-3xl shadow-xl shadow-black/30 p-4 sm:p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {catalog.map((cat) => {
                    const s = getItemStats(cat.id)
                    const safeTotal = cat.total > 0 ? cat.total : 1
                    return (
                      <div
                        key={cat.id}
                        className="bg-[#355543]/80 border border-white/12 rounded-2xl p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white truncate">{cat.name}</span>
                          <span className="text-[10px] font-semibold text-white/65 tabular-nums">
                            {s.disponible}/{cat.total} disp.
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-[#1b2e24] overflow-hidden flex">
                          <div
                            className="h-full bg-[#8fd14f] transition-all duration-300"
                            style={{ width: `${(s.disponible / safeTotal) * 100}%` }}
                          />
                          <div
                            className="h-full bg-[#f5b942] transition-all duration-300"
                            style={{ width: `${(s.reservado / safeTotal) * 100}%` }}
                          />
                          <div
                            className="h-full bg-[#4fb3d9] transition-all duration-300"
                            style={{ width: `${(s.enUso / safeTotal) * 100}%` }}
                          />
                        </div>
                        <div className="grid grid-cols-3 gap-1 text-[10px] font-semibold tabular-nums text-center">
                          <span className="text-[#8fd14f]">{s.disponible} disp.</span>
                          <span className="text-[#f5b942]">{s.reservado} res.</span>
                          <span className="text-[#4fb3d9]">{s.enUso} uso</span>
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="flex items-center justify-center gap-5 pt-2 border-t border-white/10 text-[11px] font-semibold text-white/75">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#8fd14f]" />
                    Disponible
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#f5b942]" />
                    Reservado
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#4fb3d9]" />
                    En uso
                  </span>
                </div>
              </section>
            </div>
          </div>

          {/* SECCIÓN INFERIOR: RESERVAS ACTUALES */}
          <section className="bg-[#264032]/95 rounded-3xl shadow-xl shadow-black/30 p-4 sm:p-5 lg:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-display flex items-center gap-2 text-xs sm:text-sm font-bold text-[#b9d72b] uppercase tracking-[0.09em]">
                <CalendarClock className="w-4 h-4" />
                <span>Reservas actuales</span>
                <span className="px-2 py-0.5 rounded-full bg-[#355543] border border-white/15 text-white text-[10px] font-bold tabular-nums">
                  {groupedReservations.length}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRefresh}
                  disabled={isRefreshing || isInitialLoading}
                  aria-label="Refrescar listado de reservas"
                  title="Refrescar listado"
                  className="font-display inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-xl bg-[#1d3226] hover:bg-[#355543] active:scale-95 border border-white/15 text-[11px] font-bold uppercase tracking-[0.05em] text-white/80 hover:text-[#b9d72b] transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-[#b9d72b]' : ''}`} />
                  <span className="hidden sm:inline">Refrescar</span>
                </button>

                {/* Interruptor Recuadros / Listado (solo PC >= 1024px) */}
                {isDesktop && (
                  <div
                    role="group"
                    aria-label="Formato de vista de reservas"
                    className="inline-flex items-center gap-1 bg-[#1d3226] p-1 rounded-xl border border-white/10"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('grid')
                        setCurrentPage(1)
                      }}
                      aria-pressed={viewMode === 'grid'}
                      className={
                        viewMode === 'grid'
                          ? 'font-display inline-flex items-center gap-1.5 py-1.5 px-2.5 rounded-lg text-[11px] font-bold uppercase tracking-[0.05em] bg-[#b9d72b] text-[#111f16] transition-all cursor-pointer'
                          : 'font-display inline-flex items-center gap-1.5 py-1.5 px-2.5 rounded-lg text-[11px] font-bold uppercase tracking-[0.05em] text-white/70 hover:text-white transition-all cursor-pointer'
                      }
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>Recuadros</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('list')
                        setCurrentPage(1)
                      }}
                      aria-pressed={viewMode === 'list'}
                      className={
                        viewMode === 'list'
                          ? 'font-display inline-flex items-center gap-1.5 py-1.5 px-2.5 rounded-lg text-[11px] font-bold uppercase tracking-[0.05em] bg-[#b9d72b] text-[#111f16] transition-all cursor-pointer'
                          : 'font-display inline-flex items-center gap-1.5 py-1.5 px-2.5 rounded-lg text-[11px] font-bold uppercase tracking-[0.05em] text-white/70 hover:text-white transition-all cursor-pointer'
                      }
                    >
                      <List className="w-3.5 h-3.5" />
                      <span>Listado</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2 text-[11px] text-white/80">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#f5b942]/15 border border-[#f5b942]/30 text-[#f5b942] font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#f5b942]" />
                  <span>{reservedCount}</span> reservadas
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#4fb3d9]/15 border border-[#4fb3d9]/30 text-[#4fb3d9] font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#4fb3d9]" />
                  <span>{inUseCount}</span> en uso
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5 bg-[#1d3226] p-1 rounded-xl border border-white/10 sm:w-auto sm:min-w-[260px]">
                {(
                  [
                    ['todas', 'Todas'],
                    ['reservado', 'Reservado'],
                    ['enUso', 'En uso'],
                  ] as [FilterType, string][]
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setActiveFilter(value)
                      setCurrentPage(1)
                    }}
                    className={
                      activeFilter === value
                        ? 'font-display py-1.5 px-2.5 rounded-lg text-[11px] font-bold uppercase tracking-[0.05em] bg-[#b9d72b] text-[#111f16] transition-all cursor-pointer'
                        : 'font-display py-1.5 px-2.5 rounded-lg text-[11px] font-bold uppercase tracking-[0.05em] text-white/70 hover:text-white transition-all cursor-pointer'
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              {isInitialLoading ? (
                <div className="py-10 flex items-center justify-center gap-2.5 rounded-2xl bg-[#1d3226]/70 border border-dashed border-white/15">
                  <Loader2 className="w-4 h-4 text-[#b9d72b] animate-spin" />
                  <p className="text-xs font-semibold text-white/75">Cargando...</p>
                </div>
              ) : filteredReservations.length === 0 ? (
                <div className="py-8 text-center rounded-2xl bg-[#1d3226]/70 border border-dashed border-white/15">
                  <p className="text-xs font-medium text-white/60">
                    No hay reservas en esta categoría.
                  </p>
                </div>
              ) : effectiveViewMode === 'list' ? (
                <div className="rounded-2xl bg-[#1d3226]/70 border border-white/10 overflow-hidden shadow-md shadow-black/20">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#182a20]/95 border-b border-white/10 font-display text-[10px] font-bold uppercase tracking-[0.08em] text-[#b9d72b]/85">
                          <th className="py-2.5 pl-4 pr-3 w-[112px]">Estado</th>
                          <th className="py-2.5 px-3">Artículos</th>
                          <th className="py-2.5 px-3 w-[170px] xl:w-[200px]">Usuario / Grupo</th>
                          <th className="py-2.5 px-3 w-[155px] xl:w-[185px]">Encargado</th>
                          <th className="py-2.5 px-3 w-[170px]">Fecha / Horario</th>
                          <th className="py-2.5 pl-3 pr-4 text-right w-[190px]">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {paginatedReservations.map((group) => {
                          const isReservado = group.status === 'reservado'
                          const resManager = (group.owner || '').trim()
                          const resUserGroup = (group.user || '').trim()
                          const isGroupBusy = Boolean(busyGroupIds[group.groupId])
                          const { dateLabel, timeLabel } = formatSchedule(
                            group.startTime,
                            group.endTime
                          )

                          return (
                            <tr
                              key={group.groupId}
                              className="bg-[#355543]/70 hover:bg-[#355543] transition-colors"
                            >
                              {/* Estado */}
                              <td className="py-2 pl-4 pr-3 align-middle whitespace-nowrap">
                                {isReservado ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-[0.05em] bg-[#f5b942]/20 text-[#f5b942] border border-[#f5b942]/40">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#f5b942]" />
                                    Reservado
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-[0.05em] bg-[#4fb3d9]/20 text-[#4fb3d9] border border-[#4fb3d9]/40">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#4fb3d9]" />
                                    En uso
                                  </span>
                                )}
                              </td>

                              {/* Artículos */}
                              <td className="py-2 px-3 align-middle">
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                                  {group.entries.map((entry) => (
                                    <span
                                      key={entry.id}
                                      className="text-xs font-semibold text-white leading-snug inline-flex items-center gap-1"
                                    >
                                      <span className="text-[#b9d72b] tabular-nums">
                                        {entry.qty} ×
                                      </span>
                                      <span>{getCatalogItem(entry.itemId).name}</span>
                                    </span>
                                  ))}
                                </div>
                              </td>

                              {/* Usuario / Grupo */}
                              <td className="py-2 px-3 align-middle max-w-[200px]">
                                {resUserGroup ? (
                                  <span className="text-xs text-white/85 flex items-center gap-1.5 truncate">
                                    <Users className="w-3 h-3 text-[#b9d72b] shrink-0" />
                                    <span className="truncate">{resUserGroup}</span>
                                  </span>
                                ) : (
                                  <span className="text-xs text-white/35">—</span>
                                )}
                              </td>

                              {/* Encargado */}
                              <td className="py-2 px-3 align-middle max-w-[185px]">
                                {resManager ? (
                                  <span className="text-xs text-white/80 flex items-center gap-1.5 truncate">
                                    <UserCheck className="w-3 h-3 text-[#b9d72b] shrink-0" />
                                    <span className="truncate">{resManager}</span>
                                  </span>
                                ) : (
                                  <span className="text-xs text-white/35">—</span>
                                )}
                              </td>

                              {/* Fecha / Horario */}
                              <td className="py-2 px-3 align-middle whitespace-nowrap">
                                <div className="flex flex-col gap-0.5">
                                  {dateLabel && (
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/75 tabular-nums">
                                      <Calendar className="w-3 h-3 text-[#b9d72b] shrink-0" />
                                      {dateLabel}
                                    </span>
                                  )}
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/95 tabular-nums">
                                    <Clock className="w-3.5 h-3.5 text-[#b9d72b] shrink-0" />
                                    {timeLabel}
                                  </span>
                                </div>
                              </td>

                              {/* Acciones */}
                              <td className="py-2 pl-3 pr-4 align-middle whitespace-nowrap text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  {isReservado && (
                                    <button
                                      type="button"
                                      disabled={isGroupBusy}
                                      onClick={() => handleMarkGroupAsInUse(group)}
                                      className="font-display inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg bg-[#4fb3d9]/20 hover:bg-[#4fb3d9]/30 border border-[#4fb3d9]/45 text-[#4fb3d9] text-[10px] font-bold uppercase tracking-[0.05em] transition-all active:scale-[0.98] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                                    >
                                      <Play className="w-3 h-3" />
                                      <span>{isGroupBusy ? 'Cargando...' : 'En uso'}</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={isGroupBusy}
                                    onClick={() => handleReturnGroupToAvailable(group)}
                                    className="font-display inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg bg-[#8fd14f]/20 hover:bg-[#8fd14f]/30 border border-[#8fd14f]/45 text-[#8fd14f] text-[10px] font-bold uppercase tracking-[0.05em] transition-all active:scale-[0.98] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>{isGroupBusy ? 'Cargando...' : 'Devolver'}</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                /* Vista en recuadros (máximo 4 recuadros por página) */
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3.5 items-stretch">
                  {paginatedReservations.map((group) => {
                    const isReservado = group.status === 'reservado'
                    const resManager = (group.owner || '').trim()
                    const resUserGroup = (group.user || '').trim()
                    const isGroupBusy = Boolean(busyGroupIds[group.groupId])
                    const { dateLabel, timeLabel } = formatSchedule(
                      group.startTime,
                      group.endTime
                    )

                    return (
                      <article
                        key={group.groupId}
                        className={`bg-[#355543] border ${
                          isReservado ? 'border-[#f5b942]/30' : 'border-[#4fb3d9]/30'
                        } rounded-2xl p-3.5 flex flex-col h-full gap-3 shadow-md shadow-black/20`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            {group.entries.length === 1 ? (
                              <h3 className="text-sm font-bold text-white leading-snug">
                                <span className="text-[#b9d72b] tabular-nums">
                                  {group.entries[0].qty} ×
                                </span>{' '}
                                {getCatalogItem(group.entries[0].itemId).name}
                              </h3>
                            ) : (
                              <div className="space-y-1.5">
                                <span className="block text-[10px] font-bold uppercase tracking-[0.06em] text-[#b9d72b]/90">
                                  {group.entries.length} artículos en esta reserva
                                </span>
                                <ul className="space-y-1">
                                  {group.entries.map((entry) => (
                                    <li
                                      key={entry.id}
                                      className="text-sm font-bold text-white leading-snug flex items-baseline gap-1.5"
                                    >
                                      <span className="w-1.5 h-1.5 rounded-full bg-[#b9d72b] shrink-0 translate-y-[-1px]" />
                                      <span className="truncate">
                                        <span className="text-[#b9d72b] tabular-nums">
                                          {entry.qty} ×
                                        </span>{' '}
                                        {getCatalogItem(entry.itemId).name}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {(resUserGroup || resManager) && (
                              <div className="mt-1.5 space-y-0.5">
                                {resUserGroup && (
                                  <p className="text-xs text-white/80 flex items-center gap-1.5 truncate">
                                    <Users className="w-3 h-3 text-[#b9d72b] shrink-0" />
                                    <span className="truncate">{resUserGroup}</span>
                                  </p>
                                )}
                                {resManager && (
                                  <p className="text-[11px] text-white/65 flex items-center gap-1.5 truncate">
                                    <UserCheck className="w-3 h-3 text-[#b9d72b]/85 shrink-0" />
                                    <span className="truncate">Enc: {resManager}</span>
                                  </p>
                                )}
                              </div>
                            )}
                          </div>

                          {isReservado ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-[0.05em] bg-[#f5b942]/20 text-[#f5b942] border border-[#f5b942]/40 shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#f5b942]" />
                              Reservado
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-[0.05em] bg-[#4fb3d9]/20 text-[#4fb3d9] border border-[#4fb3d9]/40 shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#4fb3d9]" />
                              En uso
                            </span>
                          )}
                        </div>

                        <div className="mt-auto pt-2 space-y-3">
                          <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 px-2.5 py-1.5 rounded-xl bg-[#264032] border border-white/15 text-xs font-semibold text-white tabular-nums w-fit">
                            {dateLabel && (
                              <>
                                <span className="inline-flex items-center gap-1.5 text-white/90">
                                  <Calendar className="w-3.5 h-3.5 text-[#b9d72b] shrink-0" />
                                  {dateLabel}
                                </span>
                                <span className="h-3.5 w-px bg-white/20" aria-hidden="true" />
                              </>
                            )}
                            <span className="inline-flex items-center gap-1.5 text-white">
                              <Clock className="w-3.5 h-3.5 text-[#b9d72b] shrink-0" />
                              {timeLabel}
                            </span>
                          </div>

                          <div className={`grid ${isReservado ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
                            {isReservado && (
                              <button
                                type="button"
                                disabled={isGroupBusy}
                                onClick={() => handleMarkGroupAsInUse(group)}
                                className="font-display inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#4fb3d9]/20 hover:bg-[#4fb3d9]/30 border border-[#4fb3d9]/45 text-[#4fb3d9] text-[11px] font-bold uppercase tracking-[0.05em] transition-all active:scale-[0.98] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                <Play className="w-3.5 h-3.5" />
                                <span>{isGroupBusy ? 'Cargando...' : 'En uso'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isGroupBusy}
                              onClick={() => handleReturnGroupToAvailable(group)}
                              className="font-display inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#8fd14f]/20 hover:bg-[#8fd14f]/30 border border-[#8fd14f]/45 text-[#8fd14f] text-[11px] font-bold uppercase tracking-[0.05em] transition-all active:scale-[0.98] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{isGroupBusy ? 'Cargando...' : 'Devolver'}</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Paginación */}
            {!isInitialLoading && filteredReservations.length > itemsPerPage && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                <span className="text-[11px] font-medium text-white/65 tabular-nums">
                  Página <strong className="text-white">{safePage}</strong> de{' '}
                  <strong className="text-white">{totalPages}</strong> ·{' '}
                  {filteredReservations.length}{' '}
                  {filteredReservations.length === 1 ? 'reserva' : 'reservas'}
                </span>

                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    aria-label="Página anterior"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#1d3226] hover:bg-[#355543] border border-white/15 text-white/85 hover:text-[#b9d72b] transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((page) => (
                    <button
                      key={page}
                      type="button"
                      onClick={() => setCurrentPage(page)}
                      aria-current={page === safePage ? 'page' : undefined}
                      className={
                        page === safePage
                          ? 'font-display min-w-[32px] h-8 px-2 rounded-lg bg-[#b9d72b] text-[#111f16] text-xs font-extrabold tabular-nums transition-all cursor-pointer'
                          : 'font-display min-w-[32px] h-8 px-2 rounded-lg bg-[#1d3226] hover:bg-[#355543] border border-white/15 text-white/75 hover:text-white text-xs font-bold tabular-nums transition-all cursor-pointer'
                      }
                    >
                      {page}
                    </button>
                  ))}

                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    aria-label="Página siguiente"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#1d3226] hover:bg-[#355543] border border-white/15 text-white/85 hover:text-[#b9d72b] transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Indicador de carga o Toast centrado */}
      {(loadingMessage || toast) && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-0 right-0 w-full z-50 pointer-events-none flex justify-center px-4"
        >
          {loadingMessage ? (
            <div className="pointer-events-auto inline-flex items-center justify-center gap-2 max-w-[calc(100vw-2rem)] sm:max-w-xl px-4 py-2.5 rounded-2xl sm:rounded-full text-xs sm:text-sm font-semibold text-center shadow-xl shadow-black/40 bg-[#1d3226] border border-[#b9d72b]/45 text-[#b9d72b]">
              <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
              <span>{loadingMessage}</span>
            </div>
          ) : (
            toast && (
              <div
                key={toast.id}
                className={`pointer-events-auto inline-flex items-center justify-center gap-2 max-w-[calc(100vw-2rem)] sm:max-w-xl px-4 py-2.5 rounded-2xl sm:rounded-full text-xs sm:text-sm font-semibold text-center shadow-xl shadow-black/40 ${toastStyles[toast.type]}`}
              >
                {renderToastIcon(toast.type)}
                <span className="break-words">{toast.message}</span>
              </div>
            )
          )}
        </div>
      )}
    </div>
  )
}