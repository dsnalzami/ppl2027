import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import RuangListPage from "./pages/RuangListPage";
import KelolaRuangPage from "./pages/KelolaRuangPage";
import TambahRuangPage from "./pages/TambahRuangPage";
import ReservasiFormPage from "./pages/ReservasiFormPage";
import ReservasiSayaPage from "./pages/ReservasiSayaPage";
import ReservasiAdminPage from "./pages/ReservasiAdminPage";
import CheckinPage from "./pages/CheckinPage";
import DashboardPage from "./pages/DashboardPage";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/ruang" element={<RuangListPage />} />
        <Route path="/admin/ruang" element={<KelolaRuangPage />} />
        <Route path="/admin/ruang/baru" element={<TambahRuangPage />} />
        <Route path="/ruang/:ruangId/reservasi" element={<ReservasiFormPage />} />
        <Route path="/reservasi/saya" element={<ReservasiSayaPage />} />
        <Route path="/admin/reservasi" element={<ReservasiAdminPage />} />
        <Route path="/checkin" element={<CheckinPage />} />
        <Route path="/admin/dashboard" element={<DashboardPage />} />
      </Routes>
    </BrowserRouter>
  );
}
