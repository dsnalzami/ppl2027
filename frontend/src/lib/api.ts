const BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

interface ApiErrorBody {
  message: string;
}

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem("token");

  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => ({ message: "Terjadi kesalahan." }))) as ApiErrorBody;
    throw new ApiError(response.status, body.message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export interface RegisterPayload {
  nama: string;
  email: string;
  password: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: {
    id: number;
    nama: string;
    email: string;
    role: "MAHASISWA" | "ADMIN";
  };
}

export interface Ruang {
  id: number;
  nama: string;
  lokasi: string;
  kapasitas: number;
  statusAktif: boolean;
}

export interface JadwalRuang {
  ruang: Ruang;
  tanggal: string;
  slotTerpakai: { jamMulai: string; jamSelesai: string }[];
}

export type StatusReservasi = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

export interface Reservasi {
  id: number;
  userId: number;
  ruangId: number;
  tanggal: string;
  jamMulai: string;
  jamSelesai: string;
  tujuan: string;
  status: StatusReservasi;
  catatanAdmin: string | null;
  kodeCheckin: string | null;
  waktuCheckin: string | null;
  createdAt: string;
}

export interface UtilisasiRuang {
  ruangId: number;
  namaRuang: string;
  jumlahApproved: number;
  jumlahCheckin: number;
}

export interface DashboardUtilisasi {
  periode: { dari: string; sampai: string };
  totalReservasi: number;
  totalApproved: number;
  totalCheckin: number;
  tingkatCheckin: number;
  utilisasiPerRuang: UtilisasiRuang[];
  ruangUtilisasiTertinggi: UtilisasiRuang | null;
}

export interface CreateReservasiPayload {
  ruangId: number;
  tanggal: string;
  jamMulai: string;
  jamSelesai: string;
  tujuan: string;
}

export const authApi = {
  register: (payload: RegisterPayload) =>
    request<{ id: number; nama: string; email: string; role: string }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  login: (payload: LoginPayload) =>
    request<LoginResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};

export interface CreateRuangPayload {
  nama: string;
  lokasi: string;
  kapasitas: number;
}

export interface UpdateRuangPayload {
  nama?: string;
  lokasi?: string;
  kapasitas?: number;
  statusAktif?: boolean;
}

export const ruangApi = {
  list: () => request<Ruang[]>("/api/ruang"),
  listSemua: () => request<Ruang[]>("/api/ruang?semua=true"),
  jadwal: (ruangId: number, tanggal: string) =>
    request<JadwalRuang>(`/api/ruang/${ruangId}/jadwal?tanggal=${tanggal}`),
  create: (payload: CreateRuangPayload) =>
    request<Ruang>("/api/ruang", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  update: (id: number, payload: UpdateRuangPayload) =>
    request<Ruang>(`/api/ruang/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
};

export const reservasiApi = {
  create: (payload: CreateReservasiPayload) =>
    request<Reservasi>("/api/reservasi", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listSaya: () => request<Reservasi[]>("/api/reservasi/saya"),
  listAdmin: (status?: StatusReservasi) =>
    request<Reservasi[]>(`/api/reservasi${status ? `?status=${status}` : ""}`),
  approve: (id: number, catatanAdmin?: string) =>
    request<Reservasi>(`/api/reservasi/${id}/approve`, {
      method: "PUT",
      body: JSON.stringify({ catatanAdmin }),
    }),
  reject: (id: number, catatanAdmin?: string) =>
    request<Reservasi>(`/api/reservasi/${id}/reject`, {
      method: "PUT",
      body: JSON.stringify({ catatanAdmin }),
    }),
  checkin: (kodeCheckin: string) =>
    request<Reservasi>("/api/reservasi/checkin", {
      method: "POST",
      body: JSON.stringify({ kodeCheckin }),
    }),
  cancel: (id: number) =>
    request<Reservasi>(`/api/reservasi/${id}/cancel`, {
      method: "PUT",
    }),
};

export const dashboardApi = {
  utilisasi: (dari: string, sampai: string) =>
    request<DashboardUtilisasi>(`/api/dashboard/utilisasi?dari=${dari}&sampai=${sampai}`),
};
