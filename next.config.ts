import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Jangan biarkan `next dev` menambah blok aturan bawaan ke AGENTS.md (aturan proyek dikelola manual).
  agentRules: false,
  experimental: {
    // Halaman yang baru dibuka disimpan 30 detik di perangkat: kembali ke menu yang sama terasa instan.
    // Setelah simpan data (Server Action + revalidatePath) cache ini otomatis dibersihkan, jadi angka tetap baru.
    staleTimes: { dynamic: 30 },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
