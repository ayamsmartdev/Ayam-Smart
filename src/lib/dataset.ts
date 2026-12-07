import "server-only";

/**
 * Sumber data aplikasi (D-37): SATU dataset aktif untuk semua halaman, baca maupun tulis.
 * Prototipe memakai `demo` (data contoh dari scripts/generate_demo_data.py); `live` tetap terpisah di database
 * dan tidak disentuh. Ganti lewat env `APP_DATASET=live` tanpa ubah kode.
 */
export type Dataset = "demo" | "live";

export function parseDataset(value: unknown): Dataset | null {
  return value === "demo" || value === "live" ? value : null;
}

/** Dataset aktif: env `APP_DATASET` ("demo" | "live"), bawaan `demo`. */
export const DATASET: Dataset = parseDataset(process.env.APP_DATASET?.trim()) ?? "demo";
