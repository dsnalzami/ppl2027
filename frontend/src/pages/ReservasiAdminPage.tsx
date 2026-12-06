import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { reservasiApi, Reservasi, ApiError } from "../lib/api";

function formatTanggal(iso: string): string {
  return new Date(iso).toLocaleDateString("id-ID", { year: "numeric", month: "long", day: "numeric" });
}

function formatJam(iso: string): string {
  return new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

export default function ReservasiAdminPage() {
  const navigate = useNavigate();
  const [daftar, setDaftar] = useState<Reservasi[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [memproses, setMemproses] = useState<number | null>(null);

  function muatUlang() {
    setLoading(true);
    reservasiApi
      .listAdmin("PENDING")
      .then(setDaftar)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          localStorage.removeItem("token");
          navigate("/login");
          return;
        }
        if (err instanceof ApiError && err.status === 403) {
          setError("Hanya admin yang dapat mengakses halaman ini.");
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

  async function handleApprove(id: number) {
    setMemproses(id);
    try {
      await reservasiApi.approve(id);
      muatUlang();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Tidak dapat terhubung ke server.");
      }
    } finally {
      setMemproses(null);
    }
  }

  async function handleReject(id: number) {
    setMemproses(id);
    try {
      await reservasiApi.reject(id);
      muatUlang();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Tidak dapat terhubung ke server.");
      }
    } finally {
      setMemproses(null);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-xl font-semibold text-slate-800">Kelola Reservasi (Menunggu Persetujuan)</h1>
          <Link to="/ruang" className="text-sm text-slate-600 underline">
            Kembali ke daftar ruang
          </Link>
        </div>

        {loading && <p className="text-sm text-slate-500">Memuat data reservasi...</p>}
        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {!loading && !error && daftar.length === 0 && (
          <p className="text-sm text-slate-500">Tidak ada pengajuan reservasi yang menunggu.</p>
        )}

        <div className="space-y-3">
          {daftar.map((r) => (
            <div key={r.id} className="rounded-lg bg-white p-4 shadow">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-800">
                  {formatTanggal(r.tanggal)}, {formatJam(r.jamMulai)} - {formatJam(r.jamSelesai)}
                </span>
                <span className="text-xs text-slate-500">Ruang #{r.ruangId}</span>
              </div>
              <p className="mb-3 text-sm text-slate-600">{r.tujuan}</p>
              <div className="flex gap-2">
                <button
                  onClick={() => handleApprove(r.id)}
                  disabled={memproses === r.id}
                  className="rounded bg-green-700 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
                >
                  Setujui
                </button>
                <button
                  onClick={() => handleReject(r.id)}
                  disabled={memproses === r.id}
                  className="rounded bg-red-700 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
                >
                  Tolak
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
