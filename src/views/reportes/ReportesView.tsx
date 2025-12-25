// src/views/reportes/ReportsView.tsx
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
    FileText,
    CalendarClock,
    BusFront,
    Download,
    Users,
    UserX,
    RefreshCw,
    Braces,
    Copy,
} from "lucide-react";

import {
    downloadPaidPassengersPdf,
    downloadPaidPassengersXlsx,
    downloadPaidPassengersDocx,
    downloadMinorsPdf,
    downloadMinorsXlsx,
    downloadMinorsDocx,
    downloadPresentNotBoardedPdf,
    downloadPresentNotBoardedXlsx,
    downloadPresentNotBoardedDocx,
    downloadBoardingManifestPdf,
    downloadBoardingManifestXlsx,
    downloadBoardingManifestDocx,

    // ✅ JSON fetchers (asegúrate que existan/exporten en ../../services/reports)
    fetchPaidPassengersJson,
    fetchMinorsJson,
    fetchPresentNotBoardedJson,
    fetchBoardingManifestJson,
} from "../../services/reports";

import { api, type ApiError } from "../../services/api";
import { listDeparturesByDateLite } from "../../services/departures";

/* ------------------------------ types ------------------------------ */
type Id = string | number;
type BusLite = { id: Id; code: string; model?: string };
type ReportType = "paid" | "minors" | "pnb" | "manifest";

type DepLite = {
    id: Id;
    label: string;
    status: string;
    scheduled_at?: string;
    bus_code?: string;
};

type JsonEnvelope = {
    type: string;
    total: number;
    rows: any[];
    [k: string]: any;
};

/* ------------------------------ ui bits ------------------------------ */
const Spinner = () => (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24">
        <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
        />
        <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z"
        />
    </svg>
);

/* ----------------------------- helpers ----------------------------- */
function isValidISO(d?: string) {
    if (!d) return false;
    return /^\d{4}-\d{2}-\d{2}$/.test(d);
}

async function fetchBusesLite(): Promise<BusLite[]> {
    const data = await api.get<any>("/catalog/buses/?page_size=500&ordering=code");
    const arr = Array.isArray(data) ? data : data?.results ?? [];
    return arr.map((b: any) => ({ id: b.id, code: b.code, model: b.model }));
}

function errMsg(e: unknown, fallback: string) {
    const ae = e as ApiError;
    return ae?.data?.["detail"] || ae?.message || fallback;
}

function toColumnsFromRows(rows: any[]): string[] {
    if (!rows?.length) return [];
    const first = rows[0] ?? {};
    return Object.keys(first);
}

function cellVal(v: any) {
    if (v === null || v === undefined) return "—";
    if (typeof v === "object") return JSON.stringify(v);
    return String(v);
}

function pickCompactPairs(row: any, maxPairs = 7): Array<[string, any]> {
    const entries = Object.entries(row ?? {});
    // prioriza campos comunes si existen
    const preferred = [
        "passenger",
        "minor_full_name",
        "doc",
        "minor_doc",
        "seat",
        "deck",
        "bus",
        "origin",
        "destination",
        "attendance_state",
        "presented_at",
        "boarded_at",
        "departure_datetime",
    ];

    const sorted = [
        ...preferred
            .filter((k) => k in (row ?? {}))
            .map((k) => [k, (row ?? {})[k]] as [string, any]),
        ...entries.filter(([k]) => !preferred.includes(k)) as Array<[string, any]>,
    ];

    const seen = new Set<string>();
    const out: Array<[string, any]> = [];
    for (const [k, v] of sorted) {
        if (seen.has(k)) continue;
        seen.add(k);
        out.push([k, v]);
        if (out.length >= maxPairs) break;
    }
    return out;
}

