// Mock driver adapter untuk unit test. Test tidak pernah benar-benar
// menyambung ke MySQL, jadi adapter ini cukup menjadi kelas kosong
// yang menerima argumen apa pun tanpa melakukan apa pun.
class PrismaMariaDb {
  constructor() {}
}

module.exports = { PrismaMariaDb };
