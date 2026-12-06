import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { reservasiApi, Reservasi, ApiError } from "../lib/api";

function formatTanggal(iso: string): string {
  return new Date(iso).toLocaleDateString("id-ID", { year: "numeric", month: "long", day: "numeric" });
}

function formatJam(iso: string): string {
  return new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

const LABEL_STATUS: Record<string, string> = {
  PENDING: "Menunggu Persetujuan",
  APPROVED: "Disetujui",
  REJECTED: "Ditolak",
  CANCELLED: "Dibatalkan",
};

const WARNA_STATUS: Record<string, string> = {
  PENDING: "bg-yellow-50 text-yellow-700",
  APPROVED: "bg-green-50 text-green-700",
  REJECTED: "bg-red-50 text-red-700",
  CANCELLED: "bg-slate-100 text-slate-600",
};

// Hanya untuk mengatur tampilan tombol (UX semata). Keputusan yang
// sesungguhnya mengikat tetap sepenuhnya di backend (Bagian 3.1 dan 3.2
// di docs/tutorial/05-sprint-3-checkin-pembatalan-dashboard.md) --
// halaman ini boleh saja menampilkan tombol yang ternyata ditolak
// backend (misalnya karena jamMulai baru saja terlewat sesaat sebelum
// tombol diklik), dan itu wajar.
function bisaDibatalkan(r: Reservasi): boolean {
  if (r.status !== "PENDING" && r.status !== "APPROVED") return false;
  if (r.waktuCheckin) return false;
  return new Date() < new Date(r.jamMulai);
}

function bisaCheckin(r: Reservasi): boolean {
  return r.status === "APPROVED" && !r.waktuCheckin && !!r.kodeCheckin;
}

export default function ReservasiSayaPage() {
  const navigate = useNavigate();
  const [daftar, setDaftar] = useState<Reservasi[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [memproses, setMemproses] = useState<number | null>(null);

  function muatUlang() {
    reservasiApi
      .listSaya()
      .then(setDaftar)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          localStorage.removeItem("token");
          navigate("/login");
          return;
        }
        setError("Gagal memuat reservasi.");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }
    muatUlang();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  async function handleCheckin(r: Reservasi) {
    if (!r.kodeCheckin) return;
    setMemproses(r.id);
    setError(null);
    try {
      await reservasiApi.checkin(r.kodeCheckin);
      muatUlang();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Tidak dapat terhubung ke server.");
    } finally {
      setMemproses(null);
    }
  }

  async function handleCancel(id: number) {
    setMemproses(id);
    setError(null);
    try {
      await reservasiApi.cancel(id);
      muatUlang();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Tidak dapat terhubung ke server.");
    } finally {
      setMemproses(null);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-xl font-semibold text-slate-800">Reservasi Saya</h1>
          <div className="flex items-center gap-4 text-sm">
            <Link to="/checkin" className="text-slate-600 underline">
              Check-in Manual
            </Link>
            <Link to="/ruang" className="text-slate-600 underline">
              Kembali ke daftar ruang
            </Link>
          </div>
        </div>

        {loading && <p className="text-sm text-slate-500">Memuat data reservasi...</p>}
        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {!loading && !error && daftar.length === 0 && (
          <p className="text-sm text-slate-500">Anda belum pernah mengajukan reservasi.</p>
        )}

        <div className="space-y-3">
          {daftar.map((r) => (
            <div key={r.id} className="rounded-lg bg-white p-4 shadow">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-800">
                  {formatTanggal(r.tanggal)}, {formatJam(r.jamMulai)} - {formatJam(r.jamSelesai)}
                </span>
                <span className={`rounded px-2 py-1 text-xs font-medium ${WARNA_STATUS[r.status]}`}>
                  {LABEL_STATUS[r.status]}
                </span>
              </div>
              <p className="text-sm text-slate-600">{r.tujuan}</p>
              {r.catatanAdmin && (
                <p className="mt-1 text-xs text-slate-500">Catatan admin: {r.catatanAdmin}</p>
              )}

              {r.status === "APPROVED" && r.kodeCheckin && (
                <p className="mt-2 text-xs text-slate-500">
                  Kode check-in:{" "}
                  <span className="font-mono text-sm font-semibold text-slate-800">{r.kodeCheckin}</span>
                  {r.waktuCheckin && " (sudah check-in)"}
                </p>
              )}

              {(bisaCheckin(r) || bisaDibatalkan(r)) && (
                <div className="mt-3 flex gap-2">
                  {bisaCheckin(r) && (
                    <button
                      onClick={() => handleCheckin(r)}
                      disabled={memproses === r.id}
                      className="rounded bg-slate-800 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
                    >
                      Check-in Sekarang
                    </button>
                  )}
                  {bisaDibatalkan(r) && (
                    <button
                      onClick={() => handleCancel(r.id)}
                      disabled={memproses === r.id}
                      className="rounded border border-red-700 px-3 py-1 text-xs font-medium text-red-700 disabled:opacity-50"
                    >
                      Batalkan
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