/* =============================== VIEW =============================== */
export default function ReportsView() {
    const [loadingPdf, setLoadingPdf] = useState(false);
    const [loadingXlsx, setLoadingXlsx] = useState(false);
    const [loadingDocx, setLoadingDocx] = useState(false);

    const [buses, setBuses] = useState<BusLite[]>([]);
    const [fetchingBuses, setFetchingBuses] = useState(true);

    // filtros
    const [reportType, setReportType] = useState<ReportType>("paid");
    const [date, setDate] = useState<string>("");
    const [busCode, setBusCode] = useState<string>("");

    // selector de salidas (para manifiesto)
    const [depsAll, setDepsAll] = useState<DepLite[]>([]);
    const [loadingDeps, setLoadingDeps] = useState(false);
    const [depId, setDepId] = useState<string>("");

    // JSON preview
    const [jsonOpen, setJsonOpen] = useState(true);
    const [jsonLoading, setJsonLoading] = useState(false);
    const [jsonData, setJsonData] = useState<JsonEnvelope | null>(null);
    const [jsonError, setJsonError] = useState<string | null>(null);
    const lastJsonKeyRef = useRef<string>("");

    // opciones (ya vienen filtradas por fecha)
    const depOptionsForDate = useMemo(() => depsAll, [depsAll]);

    // buses
    useEffect(() => {
        (async () => {
            try {
                setFetchingBuses(true);
                const bs = await fetchBusesLite();
                setBuses(bs);
            } catch (e: any) {
                toast.error(errMsg(e, "No se pudieron cargar buses."));
            } finally {
                setFetchingBuses(false);
            }
        })();
    }, []);

    // refetch de salidas cuando cambia la fecha (todas las del día local)
    useEffect(() => {
        (async () => {
            try {
                setLoadingDeps(true);
                if (isValidISO(date)) {
                    const opts: DepLite[] = await listDeparturesByDateLite(date, 500);
                    setDepsAll(opts);
                    if (opts.length === 0) toast.message("No hay salidas para la fecha seleccionada.");
                } else {
                    setDepsAll([]);
                    setDepId("");
                }
            } catch (e: any) {
                toast.error(errMsg(e, "No se pudieron cargar salidas para la fecha."));
            } finally {
                setLoadingDeps(false);
            }
        })();
    }, [date]);

    // validaciones por tipo
    const canRequest = useMemo(() => {
        if (reportType === "manifest") {
            return isValidISO(date) && !!depId.trim();
        }
        if (!isValidISO(date)) return false;
        if (reportType === "paid") return !!busCode.trim();
        return true; // minors / pnb: bus opcional
    }, [date, busCode, reportType, depId]);

    // ✅ JSON disponible para: paid, minors, pnb, manifest
    const jsonSupported = useMemo(() => {
        return reportType === "paid" || reportType === "minors" || reportType === "pnb" || reportType === "manifest";
    }, [reportType]);

    const canFetchJson = useMemo(() => {
        if (!jsonSupported) return false;
        if (reportType === "paid") return isValidISO(date) && !!busCode.trim();
        if (reportType === "minors") return isValidISO(date); // bus opcional
        if (reportType === "pnb") return isValidISO(date);    // bus opcional
        if (reportType === "manifest") return !!depId.trim();  // endpoint usa departure_id
        return false;
    }, [jsonSupported, reportType, date, busCode, depId]);

    // limpiar JSON cuando cambian filtros/tipo
    useEffect(() => {
        setJsonError(null);
        setJsonData(null);
        lastJsonKeyRef.current = "";
    }, [reportType]);

    // auto-fetch JSON cuando hay filtros válidos (con mini debounce)
    useEffect(() => {
        if (!jsonOpen) return;
        if (!canFetchJson) {
            setJsonData(null);
            setJsonError(null);
            lastJsonKeyRef.current = "";
            return;
        }

        const key =
            reportType === "paid"
                ? `paid|${date}|${busCode.trim()}`
                : reportType === "minors"
                    ? `minors|${date}|${busCode.trim() || "ALL"}`
                    : reportType === "pnb"
                        ? `pnb|${date}|${busCode.trim() || "ALL"}`
                        : `manifest|${depId.trim()}`;

        if (lastJsonKeyRef.current === key) return;

        const t = setTimeout(() => {
            void fetchJsonNow(key);
        }, 250);

        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [jsonOpen, canFetchJson, reportType, date, busCode, depId]);

    async function fetchJsonNow(key?: string) {
        if (!canFetchJson) {
            toast.info("Completa los filtros para ver el JSON.");
            return;
        }
        try {
            setJsonLoading(true);
            setJsonError(null);

            let data: JsonEnvelope;

            if (reportType === "paid") {
                data = await fetchPaidPassengersJson({ date, bus: busCode.trim() });
            } else if (reportType === "minors") {
                const bus = busCode.trim() || undefined;
                data = await fetchMinorsJson({ date, bus });
            } else if (reportType === "pnb") {
                const bus = busCode.trim() || undefined;
                data = await fetchPresentNotBoardedJson({ date, bus });
            } else {
                const dep = depId.trim();
                data = await fetchBoardingManifestJson({ departureId: dep });
            }

            setJsonData(data);
            lastJsonKeyRef.current = key ?? lastJsonKeyRef.current;
        } catch (e: any) {
            const msg = errMsg(e, "No se pudo cargar el JSON.");
            setJsonError(msg);
            setJsonData(null);
            toast.error(msg);
        } finally {
            setJsonLoading(false);
        }
    }

    async function copyJson() {
        if (!jsonData) return;
        try {
            await navigator.clipboard.writeText(JSON.stringify(jsonData, null, 2));
            toast.success("JSON copiado al portapapeles.");
        } catch {
            toast.error("No se pudo copiar el JSON.");
        }
    }

    async function onDownloadPdf() {
        if (!canRequest) {
            toast.info(
                reportType === "paid"
                    ? "Completa fecha y código de bus."
                    : reportType === "manifest"
                        ? "Selecciona la fecha y una salida."
                        : "Completa la fecha (el bus es opcional)."
            );
            return;
        }
        setLoadingPdf(true);
        try {
            if (reportType === "paid") {
                const bus = busCode.trim();
                await downloadPaidPassengersPdf(
                    { date, bus },
                    { filename: `pasajeros_pagantes_${date}_${bus}.pdf` }
                );
            } else if (reportType === "minors") {
                const bus = busCode.trim() || undefined;
                await downloadMinorsPdf(
                    { date, bus },
                    { filename: `menores_${date}_${bus ?? "ALL"}.pdf` }
                );
            } else if (reportType === "pnb") {
                const bus = busCode.trim() || undefined;
                await downloadPresentNotBoardedPdf(
                    { date, bus },
                    { filename: `presentes_sin_embarcar_${date}_${bus ?? "ALL"}.pdf` }
                );
            } else {
                const dep = depId.trim();
                await downloadBoardingManifestPdf(
                    { departureId: dep },
                    { filename: `manifiesto_salida_${dep}.pdf` }
                );
            }
            toast.success("Descarga de PDF iniciada.");
        } catch (e: any) {
            toast.error(errMsg(e, "No se pudo descargar el PDF."));
        } finally {
            setLoadingPdf(false);
        }
    }

    async function onDownloadXlsx() {
        if (!canRequest) {
            toast.info(
                reportType === "paid"
                    ? "Completa fecha y código de bus."
                    : reportType === "manifest"
                        ? "Selecciona la fecha y una salida."
                        : "Completa la fecha (el bus es opcional)."
            );
            return;
        }
        setLoadingXlsx(true);
        try {
            if (reportType === "paid") {
                const bus = busCode.trim();
                await downloadPaidPassengersXlsx(
                    { date, bus },
                    { filename: `pasajeros_pagantes_${date}_${bus}.xlsx` }
                );
            } else if (reportType === "minors") {
                const bus = busCode.trim() || undefined;
                await downloadMinorsXlsx(
                    { date, bus },
                    { filename: `menores_${date}_${bus ?? "ALL"}.xlsx` }
                );
            } else if (reportType === "pnb") {
                const bus = busCode.trim() || undefined;
                await downloadPresentNotBoardedXlsx(
                    { date, bus },
                    { filename: `presentes_sin_embarcar_${date}_${bus ?? "ALL"}.xlsx` }
                );
            } else {
                const dep = depId.trim();
                await downloadBoardingManifestXlsx(
                    { departureId: dep },
                    { filename: `manifiesto_salida_${dep}.xlsx` }
                );
            }
            toast.success("Descarga de Excel iniciada.");
        } catch (e: any) {
            toast.error(errMsg(e, "No se pudo descargar el Excel."));
        } finally {
            setLoadingXlsx(false);
        }
    }

    async function onDownloadDocx() {
        if (!canRequest) {
            toast.info(
                reportType === "manifest"
                    ? "Selecciona la fecha y una salida."
                    : reportType === "paid"
                        ? "Completa fecha y código de bus."
                        : "Completa la fecha (el bus es opcional)."
            );
            return;
        }
        setLoadingDocx(true);
        try {
            if (reportType === "paid") {
                const bus = busCode.trim();
                await downloadPaidPassengersDocx(
                    { date, bus },
                    { filename: `pasajeros_pagantes_${date}_${bus}.docx` }
                );
            } else if (reportType === "minors") {
                const bus = busCode.trim() || undefined;
                await downloadMinorsDocx(
                    { date, bus },
                    { filename: `menores_${date}_${bus ?? "ALL"}.docx` }
                );
            } else if (reportType === "pnb") {
                const bus = busCode.trim() || undefined;
                await downloadPresentNotBoardedDocx(
                    { date, bus },
                    { filename: `presentes_sin_embarcar_${date}_${bus ?? "ALL"}.docx` }
                );
            } else {
                const dep = depId.trim();
                await downloadBoardingManifestDocx(
                    { departureId: dep },
                    { filename: `manifiesto_salida_${dep}.docx` }
                );
            }
            toast.success("Descarga de Word iniciada.");
        } catch (e: any) {
            toast.error(errMsg(e, "No se pudo descargar el Word."));
        } finally {
            setLoadingDocx(false);
        }
    }

    const headerTitle =
        reportType === "paid"
            ? "Reportes de ventas"
            : reportType === "minors"
                ? "Reportes de menores"
                : reportType === "pnb"
                    ? "Presentes que NO abordaron"
                    : "Manifiesto (visado)";

    const headerSubtitle =
        reportType === "paid"
            ? "Pasajeros pagantes por fecha y bus"
            : reportType === "minors"
                ? "Menores viajantes por fecha (bus opcional)"
                : reportType === "pnb"
                    ? "Asistieron pero no abordaron (fecha; bus opcional)"
                    : "Listado por salida para visado antes de partir";

    const columns = useMemo(() => toColumnsFromRows(jsonData?.rows ?? []), [jsonData]);
    const totalRows = jsonData?.total ?? (jsonData?.rows?.length ?? 0);

    return (
        <div className="mt-6">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
                <div className="flex items-center gap-2">
                    <div className="rounded-2xl border bg-white p-2 shadow-sm">
                        {reportType === "paid" ? (
                            <FileText className="h-5 w-5" />
                        ) : reportType === "minors" ? (
                            <Users className="h-5 w-5" />
                        ) : reportType === "pnb" ? (
                            <UserX className="h-5 w-5" />
                        ) : (
                            <FileText className="h-5 w-5" />
                        )}
                    </div>
                    <div>
                        <h2 className="text-lg font-semibold">{headerTitle}</h2>
                        <p className="text-sm text-gray-600">{headerSubtitle}</p>
                    </div>
                </div>
            </div>

            {/* Selector de tipo de reporte */}
            <div className="mt-4 rounded-2xl border p-3">
                <label className="text-xs text-gray-600">Tipo de reporte</label>
                <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 sm:max-w-3xl">
                    <button
                        type="button"
                        onClick={() => setReportType("paid")}
                        className={`rounded-xl border px-3 py-2 text-sm ${
                            reportType === "paid" ? "bg-black text-white" : "hover:bg-gray-50"
                        }`}
                    >
                        Pagantes
                    </button>
                    <button
                        type="button"
                        onClick={() => setReportType("minors")}
                        className={`rounded-xl border px-3 py-2 text-sm ${
                            reportType === "minors" ? "bg-black text-white" : "hover:bg-gray-50"
                        }`}
                    >
                        Menores
                    </button>
                    <button
                        type="button"
                        onClick={() => setReportType("pnb")}
                        className={`rounded-xl border px-3 py-2 text-sm ${
                            reportType === "pnb" ? "bg-black text-white" : "hover:bg-gray-50"
                        }`}
                    >
                        Presentes sin embarcar
                    </button>
                    <button
                        type="button"
                        onClick={() => setReportType("manifest")}
                        className={`rounded-xl border px-3 py-2 text-sm ${
                            reportType === "manifest" ? "bg-black text-white" : "hover:bg-gray-50"
                        }`}
                    >
                        Manifiesto (por salida)
                    </button>
                </div>
            </div>

            {/* Filtros */}
            <div className="mt-4 rounded-2xl border p-4">
                {reportType === "manifest" ? (
                    <div className="grid gap-4 md:grid-cols-2">
                        {/* Fecha (para filtrar salidas) */}
                        <div className="rounded-xl border p-3">
                            <div className="flex items-center gap-2">
                                <CalendarClock className="h-4 w-4 text-gray-500" />
                                <span className="text-sm font-medium">Fecha</span>
                            </div>
                            <div className="mt-3">
                                <label className="text-xs text-gray-600">Fecha (YYYY-MM-DD)</label>
                                <input
                                    type="date"
                                    value={date}
                                    onChange={(e) => {
                                        setDate(e.target.value);
                                        setDepId("");
                                    }}
                                    className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                                />
                            </div>
                        </div>

                        {/* Select de salidas para esa fecha */}
                        <div className="rounded-xl border p-3">
                            <div className="flex items-center gap-2">
                                <FileText className="h-4 w-4 text-gray-500" />
                                <span className="text-sm font-medium">Salida</span>
                            </div>
                            <div className="mt-3">
                                <label className="text-xs text-gray-600">Elegir por fecha y hora</label>
                                <select
                                    value={depId}
                                    onChange={(e) => setDepId(e.target.value)}
                                    className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                                    disabled={!isValidISO(date) || loadingDeps}
                                >
                                    <option value="">
                                        {!isValidISO(date)
                                            ? "(Selecciona fecha primero)"
                                            : loadingDeps
                                                ? "Cargando…"
                                                : "(Seleccionar salida)"}
                                    </option>
                                    {depOptionsForDate.map((o) => (
                                        <option key={String(o.id)} value={String(o.id)}>
                                            {o.label}
                                        </option>
                                    ))}
                                </select>
                                {depId && (
                                    <p className="mt-1 text-[11px] text-gray-500">
                                        Seleccionado: {depOptionsForDate.find((o) => String(o.id) === String(depId))?.label}
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="grid gap-4 md:grid-cols-2">
                        {/* Fecha */}
                        <div className="rounded-xl border p-3">
                            <div className="flex items-center gap-2">
                                <CalendarClock className="h-4 w-4 text-gray-500" />
                                <span className="text-sm font-medium">Fecha</span>
                            </div>
                            <div className="mt-3">
                                <label className="text-xs text-gray-600">Fecha (YYYY-MM-DD)</label>
                                <input
                                    type="date"
                                    value={date}
                                    onChange={(e) => setDate(e.target.value)}
                                    className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                                />
                            </div>
                        </div>

                        {/* Bus */}
                        <div className="rounded-xl border p-3">
                            <div className="flex items-center gap-2">
                                <BusFront className="h-4 w-4 text-gray-500" />
                                <span className="text-sm font-medium">
                  Bus (por código){reportType === "paid" ? "" : " — opcional"}
                </span>
                            </div>

                            <div className="mt-2 grid gap-3 sm:grid-cols-2">
                                <div>
                                    <label className="text-xs text-gray-600">Elegir de la lista</label>
                                    <select
                                        className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                                        value={busCode}
                                        onChange={(e) => setBusCode(e.target.value)}
                                    >
                                        <option value="">{reportType === "paid" ? "(Seleccionar)" : "(Todos los buses)"}</option>
                                        {fetchingBuses ? (
                                            <option value="" disabled>
                                                Cargando…
                                            </option>
                                        ) : (
                                            buses.map((b) => (
                                                <option key={String(b.id)} value={b.code}>
                                                    {b.code}
                                                    {b.model ? ` · ${b.model}` : ""}
                                                </option>
                                            ))
                                        )}
                                    </select>
                                </div>

                                <div>
                                    <label className="text-xs text-gray-600">
                                        {reportType === "paid" ? "O escribir código" : "Escribir código (opcional)"}
                                    </label>
                                    <input
                                        className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                                        placeholder={reportType === "paid" ? "Ej: BUS-32" : "Ej: BUS-32 (opcional)"}
                                        value={busCode}
                                        onChange={(e) => setBusCode(e.target.value)}
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Acciones */}
                <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                    <div className="grid gap-3 sm:grid-cols-3">
                        <button
                            type="button"
                            disabled={!canRequest || loadingPdf}
                            onClick={onDownloadPdf}
                            className="inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm hover:bg-black hover:text-white disabled:opacity-50"
                        >
                            {loadingPdf ? <Spinner /> : <Download className="h-4 w-4" />}
                            Descargar PDF
                        </button>

                        <button
                            type="button"
                            disabled={!canRequest || loadingXlsx}
                            onClick={onDownloadXlsx}
                            className="inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm hover:bg-black hover:text-white disabled:opacity-50"
                        >
                            {loadingXlsx ? <Spinner /> : <Download className="h-4 w-4" />}
                            Descargar Excel
                        </button>

                        <button
                            type="button"
                            disabled={!canRequest || loadingDocx}
                            onClick={onDownloadDocx}
                            className="inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm hover:bg-black hover:text-white disabled:opacity-50"
                            title={
                                reportType === "paid"
                                    ? "Descargar Word de pagantes"
                                    : reportType === "minors"
                                        ? "Descargar Word de menores"
                                        : reportType === "pnb"
                                            ? "Descargar Word de presentes sin embarcar"
                                            : "Descargar Word del manifiesto"
                            }
                        >
                            {loadingDocx ? <Spinner /> : <Download className="h-4 w-4" />}
                            Descargar Word
                        </button>
                    </div>
                </div>
            </div>

            {/* JSON PREVIEW (RESPONSIVE) */}
            <div className="mt-4 rounded-2xl border p-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <div className="rounded-xl border bg-white p-2">
                            <Braces className="h-4 w-4" />
                        </div>
                        <div>
                            <p className="text-sm font-semibold">Vista previa (JSON)</p>
                            <p className="text-xs text-gray-600">
                                Se actualiza al cambiar los filtros.
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                        <button
                            type="button"
                            onClick={() => setJsonOpen((v) => !v)}
                            className="rounded-xl border px-3 py-2 text-xs hover:bg-gray-50"
                        >
                            {jsonOpen ? "Ocultar" : "Mostrar"}
                        </button>

                        <button
                            type="button"
                            disabled={!canFetchJson || jsonLoading}
                            onClick={() => void fetchJsonNow()}
                            className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs hover:bg-gray-50 disabled:opacity-50"
                            title="Refrescar JSON"
                        >
                            {jsonLoading ? <Spinner /> : <RefreshCw className="h-4 w-4" />}
                            Refrescar
                        </button>

                        <button
                            type="button"
                            disabled={!jsonData}
                            onClick={() => void copyJson()}
                            className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs hover:bg-gray-50 disabled:opacity-50"
                            title="Copiar JSON"
                        >
                            <Copy className="h-4 w-4" />
                            Copiar
                        </button>
                    </div>
                </div>

                {jsonOpen && (
                    <div className="mt-3">
                        {!canFetchJson ? (
                            <div className="rounded-xl border bg-gray-50 p-3 text-sm text-gray-700">
                                {reportType === "paid"
                                    ? "Selecciona fecha y bus para ver el JSON."
                                    : reportType === "manifest"
                                        ? "Selecciona una salida para ver el JSON."
                                        : "Selecciona fecha (el bus es opcional) para ver el JSON."}
                            </div>
                        ) : jsonLoading ? (
                            <div className="rounded-xl border bg-gray-50 p-3 text-sm text-gray-700 flex items-center gap-2">
                                <Spinner /> Cargando JSON…
                            </div>
                        ) : jsonError ? (
                            <div className="rounded-xl border bg-red-50 p-3 text-sm text-red-700">
                                {jsonError}
                            </div>
                        ) : jsonData ? (
                            <div className="space-y-3">
                                {/* meta */}
                                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl border bg-white p-3">
                                    <div className="text-sm break-words">
                                        <span className="font-semibold">Tipo:</span> {jsonData.type}
                                        {jsonData.date ? (
                                            <>
                                                {" "}
                                                · <span className="font-semibold">Fecha:</span> {jsonData.date}
                                            </>
                                        ) : null}
                                        {jsonData.bus ? (
                                            <>
                                                {" "}
                                                · <span className="font-semibold">Bus:</span> {jsonData.bus}
                                            </>
                                        ) : null}
                                        {jsonData.departure_id ? (
                                            <>
                                                {" "}
                                                · <span className="font-semibold">Salida:</span> {jsonData.departure_id}
                                            </>
                                        ) : null}
                                    </div>
                                    <div className="text-sm">
                                        <span className="font-semibold">Total:</span> {totalRows}
                                    </div>
                                </div>

                                {/* ✅ Mobile: cards */}
                                <div className="sm:hidden space-y-2">
                                    {(jsonData.rows ?? []).slice(0, 80).map((r, idx) => {
                                        const pairs = pickCompactPairs(r, 8);
                                        return (
                                            <div key={idx} className="rounded-xl border bg-white p-3">
                                                <div className="grid gap-1">
                                                    {pairs.map(([k, v]) => (
                                                        <div key={k} className="flex items-start justify-between gap-3">
                                                            <span className="text-[11px] text-gray-500 shrink-0">{k}</span>
                                                            <span className="text-[12px] text-gray-900 text-right break-words">
                                {cellVal(v)}
                              </span>
                                                        </div>
                                                    ))}
                                                </div>

                                                <details className="mt-2">
                                                    <summary className="cursor-pointer text-[12px] font-medium text-gray-700">
                                                        Ver más
                                                    </summary>
                                                    <pre className="mt-2 text-[11px] overflow-auto max-h-[220px] rounded-lg bg-gray-50 p-3">
                            {JSON.stringify(r, null, 2)}
                          </pre>
                                                </details>
                                            </div>
                                        );
                                    })}
                                    {(jsonData.rows ?? []).length > 80 && (
                                        <div className="rounded-xl border bg-gray-50 px-3 py-2 text-[11px] text-gray-600">
                                            Mostrando 80 filas (hay {jsonData.rows.length} en total). En desktop se ve como tabla.
                                        </div>
                                    )}
                                </div>

                                {/* ✅ Desktop/tablet: table */}
                                <div className="hidden sm:block rounded-xl border overflow-hidden">
                                    <div className="max-h-[420px] overflow-auto">
                                        <table className="min-w-full text-sm">
                                            <thead className="sticky top-0 bg-gray-100">
                                            <tr>
                                                {columns.length ? (
                                                    columns.map((c) => (
                                                        <th
                                                            key={c}
                                                            className="px-3 py-2 text-left font-semibold whitespace-nowrap"
                                                        >
                                                            {c}
                                                        </th>
                                                    ))
                                                ) : (
                                                    <th className="px-3 py-2 text-left font-semibold">Sin columnas</th>
                                                )}
                                            </tr>
                                            </thead>
                                            <tbody>
                                            {(jsonData.rows ?? []).slice(0, 500).map((r, idx) => (
                                                <tr key={idx} className="border-t">
                                                    {columns.map((c) => (
                                                        <td key={c} className="px-3 py-2 whitespace-nowrap">
                                                            {cellVal(r?.[c])}
                                                        </td>
                                                    ))}
                                                </tr>
                                            ))}
                                            {(!jsonData.rows || jsonData.rows.length === 0) && (
                                                <tr>
                                                    <td
                                                        className="px-3 py-3 text-gray-600"
                                                        colSpan={Math.max(columns.length, 1)}
                                                    >
                                                        No hay registros para estos filtros.
                                                    </td>
                                                </tr>
                                            )}
                                            </tbody>
                                        </table>
                                    </div>

                                    {(jsonData.rows ?? []).length > 500 && (
                                        <div className="border-t bg-gray-50 px-3 py-2 text-xs text-gray-600">
                                            Mostrando 500 filas (hay {jsonData.rows.length} en total).
                                        </div>
                                    )}
                                </div>

                                {/* raw json collapsible */}
                                <details className="rounded-xl border bg-white p-3">
                                    <summary className="cursor-pointer text-sm font-semibold">Ver JSON crudo</summary>
                                    <pre className="mt-2 text-xs overflow-auto max-h-[260px] rounded-lg bg-gray-50 p-3">
                    {JSON.stringify(jsonData, null, 2)}
                  </pre>
                                </details>
                            </div>
                        ) : (
                            <div className="rounded-xl border bg-gray-50 p-3 text-sm text-gray-700">
                                No hay datos todavía.
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Ayuda breve */}
            <div className="mt-3 text-xs text-gray-600">
                <ul className="list-disc pl-5 space-y-1">
                    <li>
                        {reportType === "paid" ? (
                            <>
                                El backend requiere <b>fecha</b> y <b>código de bus</b>.
                            </>
                        ) : reportType === "minors" ? (
                            <>
                                El backend requiere <b>fecha</b>. El <b>bus</b> es <i>opcional</i>.
                            </>
                        ) : reportType === "pnb" ? (
                            <>
                                El backend requiere <b>fecha</b>. El <b>bus</b> es <i>opcional</i> (presentes sin embarcar).
                            </>
                        ) : (
                            <>El manifiesto se genera por <b>fecha</b> + <b>salida</b> seleccionada.</>
                        )}
                    </li>
                    <li>
                        <b>Descargar PDF</b>, <b>Excel</b> y <b>Word</b> guardan archivos localmente (Blob).
                    </li>
                    <li>
                        En móvil, el JSON se muestra en <b>tarjetas</b>. En desktop, en <b>tabla</b>.
                    </li>
                </ul>
            </div>
        </div>
    );
}
