// services/paidPassengersReport.ts
import { api } from "./api";

/* ======================================================
   TIPOS
   ====================================================== */

export type PayingPassengersRequest = {
    date: string; // YYYY-MM-DD
    bus: string;
};

export type MinorsReportRequest = {
    date: string;
    bus?: string;
};

export type PresentNotBoardedRequest = {
    date: string;
    bus?: string;
};

export type BoardingManifestRequest = {
    departureId: string | number;
};

/* --------- respuestas JSON --------- */

export type JsonReportResponse<T = any> = {
    type: string;
    date?: string;
    bus?: string;
    departure_id?: string | number;
    total: number;
    rows: T[];
};

/* ======================================================
   ENDPOINTS
   ====================================================== */

/* --- Pagantes --- */
const BASE_PDF = "/reports/paid-passengers-pdf/";
const BASE_XLSX = "/reports/paid-passengers-xlsx/";
const BASE_DOCX = "/reports/paid-passengers-docx/";
const BASE_JSON = "/reports/paid-passengers-json/";

/* --- Menores --- */
const BASE_MINORS_PDF = "/reports/minors-pdf/";
const BASE_MINORS_XLSX = "/reports/minors-xlsx/";
const BASE_MINORS_DOCX = "/reports/minors-docx/";
const BASE_MINORS_JSON = "/reports/minors-json/";

/* --- Presentes no abordaron --- */
const BASE_PNB_PDF = "/reports/present-not-boarded-pdf/";
const BASE_PNB_XLSX = "/reports/present-not-boarded-xlsx/";
const BASE_PNB_DOCX = "/reports/present-not-boarded-docx/";
const BASE_PNB_JSON = "/reports/present-not-boarded-json/"; // ✅ NUEVO

/* --- Manifiesto --- */
const BASE_MANIFEST_PDF = "/reports/boarding-manifest-pdf/";
const BASE_MANIFEST_XLSX = "/reports/boarding-manifest-xlsx/";
const BASE_MANIFEST_DOCX = "/reports/boarding-manifest-docx/";
const BASE_MANIFEST_JSON = "/reports/boarding-manifest-json/";

/* ======================================================
   HELPERS
   ====================================================== */

function qs(params: Record<string, any>) {
    const u = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
        if (v === undefined || v === null || v === "") return;
        u.set(k, String(v));
    });
    u.set("_", String(Date.now())); // anti-cache
    return u.toString();
}

function triggerDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
}

type FileKind = "pdf" | "xlsx" | "docx";

async function fetchBlob(path: string, type: FileKind): Promise<Blob> {
    const res = await api.get(path, {
        responseType: "blob",
        headers: { Accept: "*/*" },
    });

    if (res instanceof Blob) return res;

    const mime =
        type === "pdf"
            ? "application/pdf"
            : type === "xlsx"
                ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

    return new Blob([res as ArrayBuffer], { type: mime });
}

/* ======================================================
   DESCARGAS (PDF / XLSX / DOCX)
   ====================================================== */

/* ---- Pagantes ---- */
export async function downloadPaidPassengersPdf(p: PayingPassengersRequest) {
    const blob = await fetchBlob(`${BASE_PDF}?${qs(p)}`, "pdf");
    triggerDownload(blob, `pasajeros_pagantes_${p.date}_${p.bus}.pdf`);
}

export async function downloadPaidPassengersXlsx(p: PayingPassengersRequest) {
    const blob = await fetchBlob(`${BASE_XLSX}?${qs(p)}`, "xlsx");
    triggerDownload(blob, `pasajeros_pagantes_${p.date}_${p.bus}.xlsx`);
}

export async function downloadPaidPassengersDocx(p: PayingPassengersRequest) {
    const blob = await fetchBlob(`${BASE_DOCX}?${qs(p)}`, "docx");
    triggerDownload(blob, `pasajeros_pagantes_${p.date}_${p.bus}.docx`);
}

