import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { dashboardApi, DashboardUtilisasi, ApiError } from "../lib/api";

function tanggalHariIni(): string {
  return new Date().toISOString().slice(0, 10);
}

function tanggalNHariLalu(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const [dari, setDari] = useState(tanggalNHariLalu(30));
  const [sampai, setSampai] = useState(tanggalHariIni());
  const [data, setData] = useState<DashboardUtilisasi | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  function muat() {
    setLoading(true);
    setError(null);
    dashboardApi
      .utilisasi(dari, sampai)
      .then(setData)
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
        setError("Gagal memuat data dashboard.");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }
    muat();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-xl font-semibold text-slate-800">Dashboard Utilisasi Ruang</h1>
          <Link to="/ruang" className="text-sm text-slate-600 underline">
            Kembali ke daftar ruang
          </Link>
        </div>

        <div className="mb-6 flex flex-wrap items-end gap-3 rounded-lg bg-white p-4 shadow">
          <div>
            <label className="block text-xs font-medium text-slate-700">Dari Tanggal</label>
            <input
              type="date"
              value={dari}
              onChange={(e) => setDari(e.target.value)}
              className="mt-1 rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Sampai Tanggal</label>
            <input
              type="date"
              value={sampai}
              onChange={(e) => setSampai(e.target.value)}
              className="mt-1 rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            onClick={muat}
            className="rounded bg-slate-800 px-3 py-2 text-sm font-medium text-white"
          >
            Tampilkan
          </button>
        </div>

        {loading && <p className="text-sm text-slate-500">Memuat data dashboard...</p>}
        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {!loading && !error && data && (
          <>
            <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg bg-white p-4 text-center shadow">
                <p className="text-2xl font-semibold text-slate-800">{data.totalReservasi}</p>
                <p className="text-xs text-slate-500">Total Reservasi</p>
              </div>
              <div className="rounded-lg bg-white p-4 text-center shadow">
                <p className="text-2xl font-semibold text-slate-800">{data.totalApproved}</p>
                <p className="text-xs text-slate-500">Disetujui</p>
              </div>
              <div className="rounded-lg bg-white p-4 text-center shadow">
                <p className="text-2xl font-semibold text-slate-800">{data.totalCheckin}</p>
                <p className="text-xs text-slate-500">Check-in Aktual</p>
              </div>
              <div className="rounded-lg bg-white p-4 text-center shadow">
                <p className="text-2xl font-semibold text-slate-800">{data.tingkatCheckin}%</p>
                <p className="text-xs text-slate-500">Tingkat Check-in</p>
              </div>
            </div>

            {data.ruangUtilisasiTertinggi && (
              <p className="mb-4 rounded bg-slate-100 px-3 py-2 text-sm text-slate-700">
                Ruang dengan utilisasi tertinggi pada periode ini:{" "}
                <span className="font-semibold">{data.ruangUtilisasiTertinggi.namaRuang}</span> (
                {data.ruangUtilisasiTertinggi.jumlahApproved} reservasi disetujui)
              </p>
            )}

            <div className="overflow-hidden rounded-lg bg-white shadow">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                  <tr>
                    <th className="px-4 py-2">Ruang</th>
                    <th className="px-4 py-2">Disetujui</th>
                    <th className="px-4 py-2">Check-in</th>
                  </tr>
                </thead>
                <tbody>
                  {data.utilisasiPerRuang.map((u) => (
                    <tr key={u.ruangId} className="border-t border-slate-100">
                      <td className="px-4 py-2">{u.namaRuang}</td>
                      <td className="px-4 py-2">{u.jumlahApproved}</td>
                      <td className="px-4 py-2">{u.jumlahCheckin}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
