import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ruangApi, Ruang, ApiError } from "../lib/api";

interface UserTersimpan {
  role: "MAHASISWA" | "ADMIN";
}

export default function KelolaRuangPage() {
  const navigate = useNavigate();
  const [diizinkan, setDiizinkan] = useState(false);
  const [daftarRuang, setDaftarRuang] = useState<Ruang[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [memproses, setMemproses] = useState<number | null>(null);

  function muatUlang() {
    setLoading(true);
    setError(null);
    ruangApi
      .listSemua()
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
  }

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }

    const userTersimpan = localStorage.getItem("user");
    const user: UserTersimpan | null = userTersimpan ? JSON.parse(userTersimpan) : null;
    if (user?.role !== "ADMIN") {
      navigate("/ruang");
      return;
    }

    setDiizinkan(true);
    muatUlang();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  async function toggleStatus(ruang: Ruang) {
    setMemproses(ruang.id);
    setError(null);
    try {
      await ruangApi.update(ruang.id, { statusAktif: !ruang.statusAktif });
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

  if (!diizinkan) {
    return null;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-xl font-semibold text-slate-800">Kelola Ruang</h1>
          <div className="flex items-center gap-4 text-sm">
            <Link
              to="/admin/ruang/baru"
              className="rounded bg-slate-800 px-3 py-1 text-xs font-medium text-white"
            >
              + Tambah Ruang
            </Link>
            <Link to="/ruang" className="text-slate-600 underline">
              Kembali ke Daftar Ruang
            </Link>
          </div>
        </div>

        {loading && <p className="text-sm text-slate-500">Memuat data ruang...</p>}
        {error && <p className="mb-4 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        {!loading && daftarRuang.length === 0 && (
          <p className="text-sm text-slate-500">Belum ada ruang. Klik "+ Tambah Ruang" untuk membuat yang pertama.</p>
        )}

        <div className="space-y-3">
          {daftarRuang.map((ruang) => (
            <div
              key={ruang.id}
              className="flex items-center justify-between rounded-lg bg-white p-4 shadow"
            >
              <div>
                <h2 className="font-medium text-slate-800">
                  {ruang.nama}{" "}
                  <span
                    className={`ml-2 rounded px-2 py-0.5 text-xs font-medium ${
                      ruang.statusAktif
                        ? "bg-green-100 text-green-700"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {ruang.statusAktif ? "Aktif" : "Nonaktif"}
                  </span>
                </h2>
                <p className="text-sm text-slate-600">{ruang.lokasi}</p>
                <p className="text-sm text-slate-600">Kapasitas: {ruang.kapasitas} orang</p>
              </div>
              <button
                onClick={() => toggleStatus(ruang)}
                disabled={memproses === ruang.id}
                className="rounded border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 disabled:opacity-50"
              >
                {memproses === ruang.id
                  ? "Memproses..."
                  : ruang.statusAktif
                  ? "Nonaktifkan"
                  : "Aktifkan"}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
