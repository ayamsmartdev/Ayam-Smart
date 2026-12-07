"use server";

import { revalidatePath } from "next/cache";
import { DATASET } from "@/lib/dataset";
import { runForecast } from "@/lib/forecast-client";
import { isPinVerified } from "@/lib/pin";

export type RecalculateResult = { ok: true; message: string } | { ok: false; error: string; needPin?: boolean };

/** Tombol "Hitung ulang": hitung forecast lagi dari data yang sudah tersimpan (T-18), selalu dataset aktif (D-37). */
export async function recalculateForecast(): Promise<RecalculateResult> {
  // Menulis forecast_runs/forecasts → wajib cek PIN seperti action tulis lain.
  if (!(await isPinVerified())) {
    return { ok: false, needPin: true, error: "Sesi PIN habis. Masukkan PIN lagi lalu coba lagi." };
  }
  const outcome = await runForecast(DATASET);
  for (const path of ["/rekap", "/", "/prediksi", "/bahan"]) revalidatePath(path);
  return outcome.ok ? { ok: true, message: outcome.message } : { ok: false, error: outcome.error };
}
