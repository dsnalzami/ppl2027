import { useEffect, useState, FormEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ruangApi, ApiError } from "../lib/api";

interface UserTersimpan {
  role: "MAHASISWA" | "ADMIN";
}

export default function TambahRuangPage() {
  const navigate = useNavigate();
  const [diizinkan, setDiizinkan] = useState(false);
  const [nama, setNama] = useState("");
  const [lokasi, setLokasi] = useState("");
  const [kapasitas, setKapasitas] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sukses, setSukses] = useState(false);
  const [loading, setLoading] = useState(false);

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
  }, [navigate]);

  function resetForm() {
    setNama("");
    setLokasi("");
    setKapasitas("");
    setSukses(false);
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await ruangApi.create({
        nama,
        lokasi,
        kapasitas: Number(kapasitas),
      });
      setSukses(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Tidak dapat terhubung ke server.");
      }
    } finally {
      setLoading(false);
    }
  }

  if (!diizinkan) {
    return null;
  }

  if (sukses) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-sm space-y-4 rounded-lg bg-white p-6 text-center shadow">
          <p className="text-sm text-green-700">Ruang "{nama}" berhasil ditambahkan.</p>
          <div className="flex flex-col gap-2">
            <button onClick={resetForm} className="font-medium text-slate-800 underline">
              Tambah ruang lain
            </button>
            <Link to="/admin/ruang" className="font-medium text-slate-800 underline">
              Lihat Kelola Ruang
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8">
      <form onSubmit={handleSubmit} className="w-full max-w-md space-y-4 rounded-lg bg-white p-6 shadow">
        <h1 className="text-xl font-semibold text-slate-800">Tambah Ruang</h1>

        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div>
          <label className="block text-sm font-medium text-slate-700">Nama Ruang</label>
          <input
            type="text"
            required
            value={nama}
            onChange={(e) => setNama(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700">Lokasi</label>
          <input
            type="text"
            required
            value={lokasi}
            onChange={(e) => setLokasi(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700">Kapasitas (orang)</label>
          <input
            type="number"
            min={1}
            required
            value={kapasitas}
            onChange={(e) => setKapasitas(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded bg-slate-800 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {loading ? "Menyimpan..." : "Simpan Ruang"}
        </button>

        <Link to="/admin/ruang" className="block text-center text-sm text-slate-600 underline">
          Batal, kembali ke Kelola Ruang
        </Link>
      </form>
    </div>
  );
}
