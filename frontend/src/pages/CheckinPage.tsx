import { useState, FormEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import { reservasiApi, ApiError } from "../lib/api";

export default function CheckinPage() {
  const navigate = useNavigate();
  const [kode, setKode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sukses, setSukses] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }

    setError(null);
    setSukses(null);
    setLoading(true);

    try {
      const reservasi = await reservasiApi.checkin(kode.trim().toUpperCase());
      setSukses(`Check-in berhasil untuk reservasi tanggal ${reservasi.tanggal}.`);
      setKode("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Tidak dapat terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-4 rounded-lg bg-white p-6 shadow">
        <h1 className="text-xl font-semibold text-slate-800">Check-in Manual</h1>
        <p className="text-sm text-slate-600">
          Masukkan kode check-in 6 karakter yang Anda terima setelah reservasi disetujui.
        </p>

        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {sukses && <p className="rounded bg-green-50 px-3 py-2 text-sm text-green-700">{sukses}</p>}

        <div>
          <label className="block text-sm font-medium text-slate-700">Kode Check-in</label>
          <input
            type="text"
            required
            maxLength={6}
            value={kode}
            onChange={(e) => setKode(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-center font-mono text-lg uppercase tracking-widest"
            placeholder="ABC123"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded bg-slate-800 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {loading ? "Memproses..." : "Check-in"}
        </button>

        <Link to="/reservasi/saya" className="block text-center text-sm text-slate-600 underline">
          Kembali ke Reservasi Saya
        </Link>
      </form>
    </div>
  );
}
