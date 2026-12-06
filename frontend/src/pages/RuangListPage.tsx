import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ruangApi, Ruang, ApiError } from "../lib/api";

interface UserTersimpan {
  id: number;
  nama: string;
  email: string;
  role: "MAHASISWA" | "ADMIN";
}

export default function RuangListPage() {
  const navigate = useNavigate();
  const [daftarRuang, setDaftarRuang] = useState<Ruang[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<UserTersimpan | null>(null);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }

    const userTersimpan = localStorage.getItem("user");
    if (userTersimpan) {
      setUser(JSON.parse(userTersimpan));
    }

    ruangApi
      .list()
      .then(setDaftarRuang)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          localStorage.removeItem("token");
          navigate("/login");
          return;
        }
        setError("Gagal memuat daftar ruang.");
      })
      .finally(() => setLoading(false));
  }, [navigate]);

  function handleLogout() {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    navigate("/login");
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-xl font-semibold text-slate-800">Daftar Ruang Diskusi</h1>
          <div className="flex items-center gap-4 text-sm">
            <Link to="/reservasi/saya" className="text-slate-600 underline">
              Reservasi Saya
            </Link>
            {user?.role === "ADMIN" && (
              <>
                <Link to="/admin/ruang" className="text-slate-600 underline">
                  Kelola Ruang
                </Link>
                <Link to="/admin/reservasi" className="text-slate-600 underline">
                  Kelola Reservasi
                </Link>
                <Link to="/admin/dashboard" className="text-slate-600 underline">
                  Dashboard
                </Link>
              </>
            )}
            <button onClick={handleLogout} className="text-slate-600 underline">
              Keluar
            </button>
          </div>
        </div>

        {loading && <p className="text-sm text-slate-500">Memuat data ruang...</p>}

        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {!loading && !error && daftarRuang.length === 0 && (
          <p className="text-sm text-slate-500">Belum ada ruang yang tersedia.</p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          {daftarRuang.map((ruang) => (
            <div key={ruang.id} className="rounded-lg bg-white p-4 shadow">
              <h2 className="font-medium text-slate-800">{ruang.nama}</h2>
              <p className="text-sm text-slate-600">{ruang.lokasi}</p>
              <p className="mb-3 text-sm text-slate-600">Kapasitas: {ruang.kapasitas} orang</p>
              <Link
                to={`/ruang/${ruang.id}/reservasi`}
                className="inline-block rounded bg-slate-800 px-3 py-1 text-xs font-medium text-white"
              >
                Ajukan Reservasi
              </Link>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
