import { useEffect, useState, FormEvent } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { ruangApi, reservasiApi, Ruang, ApiError } from "../lib/api";

function formatJam(iso: string): string {
  return new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

export default function ReservasiFormPage() {
  const { ruangId } = useParams();
  const navigate = useNavigate();

  const [ruang, setRuang] = useState<Ruang | null>(null);
  const [tanggal, setTanggal] = useState("");
  const [jamMulai, setJamMulai] = useState("");
  const [jamSelesai, setJamSelesai] = useState("");
  const [tujuan, setTujuan] = useState("");
  const [slotTerpakai, setSlotTerpakai] = useState<{ jamMulai: string; jamSelesai: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sukses, setSukses] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      navigate("/login");
      return;
    }

    ruangApi
      .list()
      .then((daftar) => {
        const ditemukan = daftar.find((r) => r.id === Number(ruangId));
        if (!ditemukan) {
          setError("Ruang tidak ditemukan.");
          return;
        }
        setRuang(ditemukan);
      })
      .catch(() => setError("Gagal memuat data ruang."));
  }, [ruangId, navigate]);

  useEffect(() => {
    if (!tanggal || !ruangId) {
      setSlotTerpakai([]);
      return;
    }

    ruangApi
      .jadwal(Number(ruangId), tanggal)
      .then((jadwal) => setSlotTerpakai(jadwal.slotTerpakai))
      .catch(() => setSlotTerpakai([]));
  }, [tanggal, ruangId]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await reservasiApi.create({
        ruangId: Number(ruangId),
        tanggal,
        jamMulai,
        jamSelesai,
        tujuan,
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

  if (sukses) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-sm space-y-4 rounded-lg bg-white p-6 text-center shadow">
          <p className="text-sm text-green-700">
            Pengajuan reservasi berhasil dikirim. Status: menunggu persetujuan admin.
          </p>
          <Link to="/reservasi/saya" className="font-medium text-slate-800 underline">
            Lihat reservasi saya
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8">
      <form onSubmit={handleSubmit} className="w-full max-w-md space-y-4 rounded-lg bg-white p-6 shadow">
        <h1 className="text-xl font-semibold text-slate-800">
          Ajukan Reservasi{ruang ? ` - ${ruang.nama}` : ""}
        </h1>

        {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div>
          <label className="block text-sm font-medium text-slate-700">Tanggal</label>
          <input
            type="date"
            required
            value={tanggal}
            onChange={(e) => setTanggal(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        {tanggal && (
          <div className="rounded bg-slate-50 px-3 py-2 text-xs text-slate-600">
            {slotTerpakai.length === 0 ? (
              <p>Belum ada jadwal yang disetujui pada tanggal ini.</p>
            ) : (
              <>
                <p className="font-medium">Jam yang sudah terisi (disetujui):</p>
                <ul className="list-inside list-disc">
                  {slotTerpakai.map((slot, i) => (
                    <li key={i}>
                      {formatJam(slot.jamMulai)} - {formatJam(slot.jamSelesai)}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700">Jam Mulai</label>
            <input
              type="time"
              required
              value={jamMulai}
              onChange={(e) => setJamMulai(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Jam Selesai</label>
            <input
              type="time"
              required
              value={jamSelesai}
              onChange={(e) => setJamSelesai(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700">Tujuan Penggunaan</label>
          <textarea
            required
            value={tujuan}
            onChange={(e) => setTujuan(e.target.value)}
            rows={3}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded bg-slate-800 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {loading ? "Mengirim..." : "Ajukan Reservasi"}
        </button>

        <Link to="/ruang" className="block text-center text-sm text-slate-600 underline">
          Batal, kembali ke daftar ruang
        </Link>
      </form>
    </div>
  );
}