/* ---- Menores ---- */
export async function downloadMinorsPdf(p: MinorsReportRequest) {
    const blob = await fetchBlob(`${BASE_MINORS_PDF}?${qs(p)}`, "pdf");
    triggerDownload(blob, `menores_${p.date}_${p.bus ?? "ALL"}.pdf`);
}

export async function downloadMinorsXlsx(p: MinorsReportRequest) {
    const blob = await fetchBlob(`${BASE_MINORS_XLSX}?${qs(p)}`, "xlsx");
    triggerDownload(blob, `menores_${p.date}_${p.bus ?? "ALL"}.xlsx`);
}

export async function downloadMinorsDocx(p: MinorsReportRequest) {
    const blob = await fetchBlob(`${BASE_MINORS_DOCX}?${qs(p)}`, "docx");
    triggerDownload(blob, `menores_${p.date}_${p.bus ?? "ALL"}.docx`);
}

/* ---- Presentes NO abordaron ---- */
export async function downloadPresentNotBoardedPdf(p: PresentNotBoardedRequest) {
    const blob = await fetchBlob(`${BASE_PNB_PDF}?${qs(p)}`, "pdf");
    triggerDownload(blob, `presentes_sin_embarcar_${p.date}_${p.bus ?? "ALL"}.pdf`);
}

export async function downloadPresentNotBoardedXlsx(p: PresentNotBoardedRequest) {
    const blob = await fetchBlob(`${BASE_PNB_XLSX}?${qs(p)}`, "xlsx");
    triggerDownload(blob, `presentes_sin_embarcar_${p.date}_${p.bus ?? "ALL"}.xlsx`);
}

export async function downloadPresentNotBoardedDocx(p: PresentNotBoardedRequest) {
    const blob = await fetchBlob(`${BASE_PNB_DOCX}?${qs(p)}`, "docx");
    triggerDownload(blob, `presentes_sin_embarcar_${p.date}_${p.bus ?? "ALL"}.docx`);
}

/* ---- Manifiesto ---- */
export async function downloadBoardingManifestPdf(p: BoardingManifestRequest) {
    const blob = await fetchBlob(
        `${BASE_MANIFEST_PDF}?${qs({ departure_id: p.departureId })}`,
        "pdf"
    );
    triggerDownload(blob, `manifiesto_${p.departureId}.pdf`);
}

export async function downloadBoardingManifestXlsx(p: BoardingManifestRequest) {
    const blob = await fetchBlob(
        `${BASE_MANIFEST_XLSX}?${qs({ departure_id: p.departureId })}`,
        "xlsx"
    );
    triggerDownload(blob, `manifiesto_${p.departureId}.xlsx`);
}

export async function downloadBoardingManifestDocx(p: BoardingManifestRequest) {
    const blob = await fetchBlob(
        `${BASE_MANIFEST_DOCX}?${qs({ departure_id: p.departureId })}`,
        "docx"
    );
    triggerDownload(blob, `manifiesto_${p.departureId}.docx`);
}

/* ======================================================
   JSON
   ====================================================== */

export async function fetchPaidPassengersJson(
    p: PayingPassengersRequest
): Promise<JsonReportResponse> {
    return api.get(`${BASE_JSON}?${qs(p)}`);
}

export async function fetchMinorsJson(
    p: MinorsReportRequest
): Promise<JsonReportResponse> {
    return api.get(`${BASE_MINORS_JSON}?${qs(p)}`);
}

export async function fetchPresentNotBoardedJson(
    p: PresentNotBoardedRequest
): Promise<JsonReportResponse> {
    return api.get(`${BASE_PNB_JSON}?${qs(p)}`);
}

export async function fetchBoardingManifestJson(
    p: BoardingManifestRequest
): Promise<JsonReportResponse> {
    return api.get(`${BASE_MANIFEST_JSON}?${qs({ departure_id: p.departureId })}`);
}
