import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import prisma from "../lib/prisma";
import { signToken } from "../lib/jwt";

const SALT_ROUNDS = 10;

export async function register(req: Request, res: Response): Promise<void> {
  const { nama, email, password } = req.body;

  if (!nama || !email || !password) {
    res.status(400).json({ message: "Nama, email, dan password wajib diisi." });
    return;
  }

  if (typeof password !== "string" || password.length < 8) {
    res.status(400).json({ message: "Password minimal 8 karakter." });
    return;
  }

  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    res.status(409).json({ message: "Email sudah terdaftar." });
    return;
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  // Catatan keamanan: role TIDAK diambil dari req.body. Registrasi publik
  // selalu membuat akun dengan role MAHASISWA. Akun ADMIN hanya dibuat
  // langsung lewat seed/akses database, tidak lewat endpoint publik ini.
  const user = await prisma.user.create({
    data: {
      nama,
      email,
      passwordHash,
      role: "MAHASISWA",
    },
  });

  res.status(201).json({
    id: user.id,
    nama: user.nama,
    email: user.email,
    role: user.role,
  });
}

export async function login(req: Request, res: Response): Promise<void> {
  const { email, password } = req.body;

  if (!email || !password) {
    res.status(400).json({ message: "Email dan password wajib diisi." });
    return;
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    res.status(401).json({ message: "Email atau password salah." });
    return;
  }

  const passwordValid = await bcrypt.compare(password, user.passwordHash);
  if (!passwordValid) {
    res.status(401).json({ message: "Email atau password salah." });
    return;
  }

  const token = signToken({ userId: user.id, role: user.role });

  res.status(200).json({
    token,
    user: {
      id: user.id,
      nama: user.nama,
      email: user.email,
      role: user.role,
    },
  });
}
